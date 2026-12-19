// ─────────────────────────────────────────────────────────────
// Authoritative rules engine. Pure TypeScript, no I/O.
// The host (server or in-browser) owns one GameState and calls
// applyCommand() for player input and tick() on a timer.
// ─────────────────────────────────────────────────────────────
import {
  BOT_NAMES, DEFAULT_SETTINGS, MAX_PLAYERS, ROLES, buildRoleList, roman, validateComposition,
} from './roles';
import { writableChannels } from './rules';
import { onChatForBots } from './bots';
import type {
  Command, Death, DeathCause, Emblem, GameState, Phase, Player, Settings,
} from './types';
import { EMBLEMS } from './types';
import {
  aliveWolves, alivePlayers, aliveWith, escapeRegExp, findPlayer, nameOf, nextId, pick, pushChat, pushLog,
  pushTimeline, shuffle, wolfConsensus, type Rng,
} from './util';

export interface Ctx {
  now: number;
  rng: Rng;
}
export type Result = { ok: true } | { ok: false; error: string };
const OK: Result = { ok: true };
const fail = (error: string): Result => ({ ok: false, error });

const DAWN_MS = 8000;
const VERDICT_MS = 7000;
const HUNTER_S = 20;
const REVEAL_S = 30;
const RUNOFF_S = 20;
const SETTLE_MS = 3000;

// ── Construction ────────────────────────────────────────────
export function createGame(code: string, host: { id: string; name: string; emblem: Emblem }, now: number): GameState {
  const s: GameState = {
    code,
    hostId: host.id,
    phase: 'lobby',
    round: 0,
    phaseStartedAt: now,
    phaseEndsAt: null,
    players: [],
    settings: structuredClone(DEFAULT_SETTINGS),
    night: { wolfVotes: {}, seer: {}, doctor: {}, witch: {}, allDoneAt: null },
    lastDoctorTarget: {},
    witchPotions: {},
    seerResults: {},
    votes: {},
    runoff: null,
    dayReady: [],
    accusations: {},
    voteHistory: [],
    announcement: null,
    hunter: null,
    winner: null,
    chat: [],
    log: [],
    timeline: [],
    claims: [],
    mentions: [],
    botPlans: {},
    botReplies: [],
    seq: 0,
    version: 1,
  };
  addPlayer(s, { ...host, isBot: false }, now);
  return s;
}

export function cleanName(raw: string) {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 18);
}

export function addPlayer(
  s: GameState,
  p: { id: string; name: string; emblem: Emblem; isBot: boolean },
  now: number,
): string | null {
  if (s.phase !== 'lobby') return 'This game has already begun.';
  if (s.players.length >= MAX_PLAYERS) return 'The table is full.';
  let name = cleanName(p.name) || 'Stranger';
  const taken = new Set(s.players.map((x) => x.name.toLowerCase()));
  if (taken.has(name.toLowerCase())) {
    let i = 2;
    while (taken.has(`${name} ${i}`.toLowerCase())) i++;
    name = `${name} ${i}`;
  }
  s.players.push({
    id: p.id, name, emblem: p.emblem, isBot: p.isBot, connected: true,
    alive: true, role: null, ready: false, joinedAt: now,
  });
  if (!p.isBot) pushChat(s, 'village', '', `${name} takes a seat at the table.`, now);
  s.version++;
  return null;
}

export function addBot(s: GameState, rng: Rng, now: number): string | null {
  const used = new Set(s.players.map((p) => p.name));
  const name = pick(BOT_NAMES.filter((n) => !used.has(n)), rng) ?? `Shade ${s.players.length + 1}`;
  const usedEmblems = new Set(s.players.map((p) => p.emblem));
  const emblem = pick(EMBLEMS.filter((e) => !usedEmblems.has(e)), rng) ?? pick([...EMBLEMS], rng)!;
  return addPlayer(s, { id: nextId(s, 'bot_'), name, emblem, isBot: true }, now);
}

export function removePlayer(s: GameState, id: string) {
  const i = s.players.findIndex((p) => p.id === id);
  if (i < 0) return;
  const [p] = s.players.splice(i, 1);
  if (s.hostId === id) {
    const next = s.players.find((x) => !x.isBot);
    if (next) s.hostId = next.id;
  }
  if (!p.isBot) pushChat(s, 'village', '', `${p.name} has left the table.`, Date.now());
  s.version++;
}

