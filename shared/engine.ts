// ─────────────────────────────────────────────────────────────
// Authoritative rules engine. Pure TypeScript, no I/O.
// The host (server or in-browser) owns one GameState and calls
// applyCommand() for player input and tick() on a timer.
// ─────────────────────────────────────────────────────────────
import {
  BOT_NAMES, BOT_NAMES_AR, DEFAULT_SETTINGS, MAX_PLAYERS, buildRoleList, validateComposition,
} from './roles';
import { writableChannels } from './rules';
import { onChatForBots } from './bots';
import type {
  Command, Death, DeathCause, Emblem, GameState, Msg, Params, Phase, Player, Settings, VoteTally,
} from './types';
import { EMBLEMS } from './types';
import {
  aliveWolves, alivePlayers, aliveWith, escapeRegExp, findPlayer, nameOf, nextId, pick, pushChat, pushLog,
  pushText, pushTimeline, shuffle, wolfConsensus, type Rng,
} from './util';

export interface Ctx {
  now: number;
  rng: Rng;
}
/** On failure, `error` is a message key (see src/i18n) and `params` fills it in. */
export type Result = { ok: true } | { ok: false; error: string; params?: Params };
const OK: Result = { ok: true };
const fail = (error: string, params?: Params): Result => ({ ok: false, error, ...(params ? { params } : {}) });

const DAWN_MS = 8000;
const VERDICT_MS = 7000;
const HUNTER_S = 20;
const REVEAL_S = 30;
const RUNOFF_S = 20;
const SETTLE_MS = 3000;