export function setConnected(s: GameState, id: string, connected: boolean) {
  const p = findPlayer(s, id);
  if (p && p.connected !== connected) {
    p.connected = connected;
    s.version++;
  }
}

// ── Phase helpers ───────────────────────────────────────────
function enterPhase(s: GameState, phase: Phase, now: number, durationMs: number | null) {
  s.phase = phase;
  s.phaseStartedAt = now;
  s.phaseEndsAt = durationMs == null ? null : now + durationMs;
  for (const p of s.players) p.ready = false;
  s.version++;
}

export function checkWinner(s: GameState) {
  const wolves = aliveWolves(s).length;
  const others = alivePlayers(s).length - wolves;
  if (wolves === 0) return 'village' as const;
  if (wolves >= others) return 'wolves' as const;
  return null;
}

function roleNote(s: GameState, p: Player) {
  return s.settings.revealOnDeath && p.role ? `, the ${ROLES[p.role].name},` : '';
}

function kill(s: GameState, id: string, cause: DeathCause, now: number) {
  const p = findPlayer(s, id);
  if (!p || !p.alive) return;
  p.alive = false;
  s.dayReady = s.dayReady.filter((x) => x !== id);
  delete s.accusations[id];
  const how: Record<DeathCause, string> = {
    wolves: 'was taken by the wolves',
    poison: 'was poisoned in the night',
    vote: 'was condemned by the village',
    hunter: "fell to the Hunter's last shot",
  };
  pushLog(s, 'death', `${p.name}${roleNote(s, p)} ${how[cause]}.`, now, p.id);
  pushTimeline(s, cause === 'vote' ? 'day' : 'night', 'death', `${p.name} (${ROLES[p.role!].name}) ${how[cause]}.`);
  if (p.role === 'hunter' && !s.hunter) s.hunter = { id: p.id, resume: 'day', shot: null, done: false };
}

function startGame(s: GameState, ctx: Ctx): Result {
  const err = validateComposition(s.settings, s.players.length);
  if (err) return fail(err);
  const roles = shuffle(buildRoleList(s.settings, s.players.length), ctx.rng);
  s.players.forEach((p, i) => {
    p.role = roles[i];
    p.alive = true;
    p.ready = false;
  });
  s.round = 0;
  s.witchPotions = {};
  s.lastDoctorTarget = {};
  s.seerResults = {};
  for (const p of s.players) {
    if (p.role === 'witch') s.witchPotions[p.id] = { save: true, poison: true };
    if (p.role === 'doctor') s.lastDoctorTarget[p.id] = null;
    if (p.role === 'seer') s.seerResults[p.id] = [];
  }
  s.chat = [];
  s.log = [];
  s.timeline = [];
  s.voteHistory = [];
  s.claims = [];
  s.mentions = [];
  s.botPlans = {};
  s.botReplies = [];
  s.winner = null;
  s.hunter = null;
  s.announcement = null;
  pushLog(s, 'phase', 'The candles are lit and the cards are dealt.', ctx.now);
  pushChat(s, 'village', '', 'The cards are dealt. Look at yours in secret.', ctx.now);
  enterPhase(s, 'reveal', ctx.now, REVEAL_S * 1000);
  return OK;
}

function enterNight(s: GameState, now: number) {
  s.round += 1;
  s.night = { wolfVotes: {}, seer: {}, doctor: {}, witch: {}, allDoneAt: null };
  s.votes = {};
  s.runoff = null;
  s.announcement = null;
  s.accusations = {};
  s.dayReady = [];
  enterPhase(s, 'night', now, s.settings.timers.night * 1000);
  pushLog(s, 'phase', `Night ${roman(s.round)} falls.`, now);
  pushChat(s, 'village', '', `Night ${roman(s.round)} falls. The village sleeps.`, now);
  pushChat(s, 'wolves', '', 'The pack stirs. Choose your prey together.', now);
}

function enterDay(s: GameState, now: number) {
  s.votes = {};
  s.runoff = null;
  s.dayReady = [];
  s.accusations = {};
  s.announcement = null;
  enterPhase(s, 'day', now, s.settings.timers.day * 1000);
  pushLog(s, 'phase', `Day ${roman(s.round)} breaks. The village gathers.`, now);
}

function enterVote(s: GameState, now: number) {
  s.votes = {};
  s.runoff = null;
  enterPhase(s, 'vote', now, s.settings.timers.vote * 1000);
  pushLog(s, 'phase', 'The village calls a vote.', now);
  pushChat(s, 'village', '', 'The time for talk is over. Cast your votes.', now);
}

function endGame(s: GameState, winner: 'village' | 'wolves', now: number) {
  s.winner = winner;
  s.announcement = null;
  s.hunter = null;
  enterPhase(s, 'gameover', now, null);
  const text = winner === 'village'
    ? 'The last wolf is gone. The Village prevails.'
    : 'The wolves outnumber the living. The Werewolves win.';
  pushLog(s, 'phase', text, now);
  pushChat(s, 'village', '', text, now);
}

/** After deaths: give a dead Hunter their shot, then check for victory, then move on. */
function afterDeaths(s: GameState, next: 'day' | 'night', now: number) {
  if (s.hunter && !s.hunter.done) {
    s.hunter.resume = next;
    s.announcement = null;
    enterPhase(s, 'hunter', now, HUNTER_S * 1000);
    pushChat(s, 'village', '', `${nameOf(s, s.hunter.id)}, the Hunter, raises a rifle with a last breath…`, now);
    return;
  }
  const w = checkWinner(s);
  if (w) return endGame(s, w, now);
  if (next === 'day') enterDay(s, now);
  else enterNight(s, now);
}

function finishHunter(s: GameState, now: number) {
  const h = s.hunter!;
  if (!h.done) {
    h.done = true;
    pushLog(s, 'info', `${nameOf(s, h.id)}'s hand trembled. No shot was fired.`, now);
  }
  s.hunter = null;
  s.announcement = null;
  afterDeaths(s, h.resume, now);
}

// ── Night ───────────────────────────────────────────────────
export function nightDone(s: GameState): boolean {
  const wolves = aliveWolves(s);
  if (wolves.length) {
    const votes = wolves.map((w) => s.night.wolfVotes[w.id]);
    if (votes.some((v) => !v) || new Set(votes).size > 1) return false;
  }
  for (const p of alivePlayers(s)) {
    if (p.role === 'seer' && !s.night.seer[p.id]) return false;
    if (p.role === 'doctor' && !s.night.doctor[p.id]) return false;
    if (p.role === 'witch') {
      const pot = s.witchPotions[p.id];
      if (pot && (pot.save || pot.poison) && !s.night.witch[p.id]) return false;
    }
  }
  return true;
}

function resolveNight(s: GameState, ctx: Ctx) {
  const { now } = ctx;
  const target = wolfConsensus(s, ctx.rng);
  const deaths: Death[] = [];

  if (target) pushTimeline(s, 'night', 'wolf', `The wolves stalked ${nameOf(s, target)}.`);
  else pushTimeline(s, 'night', 'wolf', 'The wolves could not agree, and no one was hunted.');

  const protectedIds = new Set<string>();
  for (const d of s.players.filter((p) => p.role === 'doctor')) {
    const t = d.alive ? s.night.doctor[d.id] : undefined;
    s.lastDoctorTarget[d.id] = t ?? null;
    if (t) {
      protectedIds.add(t);
      pushTimeline(s, 'night', 'doctor', `${d.name} (Doctor) watched over ${nameOf(s, t)}.`);
    }
  }

  const witches = aliveWith(s, 'witch');
  if (target) {
    if (protectedIds.has(target)) {
      pushTimeline(s, 'night', 'save', `The Doctor's care saved ${nameOf(s, target)}.`);
    } else {
      const saver = witches.find((w) => s.night.witch[w.id]?.save && s.witchPotions[w.id]?.save);
      if (saver) {
        s.witchPotions[saver.id].save = false;
        pushTimeline(s, 'night', 'save', `${saver.name} (Witch) spent the elixir and saved ${nameOf(s, target)}.`);
      } else {
        deaths.push({ id: target, cause: 'wolves' });
      }
    }
  }
  for (const w of witches) {
    const poison = s.night.witch[w.id]?.poison;
    if (poison && s.witchPotions[w.id]?.poison && findPlayer(s, poison)?.alive) {
      s.witchPotions[w.id].poison = false;
      pushTimeline(s, 'night', 'witch', `${w.name} (Witch) poisoned ${nameOf(s, poison)}.`);
      if (!deaths.some((d) => d.id === poison)) deaths.push({ id: poison, cause: 'poison' });
    }
  }

  for (const d of deaths) kill(s, d.id, d.cause, now);

  const lines = deaths.length
    ? deaths.map((d) => {
        const p = findPlayer(s, d.id)!;
        return d.cause === 'wolves'
          ? `${p.name}${roleNote(s, p)} was found at first light, torn by the wolves.`
          : `${p.name}${roleNote(s, p)} lies cold and pale. Poison, by the smell of it.`;
      })
    : ['A peaceful night. No one was taken.'];
  if (!deaths.length) pushLog(s, 'save', 'A peaceful night. No one died.', now);

  s.announcement = { kind: 'dawn', title: 'The town awakens…', lines, deaths };
  for (const l of lines) pushChat(s, 'village', '', l, now);
  enterPhase(s, 'dawn', now, DAWN_MS);
}