// ── Construction ────────────────────────────────────────────
export function createGame(code: string, host: { id: string; name: string; emblem: Emblem; photo?: string }, now: number): GameState {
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

/** Only Google's own image host: no arbitrary URLs (tracking pixels, mixed content). */
export function isPhotoUrl(url: string) {
  return /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\/[\w\-./=~%]+$/i.test(url) && url.length < 600;
}

export function cleanName(raw: string) {
  return raw.replace(/\s+/g, ' ').trim().slice(0, 18);
}

export function addPlayer(
  s: GameState,
  p: { id: string; name: string; emblem: Emblem; isBot: boolean; photo?: string },
  now: number,
): string | null {
  if (s.phase !== 'lobby') return 'err.started';
  if (s.players.length >= MAX_PLAYERS) return 'err.full';
  let name = cleanName(p.name) || 'Stranger';
  const taken = new Set(s.players.map((x) => x.name.toLowerCase()));
  if (taken.has(name.toLowerCase())) {
    let i = 2;
    while (taken.has(`${name} ${i}`.toLowerCase())) i++;
    name = `${name} ${i}`;
  }
  s.players.push({
    id: p.id, name, emblem: p.emblem, isBot: p.isBot, connected: true,
    ...(p.photo && isPhotoUrl(p.photo) ? { photo: p.photo } : {}),
    alive: true, role: null, ready: false, joinedAt: now,
  });
  if (!p.isBot) pushChat(s, 'village', '', 'chat.seated', { name }, now);
  s.version++;
  return null;
}

export function addBot(s: GameState, rng: Rng, now: number, lang: 'en' | 'ar' = 'en'): string | null {
  const used = new Set(s.players.map((p) => p.name));
  const pool = lang === 'ar' ? BOT_NAMES_AR : BOT_NAMES;
  const name = pick(pool.filter((n) => !used.has(n)), rng) ?? `${lang === 'ar' ? 'طيف' : 'Shade'} ${s.players.length + 1}`;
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
  if (!p.isBot) pushChat(s, 'village', '', 'chat.left', { name: p.name }, Date.now());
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

/** A message about a fallen player: the ".role" variant names their card when roles are revealed. */
function about(s: GameState, p: Player, key: string, extra: Params = {}): Msg {
  return s.settings.revealOnDeath && p.role
    ? { key: `${key}.role`, params: { name: p.name, role: p.role, ...extra } }
    : { key, params: { name: p.name, ...extra } };
}

function kill(s: GameState, id: string, cause: DeathCause, now: number) {
  const p = findPlayer(s, id);
  if (!p || !p.alive) return;
  p.alive = false;
  s.dayReady = s.dayReady.filter((x) => x !== id);
  delete s.accusations[id];
  const m = about(s, p, `log.death.${cause}`);
  pushLog(s, 'death', m.key, m.params!, now, p.id);
  pushTimeline(s, cause === 'vote' ? 'day' : 'night', 'death', `tl.death.${cause}`, { name: p.name, role: p.role! });
  if (p.role === 'hunter' && !s.hunter) s.hunter = { id: p.id, resume: 'day', shot: null, done: false };
}

function startGame(s: GameState, ctx: Ctx): Result {
  const err = validateComposition(s.settings, s.players.length);
  if (err) return fail(err.key, err.params);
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
  pushLog(s, 'phase', 'log.dealt', {}, ctx.now);
  pushChat(s, 'village', '', 'chat.dealt', {}, ctx.now);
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
  pushLog(s, 'phase', 'log.night', { n: s.round }, now);
  pushChat(s, 'village', '', 'chat.night', { n: s.round }, now);
  pushChat(s, 'wolves', '', 'chat.packStirs', {}, now);
}

function enterDay(s: GameState, now: number) {
  s.votes = {};
  s.runoff = null;
  s.dayReady = [];
  s.accusations = {};
  s.announcement = null;
  enterPhase(s, 'day', now, s.settings.timers.day * 1000);
  pushLog(s, 'phase', 'log.day', { n: s.round }, now);
}

function enterVote(s: GameState, now: number) {
  s.votes = {};
  s.runoff = null;
  enterPhase(s, 'vote', now, s.settings.timers.vote * 1000);
  pushLog(s, 'phase', 'log.voteCalled', {}, now);
  pushChat(s, 'village', '', 'chat.voteCalled', {}, now);
}

function endGame(s: GameState, winner: 'village' | 'wolves', now: number) {
  s.winner = winner;
  s.announcement = null;
  s.hunter = null;
  enterPhase(s, 'gameover', now, null);
  const key = winner === 'village' ? 'end.village' : 'end.wolves';
  pushLog(s, 'phase', key, {}, now);
  pushChat(s, 'village', '', key, {}, now);
}

/** After deaths: give a dead Hunter their shot, then check for victory, then move on. */
function afterDeaths(s: GameState, next: 'day' | 'night', now: number) {
  if (s.hunter && !s.hunter.done) {
    s.hunter.resume = next;
    s.announcement = null;
    enterPhase(s, 'hunter', now, HUNTER_S * 1000);
    pushChat(s, 'village', '', 'chat.hunterRaises', { name: nameOf(s, s.hunter.id) }, now);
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
    pushLog(s, 'info', 'log.hunterTrembled', { name: nameOf(s, h.id) }, now);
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

  if (target) pushTimeline(s, 'night', 'wolf', 'tl.wolvesStalked', { name: nameOf(s, target) });
  else pushTimeline(s, 'night', 'wolf', 'tl.wolvesNoAgree');

  const protectedIds = new Set<string>();
  for (const d of s.players.filter((p) => p.role === 'doctor')) {
    const t = d.alive ? s.night.doctor[d.id] : undefined;
    s.lastDoctorTarget[d.id] = t ?? null;
    if (t) {
      protectedIds.add(t);
      pushTimeline(s, 'night', 'doctor', 'tl.doctorWatched', { name: d.name, target: nameOf(s, t) });
    }
  }

  const witches = aliveWith(s, 'witch');
  if (target) {
    if (protectedIds.has(target)) {
      pushTimeline(s, 'night', 'save', 'tl.doctorSaved', { target: nameOf(s, target) });
    } else {
      const saver = witches.find((w) => s.night.witch[w.id]?.save && s.witchPotions[w.id]?.save);
      if (saver) {
        s.witchPotions[saver.id].save = false;
        pushTimeline(s, 'night', 'save', 'tl.witchSaved', { name: saver.name, target: nameOf(s, target) });
      } else {
        deaths.push({ id: target, cause: 'wolves' });
      }
    }
  }
  for (const w of witches) {
    const poison = s.night.witch[w.id]?.poison;
    if (poison && s.witchPotions[w.id]?.poison && findPlayer(s, poison)?.alive) {
      s.witchPotions[w.id].poison = false;
      pushTimeline(s, 'night', 'witch', 'tl.witchPoisoned', { name: w.name, target: nameOf(s, poison) });
      if (!deaths.some((d) => d.id === poison)) deaths.push({ id: poison, cause: 'poison' });
    }
  }

  for (const d of deaths) kill(s, d.id, d.cause, now);

  const lines: Msg[] = deaths.length
    ? deaths.map((d) => about(s, findPlayer(s, d.id)!, d.cause === 'wolves' ? 'dawn.wolves' : 'dawn.poison'))
    : [{ key: 'dawn.peaceful' }];
  if (!deaths.length) pushLog(s, 'save', 'log.peaceful', {}, now);

  s.announcement = { kind: 'dawn', title: 'ann.dawn', lines, deaths };
  for (const l of lines) pushChat(s, 'village', '', l.key, l.params ?? {}, now);
  enterPhase(s, 'dawn', now, DAWN_MS);
}

// ── Day vote ────────────────────────────────────────────────
function voteTally(s: GameState, votes: Record<string, string>): VoteTally[] {
  const by = new Map<string, string[]>();
  for (const [voter, t] of Object.entries(votes)) {
    if (!by.has(t)) by.set(t, []);
    by.get(t)!.push(nameOf(s, voter));
  }
  return [...by.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([t, voters]) => ({ target: t === 'skip' ? null : nameOf(s, t), voters }));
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

  pushTimeline(s, 'day', 'vote', isRunoff ? 'tl.runoff' : 'tl.vote', {}, voteTally(s, votes));

  let eliminated: string | null = null;
  let lines: Msg[] = [];
  if (top === 0 || skip >= top) {
    lines = [{ key: Object.keys(votes).length ? 'verdict.stayed' : 'verdict.noVotes' }];
  } else if (leaders.length > 1) {
    if (!isRunoff && s.settings.tieRule === 'runoff') {
      s.voteHistory.push({ round: s.round, runoff: false, votes, eliminated: null });
      s.runoff = leaders;
      s.votes = {};
      enterPhase(s, 'runoff', now, RUNOFF_S * 1000);
      const names = leaders.map((id) => nameOf(s, id));
      pushLog(s, 'vote', 'log.tie', { names }, now);
      pushChat(s, 'village', '', 'chat.tie', { names }, now);
      return;
    }
    lines = [{ key: 'verdict.deadlock' }];
  } else {
    eliminated = leaders[0];
  }

  s.voteHistory.push({ round: s.round, runoff: isRunoff, votes, eliminated });
  const deaths: Death[] = [];
  if (eliminated) {
    const p = findPlayer(s, eliminated)!;
    kill(s, eliminated, 'vote', now);
    deaths.push({ id: eliminated, cause: 'vote' });
    lines = [about(s, p, 'verdict.hanged', { count: top })];
  } else {
    pushLog(s, 'vote', lines[0].key, {}, now);
  }
  s.announcement = { kind: 'verdict', title: eliminated ? 'ann.verdict' : 'ann.noVerdict', lines, deaths };
  for (const l of lines) pushChat(s, 'village', '', l.key, l.params ?? {}, now);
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
  pushChat(s, 'village', '', 'chat.freshDeck', {}, now);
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
// Arabic has no ASCII word boundaries, so match these stems anywhere.
const HOSTILE_AR = /(ذئب|مستذئب|كذا?ب|يكذب|مشبوه|مريب|أشك|اشك|شرير|خائن|صوّتوا|صوتوا|اقتل|متهم|لا أثق|لا اثق)/;

// ── Commands ────────────────────────────────────────────────
export function applyCommand(s: GameState, playerId: string, cmd: Command, ctx: Ctx): Result {
  const { now } = ctx;
  const me = findPlayer(s, playerId);
  if (!me) return fail('err.notSeated');
  const isHost = s.hostId === playerId;
  const target = 'target' in cmd && typeof cmd.target === 'string' ? findPlayer(s, cmd.target) : undefined;

  switch (cmd.type) {
    case 'updateProfile': {
      if (s.phase !== 'lobby') return fail('err.nameLocked');
      const name = cleanName(cmd.name);
      if (!name) return fail('err.nameEmpty');
      if (s.players.some((p) => p.id !== me.id && p.name.toLowerCase() === name.toLowerCase())) return fail('err.nameTaken');
      me.name = name;
      if ((EMBLEMS as readonly string[]).includes(cmd.emblem)) me.emblem = cmd.emblem;
      break;
    }
    case 'updateSettings':
      if (!isHost || s.phase !== 'lobby') return fail('err.hostRules');
      s.settings = sanitizeSettings(s.settings, cmd.settings);
      break;
    case 'addBot': {
      if (!isHost) return fail('err.hostBots');
      const err = addBot(s, ctx.rng, now, cmd.lang === 'ar' ? 'ar' : 'en');
      if (err) return fail(err);
      break;
    }
    case 'fillBots': {
      if (!isHost) return fail('err.hostBots');
      const total = Math.min(MAX_PLAYERS, Math.max(0, Math.round(cmd.total)));
      while (s.players.length < total) if (addBot(s, ctx.rng, now, cmd.lang === 'ar' ? 'ar' : 'en')) break;
      break;
    }
    case 'kick':
      if (!isHost || s.phase !== 'lobby') return fail('err.hostLobby');
      if (cmd.playerId === s.hostId) return fail('err.hostKick');
      removePlayer(s, cmd.playerId);
      break;
    case 'start':
      if (!isHost) return fail('err.hostStart');
      if (s.phase !== 'lobby') return fail('err.started');
      return bump(s, startGame(s, ctx));
    case 'ready':
      if (s.phase !== 'reveal') return fail('err.notNow');
      me.ready = true;
      break;
    case 'wolfVote':
      if (s.phase !== 'night' || !me.alive || me.role !== 'werewolf') return fail('err.wolfOnly');
      if (!target?.alive || target.role === 'werewolf') return fail('err.pickVillager');
      s.night.wolfVotes[me.id] = target.id;
      break;
    case 'seer': {
      if (s.phase !== 'night' || !me.alive || me.role !== 'seer') return fail('err.seerOnly');
      if (s.night.seer[me.id]) return fail('err.seerDone');
      if (!target?.alive || target.id === me.id) return fail('err.pickOther');
      s.night.seer[me.id] = target.id;
      const evil = target.role === 'werewolf';
      (s.seerResults[me.id] ??= []).push({ target: target.id, evil, round: s.round });
      pushTimeline(s, 'night', 'seer', evil ? 'tl.seerEvil' : 'tl.seerGood', { name: me.name, target: target.name });
      break;
    }
    case 'doctor':
      if (s.phase !== 'night' || !me.alive || me.role !== 'doctor') return fail('err.doctorOnly');
      if (s.night.doctor[me.id]) return fail('err.doctorDone');
      if (!target?.alive) return fail('err.pickLiving');
      if (s.lastDoctorTarget[me.id] === target.id) return fail('err.doctorRepeat');
      s.night.doctor[me.id] = target.id;
      break;
    case 'witch': {
      if (s.phase !== 'night' || !me.alive || me.role !== 'witch') return fail('err.witchOnly');
      if (s.night.witch[me.id]) return fail('err.witchDone');
      const pot = s.witchPotions[me.id] ?? { save: false, poison: false };
      if (cmd.save && !pot.save) return fail('err.elixirSpent');
      let poison: string | null = null;
      if (cmd.poison) {
        const t = findPlayer(s, cmd.poison);
        if (!pot.poison) return fail('err.poisonSpent');
        if (!t?.alive || t.id === me.id) return fail('err.pickPoison');
        poison = t.id;
      }
      s.night.witch[me.id] = { save: !!cmd.save, poison };
      break;
    }
    case 'dayReady':
      if (s.phase !== 'day' || !me.alive) return fail('err.notNow');
      s.dayReady = s.dayReady.filter((x) => x !== me.id);
      if (cmd.ready) s.dayReady.push(me.id);
      break;
    case 'accuse': {
      if (s.phase !== 'day' || !me.alive) return fail('err.accuseDay');
      if (cmd.target == null) {
        delete s.accusations[me.id];
        break;
      }
      if (!target?.alive || target.id === me.id) return fail('err.pickOther');
      if (s.accusations[me.id] === target.id) break;
      s.accusations[me.id] = target.id;
      s.mentions.push({ from: me.id, target: target.id, round: s.round, hostile: true });
      pushLog(s, 'accuse', 'log.accuse', { name: me.name, target: target.name }, now, target.id);
      break;
    }
    case 'vote': {
      if ((s.phase !== 'vote' && s.phase !== 'runoff') || !me.alive) return fail('err.voteWhen');
      if (cmd.target !== 'skip') {
        if (!target?.alive) return fail('err.pickLiving');
        if (target.id === me.id) return fail('err.voteSelf');
        if (s.phase === 'runoff' && !s.runoff?.includes(target.id)) return fail('err.runoffOnly');
      }
      s.votes[me.id] = cmd.target === 'skip' ? 'skip' : target!.id;
      break;
    }
    case 'hunterShot': {
      const h = s.hunter;
      if (s.phase !== 'hunter' || !h || h.id !== me.id || h.done) return fail('err.notYourShot');
      h.done = true;
      if (cmd.target) {
        const t = findPlayer(s, cmd.target);
        if (!t?.alive) {
          h.done = false;
          return fail('err.pickLiving');
        }
        h.shot = t.id;
        kill(s, t.id, 'hunter', now);
        pushTimeline(s, 'night', 'hunter', 'tl.hunterShot', { name: me.name, target: t.name });
        const line = about(s, t, 'hunter.falls');
        s.announcement = { kind: 'hunter', title: 'ann.shot', lines: [line], deaths: [{ id: t.id, cause: 'hunter' }] };
        pushChat(s, 'village', '', line.key, line.params ?? {}, now);
      } else {
        s.announcement = { kind: 'hunter', title: 'ann.mercy', lines: [{ key: 'hunter.mercy', params: { name: me.name } }], deaths: [] };
        pushLog(s, 'info', 'log.hunterMercy', { name: me.name }, now);
      }
      s.phaseEndsAt = now + 5000;
      break;
    }
    case 'chat': {
      const text = cmd.text.replace(/\s+/g, ' ').trim().slice(0, 280);
      if (!text) return fail('err.chatEmpty');
      if (!writableChannels(s, me).includes(cmd.channel)) return fail('err.chatClosed');
      pushText(s, cmd.channel, me.id, text, now);
      if (cmd.channel === 'village' && s.phase !== 'lobby' && s.phase !== 'gameover') {
        const hostile = HOSTILE.test(text) || HOSTILE_AR.test(text);
        for (const p of s.players) {
          if (p.id === me.id) continue;
          const first = escapeRegExp(p.name.split(' ')[0]);
          // Unicode-aware word edges, so Arabic names are found too.
          if (new RegExp(`(?<![\\p{L}\\p{N}])${first}(?![\\p{L}\\p{N}])`, 'iu').test(text)) {
            const m = { from: me.id, target: p.id, round: s.round, hostile };
            s.mentions.push(m);
            if (!me.isBot) onChatForBots(s, m, ctx);
          }
        }
        if (s.mentions.length > 200) s.mentions.splice(0, s.mentions.length - 200);
      }
      break;
    }
    case 'botChat':
      if (!me.isBot) return fail('err.unknown');
      if (!writableChannels(s, me).includes(cmd.channel)) return fail('err.chatClosed');
      pushChat(s, cmd.channel, me.id, cmd.key, cmd.params ?? {}, now);
      break;
    case 'playAgain':
      if (!isHost) return fail('err.hostAgain');
      if (s.phase !== 'gameover') return fail('err.notOver');
      resetToLobby(s, now);
      break;
    default:
      return fail('err.unknown');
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