// ── Day vote ────────────────────────────────────────────────
function voteSummary(s: GameState, votes: Record<string, string>) {
  const by = new Map<string, string[]>();
  for (const [voter, t] of Object.entries(votes)) {
    if (!by.has(t)) by.set(t, []);
    by.get(t)!.push(nameOf(s, voter));
  }
  if (!by.size) return 'No votes were cast.';
  return [...by.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([t, vs]) => `${t === 'skip' ? 'Skip' : nameOf(s, t)} ← ${vs.join(', ')}`)
    .join(' · ');
}

function resolveVote(s: GameState, ctx: Ctx) {
  const { now } = ctx;
  const isRunoff = s.phase === 'runoff';
  const votes: Record<string, string> = {};
  for (const [voter, t] of Object.entries(s.votes)) if (findPlayer(s, voter)?.alive) votes[voter] = t;

  const counts = new Map<string, number>();
  for (const t of Object.values(votes)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const skip = counts.get('skip') ?? 0;
  counts.delete('skip');
  const top = counts.size ? Math.max(...counts.values()) : 0;
  const leaders = s.players.filter((p) => counts.get(p.id) === top).map((p) => p.id);

  pushTimeline(s, 'day', 'vote', `${isRunoff ? 'Runoff' : 'Vote'}: ${voteSummary(s, votes)}`);

  let eliminated: string | null = null;
  let lines: string[];
  if (top === 0 || skip >= top) {
    lines = [Object.keys(votes).length ? 'The village stayed its hand. No one was condemned.' : 'No one dared to cast a vote.'];
  } else if (leaders.length > 1) {
    if (!isRunoff && s.settings.tieRule === 'runoff') {
      s.voteHistory.push({ round: s.round, runoff: false, votes, eliminated: null });
      s.runoff = leaders;
      s.votes = {};
      enterPhase(s, 'runoff', now, RUNOFF_S * 1000);
      const names = leaders.map((id) => nameOf(s, id)).join(' and ');
      pushLog(s, 'vote', `A tie between ${names}. A runoff is called.`, now);
      pushChat(s, 'village', '', `A tie between ${names}. Twenty seconds for a final vote.`, now);
      return;
    }
    lines = ['The vote ended in deadlock. No one was condemned.'];
  } else {
    eliminated = leaders[0];
  }

  s.voteHistory.push({ round: s.round, runoff: isRunoff, votes, eliminated });
  const deaths: Death[] = [];
  if (eliminated) {
    const p = findPlayer(s, eliminated)!;
    kill(s, eliminated, 'vote', now);
    deaths.push({ id: eliminated, cause: 'vote' });
    lines = [`${p.name}${roleNote(s, p)} is led to the gallows by ${top} vote${top === 1 ? '' : 's'}.`];
  } else {
    pushLog(s, 'vote', lines![0], now);
  }
  s.announcement = { kind: 'verdict', title: eliminated ? 'The verdict' : 'No verdict', lines: lines!, deaths };
  for (const l of lines!) pushChat(s, 'village', '', l, now);
  enterPhase(s, 'verdict', now, VERDICT_MS);
}

// ── Lobby reset ─────────────────────────────────────────────
function resetToLobby(s: GameState, now: number) {
  s.players = s.players.filter((p) => p.isBot || p.connected);
  for (const p of s.players) {
    p.alive = true;
    p.role = null;
    p.ready = false;
  }
  s.round = 0;
  s.night = { wolfVotes: {}, seer: {}, doctor: {}, witch: {}, allDoneAt: null };
  s.votes = {};
  s.runoff = null;
  s.dayReady = [];
  s.accusations = {};
  s.voteHistory = [];
  s.announcement = null;
  s.hunter = null;
  s.winner = null;
  s.chat = [];
  s.log = [];
  s.timeline = [];
  s.claims = [];
  s.mentions = [];
  s.botPlans = {};
  s.botReplies = [];
  pushChat(s, 'village', '', 'A fresh deck is shuffled. The table awaits.', now);
  enterPhase(s, 'lobby', now, null);
}

function sanitizeSettings(cur: Settings, patch: Partial<Settings>): Settings {
  const clamp = (v: unknown, lo: number, hi: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  };
  const next: Settings = structuredClone(cur);
  if (patch.preset && ['classic', 'strategic', 'chaotic', 'custom'].includes(patch.preset)) next.preset = patch.preset;
  if (patch.custom) {
    const c = patch.custom;
    next.custom = {
      werewolf: clamp(c.werewolf, 1, 5, cur.custom.werewolf),
      seer: clamp(c.seer, 0, 1, cur.custom.seer),
      doctor: clamp(c.doctor, 0, 1, cur.custom.doctor),
      hunter: clamp(c.hunter, 0, 1, cur.custom.hunter),
      witch: clamp(c.witch, 0, 1, cur.custom.witch),
    };
  }
  if (patch.timers) {
    next.timers = {
      night: clamp(patch.timers.night, 15, 180, cur.timers.night),
      day: clamp(patch.timers.day, 30, 600, cur.timers.day),
      vote: clamp(patch.timers.vote, 15, 120, cur.timers.vote),
    };
  }
  if (typeof patch.anonymousVoting === 'boolean') next.anonymousVoting = patch.anonymousVoting;
  if (typeof patch.revealOnDeath === 'boolean') next.revealOnDeath = patch.revealOnDeath;
  if (patch.tieRule === 'none' || patch.tieRule === 'runoff') next.tieRule = patch.tieRule;
  return next;
}

const HOSTILE = /\b(wolf|wolves|werewolf|sus|suspect|suspicious|evil|liar|lying|lies|guilty|shady|fishy|vote|hang|kill|accuse|don'?t trust|lynch)\b/i;

// ── Commands ────────────────────────────────────────────────
export function applyCommand(s: GameState, playerId: string, cmd: Command, ctx: Ctx): Result {
  const { now } = ctx;
  const me = findPlayer(s, playerId);
  if (!me) return fail('You are not seated at this table.');
  const isHost = s.hostId === playerId;
  const target = 'target' in cmd && typeof cmd.target === 'string' ? findPlayer(s, cmd.target) : undefined;

  switch (cmd.type) {
    case 'updateProfile': {
      if (s.phase !== 'lobby') return fail('Names are set once the game begins.');
      const name = cleanName(cmd.name);
      if (!name) return fail('Choose a name.');
      if (s.players.some((p) => p.id !== me.id && p.name.toLowerCase() === name.toLowerCase())) return fail('That name is taken.');
      me.name = name;
      if ((EMBLEMS as readonly string[]).includes(cmd.emblem)) me.emblem = cmd.emblem;
      break;
    }
    case 'updateSettings':
      if (!isHost || s.phase !== 'lobby') return fail('Only the host can change the house rules.');
      s.settings = sanitizeSettings(s.settings, cmd.settings);
      break;
    case 'addBot': {
      if (!isHost) return fail('Only the host can invite bots.');
      const err = addBot(s, ctx.rng, now);
      if (err) return fail(err);
      break;
    }
    case 'fillBots': {
      if (!isHost) return fail('Only the host can invite bots.');
      const total = Math.min(MAX_PLAYERS, Math.max(0, Math.round(cmd.total)));
      while (s.players.length < total) if (addBot(s, ctx.rng, now)) break;
      break;
    }
    case 'kick':
      if (!isHost || s.phase !== 'lobby') return fail('Only the host can do that, and only in the lobby.');
      if (cmd.playerId === s.hostId) return fail('The host cannot leave this way.');
      removePlayer(s, cmd.playerId);
      break;
    case 'start':
      if (!isHost) return fail('Only the host can begin.');
      if (s.phase !== 'lobby') return fail('The game has already begun.');
      return bump(s, startGame(s, ctx));
    case 'ready':
      if (s.phase !== 'reveal') return fail('Not now.');
      me.ready = true;
      break;
    case 'wolfVote':
      if (s.phase !== 'night' || !me.alive || me.role !== 'werewolf') return fail('Only living wolves hunt at night.');
      if (!target?.alive || target.role === 'werewolf') return fail('Choose a living villager.');
      s.night.wolfVotes[me.id] = target.id;
      break;
    case 'seer': {
      if (s.phase !== 'night' || !me.alive || me.role !== 'seer') return fail('Only the Seer may look.');
      if (s.night.seer[me.id]) return fail('You have already looked tonight.');
      if (!target?.alive || target.id === me.id) return fail('Choose another living player.');
      s.night.seer[me.id] = target.id;
      const evil = target.role === 'werewolf';
      (s.seerResults[me.id] ??= []).push({ target: target.id, evil, round: s.round });
      pushTimeline(s, 'night', 'seer', `${me.name} (Seer) saw ${target.name}: ${evil ? 'Evil' : 'Good'}.`);
      break;
    }
    case 'doctor':
      if (s.phase !== 'night' || !me.alive || me.role !== 'doctor') return fail('Only the Doctor may protect.');
      if (s.night.doctor[me.id]) return fail('You have already chosen tonight.');
      if (!target?.alive) return fail('Choose a living player.');
      if (s.lastDoctorTarget[me.id] === target.id) return fail('You protected them last night. Choose someone else.');
      s.night.doctor[me.id] = target.id;
      break;
    case 'witch': {
      if (s.phase !== 'night' || !me.alive || me.role !== 'witch') return fail('Only the Witch brews at night.');
      if (s.night.witch[me.id]) return fail('Your choice is made.');
      const pot = s.witchPotions[me.id] ?? { save: false, poison: false };
      if (cmd.save && !pot.save) return fail('Your elixir is spent.');
      let poison: string | null = null;
      if (cmd.poison) {
        const t = findPlayer(s, cmd.poison);
        if (!pot.poison) return fail('Your poison is spent.');
        if (!t?.alive || t.id === me.id) return fail('Choose another living player to poison.');
        poison = t.id;
      }
      s.night.witch[me.id] = { save: !!cmd.save, poison };
      break;
    }
    case 'dayReady':
      if (s.phase !== 'day' || !me.alive) return fail('Not now.');
      s.dayReady = s.dayReady.filter((x) => x !== me.id);
      if (cmd.ready) s.dayReady.push(me.id);
      break;
    case 'accuse': {
      if (s.phase !== 'day' || !me.alive) return fail('Accusations are made by day.');
      if (cmd.target == null) {
        delete s.accusations[me.id];
        break;
      }
      if (!target?.alive || target.id === me.id) return fail('Point at another living player.');
      if (s.accusations[me.id] === target.id) break;
      s.accusations[me.id] = target.id;
      s.mentions.push({ from: me.id, target: target.id, round: s.round, hostile: true });
      pushLog(s, 'accuse', `${me.name} points an accusing finger at ${target.name}.`, now, target.id);
      break;
    }
    case 'vote': {
      if ((s.phase !== 'vote' && s.phase !== 'runoff') || !me.alive) return fail('Only the living vote, and only at the trial.');
      if (cmd.target !== 'skip') {
        if (!target?.alive) return fail('Choose a living player.');
        if (target.id === me.id) return fail('You cannot vote for yourself.');
        if (s.phase === 'runoff' && !s.runoff?.includes(target.id)) return fail('The runoff is between the tied players only.');
      }
      s.votes[me.id] = cmd.target === 'skip' ? 'skip' : target!.id;
      break;
    }
    case 'hunterShot': {
      const h = s.hunter;
      if (s.phase !== 'hunter' || !h || h.id !== me.id || h.done) return fail('This shot is not yours to take.');
      h.done = true;
      if (cmd.target) {
        const t = findPlayer(s, cmd.target);
        if (!t?.alive) {
          h.done = false;
          return fail('Choose a living player.');
        }
        h.shot = t.id;
        kill(s, t.id, 'hunter', now);
        pushTimeline(s, 'night', 'hunter', `${me.name} (Hunter) shot ${t.name}.`);
        const line = `${t.name}${roleNote(s, t)} falls to the Hunter's final shot.`;
        s.announcement = { kind: 'hunter', title: 'A shot rings out', lines: [line], deaths: [{ id: t.id, cause: 'hunter' }] };
        pushChat(s, 'village', '', line, now);
      } else {
        s.announcement = { kind: 'hunter', title: 'The rifle lowers', lines: [`${me.name} chose mercy. No shot was fired.`], deaths: [] };
        pushLog(s, 'info', `${me.name} chose not to fire.`, now);
      }
      s.phaseEndsAt = now + 5000;
      break;
    }
    case 'chat': {
      const text = cmd.text.replace(/\s+/g, ' ').trim().slice(0, 280);
      if (!text) return fail('Say something.');
      if (!writableChannels(s, me).includes(cmd.channel)) return fail('You cannot speak in that channel now.');
      pushChat(s, cmd.channel, me.id, text, now);
      if (cmd.channel === 'village' && s.phase !== 'lobby' && s.phase !== 'gameover') {
        for (const p of s.players) {
          if (p.id === me.id) continue;
          const first = escapeRegExp(p.name.split(' ')[0]);
          if (new RegExp(`\\b${first}\\b`, 'i').test(text)) {
            const m = { from: me.id, target: p.id, round: s.round, hostile: HOSTILE.test(text) };
            s.mentions.push(m);
            if (!me.isBot) onChatForBots(s, m, ctx);
          }
        }
        if (s.mentions.length > 200) s.mentions.splice(0, s.mentions.length - 200);
      }
      break;
    }
    case 'playAgain':
      if (!isHost) return fail('Only the host can gather a new game.');
      if (s.phase !== 'gameover') return fail('The game is not over yet.');
      resetToLobby(s, now);
      break;
    default:
      return fail('Unknown command.');
  }
  s.version++;
  return OK;
}

function bump(s: GameState, r: Result) {
  if (r.ok) s.version++;
  return r;
}

// ── Clock ───────────────────────────────────────────────────
/** Advance timers. Returns true if state changed. */
export function tick(s: GameState, ctx: Ctx): boolean {
  const { now } = ctx;
  const before = s.version;
  const expired = s.phaseEndsAt != null && now >= s.phaseEndsAt;
  const present = (p: Player) => p.isBot || p.connected;

  switch (s.phase) {
    case 'reveal':
      if (expired || s.players.every((p) => p.ready || !present(p))) enterNight(s, now);
      break;
    case 'night':
      if (expired) resolveNight(s, ctx);
      else if (nightDone(s)) {
        if (s.night.allDoneAt == null) {
          s.night.allDoneAt = now;
          s.phaseEndsAt = Math.min(s.phaseEndsAt ?? now + SETTLE_MS, now + SETTLE_MS);
          s.version++;
        }
      } else if (s.night.allDoneAt != null) {
        s.night.allDoneAt = null; // a wolf changed their mind; keep the shortened clock
      }
      break;
    case 'dawn':
      if (expired) afterDeaths(s, 'day', now);
      break;
    case 'day': {
      const alive = alivePlayers(s);
      if (expired || alive.every((p) => s.dayReady.includes(p.id) || !present(p))) enterVote(s, now);
      break;
    }
    case 'vote':
    case 'runoff': {
      if (expired) resolveVote(s, ctx);
      else {
        const alive = alivePlayers(s);
        const allIn = alive.every((p) => s.votes[p.id] || !present(p));
        if (allIn && s.phaseEndsAt! > now + SETTLE_MS) {
          s.phaseEndsAt = now + SETTLE_MS;
          s.version++;
        }
      }
      break;
    }
    case 'verdict':
      if (expired) afterDeaths(s, 'night', now);
      break;
    case 'hunter':
      if (expired) finishHunter(s, now);
      break;
  }
  return s.version !== before;
}

/** Shift every absolute timestamp forward (used when a paused local game resumes). */
export function rebase(s: GameState, deltaMs: number) {
  s.phaseStartedAt += deltaMs;
  if (s.phaseEndsAt != null) s.phaseEndsAt += deltaMs;
  if (s.night.allDoneAt != null) s.night.allDoneAt += deltaMs;
  for (const plan of Object.values(s.botPlans)) {
    plan.actAt += deltaMs;
    plan.readyAt += deltaMs;
    plan.chatAt = plan.chatAt.map((t) => t + deltaMs);
  }
  for (const r of s.botReplies) r.at += deltaMs;
}
