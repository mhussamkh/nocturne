// ─────────────────────────────────────────────────────────────
// Bot players. Bots only reason from what their seat could know:
// public claims, accusations, public vote history and revealed
// roles, plus their own private knowledge (Seer results, pack).
// ─────────────────────────────────────────────────────────────
import type { BotPlan, Command, GameState, Mention, Player } from './types';
import { aliveWolves, findPlayer, hash01, nameOf, pick, wolfConsensus, type Rng } from './util';

type Apply = (playerId: string, cmd: Command) => void;
interface BotCtx {
  now: number;
  rng: Rng;
}

const between = (rng: Rng, a: number, b: number) => a + rng() * (b - a);
const fill = (tpl: string, n: string) => tpl.replace(/\{n\}/g, n);

const LINES = {
  accuse: [
    '{n} has been awfully quiet. Too quiet.',
    "Something about {n} doesn't sit right with me.",
    "I'm watching {n}. Their story keeps shifting.",
    'If I had to vote right now, it would be {n}.',
    '{n}, where were you when the screaming started?',
    'Did anyone else notice how fast {n} changed the subject?',
  ],
  neutral: [
    'Who has something real to share? Guesses alone will not save us.',
    "Let's not rush anyone to the gallows. Think first.",
    'The wolves are among us, smiling. Watch the quiet ones.',
    "I'm with the village. Watch how people vote. Votes don't lie.",
    'Every wrong vote feeds the wolves.',
    'Whoever is protecting us, keep doing it quietly.',
  ],
  grief: ["Poor {n}. They didn't deserve that.", '{n}… the wolves must have feared what they knew.', "We'll avenge {n}. I swear it."],
  peaceful: ['A quiet night. Someone was standing guard.', 'No blood tonight. Small mercies.'],
  defend: [
    "Me? I'm as frightened as you are, {n}.",
    'Careful, {n}. Accusing the innocent is how the wolves win.',
    "I've nothing to hide. Ask yourselves why {n} is pushing so hard.",
    "Wrong tree, {n}. I'm village through and through.",
  ],
  friendly: ['I hear you, {n}.', "Fair point, {n}. Let's see how the votes fall.", 'Agreed, {n}. Stay sharp.'],
  wolfPick: ["Let's take {n} tonight.", '{n}. They are getting too close.', 'I say {n}. Quick and quiet.'],
};

// ── Knowledge ───────────────────────────────────────────────
/** Suspicion scores, from this bot's seat, for every living player but itself. */
export function suspicion(s: GameState, bot: Player): Map<string, number> {
  const sus = new Map<string, number>();
  const others = s.players.filter((p) => p.alive && p.id !== bot.id);
  for (const p of others) sus.set(p.id, hash01(bot.id + p.id) * 1.2);
  const add = (id: string, v: number) => sus.has(id) && sus.set(id, sus.get(id)! + v);

  const claimers = [...new Set(s.claims.map((c) => c.by))];
  for (const c of s.claims) {
    if (c.by === bot.id) continue;
    const trust = claimers.length === 1 ? 1 : 0.45;
    add(c.target, c.evil ? 6 * trust : -3 * trust);
    if (claimers.length > 1) add(c.by, 1.5);
  }

  for (const m of s.mentions) {
    if (!m.hostile || m.round < s.round - 1) continue;
    add(m.target, 0.45);
    if (m.target === bot.id) add(m.from, 1.1);
  }

  if (!s.settings.anonymousVoting && s.settings.revealOnDeath) {
    for (const rec of s.voteHistory) {
      if (!rec.eliminated) continue;
      const wasWolf = findPlayer(s, rec.eliminated)?.role === 'werewolf';
      for (const [voter, t] of Object.entries(rec.votes)) {
        if (t === rec.eliminated) add(voter, wasWolf ? -1.2 : 1.3);
        else if (wasWolf && t !== 'skip') add(voter, 0.6);
      }
    }
  }

  for (const r of s.seerResults[bot.id] ?? []) add(r.target, r.evil ? 50 : -50);
  if (bot.role === 'werewolf') for (const w of aliveWolves(s)) add(w.id, -100);
  return sus;
}

function argmax(scores: Map<string, number>, allowed?: (id: string) => boolean) {
  let best: string | null = null;
  let bestV = -Infinity;
  for (const [id, v] of scores) {
    if (allowed && !allowed(id)) continue;
    if (v > bestV) {
      best = id;
      bestV = v;
    }
  }
  return { id: best, score: bestV };
}

function voteCounts(s: GameState) {
  const c = new Map<string, number>();
  if (s.settings.anonymousVoting) return c;
  for (const t of Object.values(s.votes)) if (t !== 'skip') c.set(t, (c.get(t) ?? 0) + 1);
  return c;
}

/** Who this bot wants gone by day. */
function dayTarget(s: GameState, bot: Player, rng: Rng, allowed?: (id: string) => boolean) {
  const counts = voteCounts(s);
  const scores = new Map<string, number>();
  if (bot.role === 'werewolf') {
    const wolves = new Set(aliveWolves(s).map((w) => w.id));
    for (const p of s.players) {
      if (!p.alive || p.id === bot.id || wolves.has(p.id)) continue;
      let v = rng() * 1.5 + (counts.get(p.id) ?? 0) * 0.9;
      if (s.claims.some((c) => c.by === p.id)) v += 4;
      v += s.mentions.filter((m) => m.from === p.id && m.hostile && wolves.has(m.target)).length * 0.8;
      scores.set(p.id, v);
    }
  } else {
    for (const [id, v] of suspicion(s, bot)) scores.set(id, v + (counts.get(id) ?? 0) * 0.6 + rng() * 0.8);
  }
  return argmax(scores, allowed);
}

// ── Night choices ───────────────────────────────────────────
function nightAction(s: GameState, bot: Player, rng: Rng, apply: Apply) {
  const alive = s.players.filter((p) => p.alive);
  switch (bot.role) {
    case 'werewolf': {
      const wolves = aliveWolves(s);
      const humanVote = wolves.filter((w) => !w.isBot).map((w) => s.night.wolfVotes[w.id]).find(Boolean);
      const botVote = wolves.filter((w) => w.isBot && w.id !== bot.id).map((w) => s.night.wolfVotes[w.id]).find(Boolean);
      let target = humanVote ?? botVote;
      if (!target) {
        const wolfIds = new Set(wolves.map((w) => w.id));
        const scores = new Map<string, number>();
        for (const p of alive) {
          if (wolfIds.has(p.id)) continue;
          let v = rng() * 2;
          if (s.claims.some((c) => c.by === p.id)) v += 6;
          v += s.mentions.filter((m) => m.from === p.id && m.hostile && wolfIds.has(m.target)).length;
          scores.set(p.id, v);
        }
        target = argmax(scores).id ?? undefined;
        if (target && wolves.length > 1) apply(bot.id, { type: 'chat', channel: 'wolves', text: fill(pick(LINES.wolfPick, rng)!, nameOf(s, target)) });
      }
      if (target) apply(bot.id, { type: 'wolfVote', target });
      break;
    }
    case 'seer': {
      const seen = new Set((s.seerResults[bot.id] ?? []).map((r) => r.target));
      const sus = suspicion(s, bot);
      const { id } = argmax(sus, (pid) => !seen.has(pid));
      const target = id ?? pick(alive.filter((p) => p.id !== bot.id), rng)?.id;
      if (target) apply(bot.id, { type: 'seer', target });
      break;
    }
    case 'doctor': {
      const blocked = s.lastDoctorTarget[bot.id];
      const claimers = [...new Set(s.claims.map((c) => c.by))].filter((id) => findPlayer(s, id)?.alive);
      let target: string | undefined;
      if (claimers.length === 1 && claimers[0] !== blocked) target = claimers[0];
      else if (rng() < 0.4 && blocked !== bot.id) target = bot.id;
      else {
        const sus = suspicion(s, bot);
        let best: string | undefined;
        let bestV = Infinity;
        for (const [id, v] of sus) if (id !== blocked && v + rng() < bestV) [best, bestV] = [id, v];
        target = best ?? (blocked !== bot.id ? bot.id : undefined);
      }
      if (target) apply(bot.id, { type: 'doctor', target });
      break;
    }
    case 'witch': {
      const pot = s.witchPotions[bot.id];
      if (!pot) return;
      const victim = wolfConsensus(s);
      const sus = suspicion(s, bot);
      const claimers = new Set(s.claims.map((c) => c.by));
      const save =
        pot.save && !!victim && (sus.get(victim) ?? 0) < 4 && (victim === bot.id || claimers.has(victim) || rng() < 0.55);
      const top = argmax(sus, (id) => id !== victim || !save);
      const poison = pot.poison && s.round >= 2 && top.id && top.score >= 4 && rng() < 0.75 ? top.id : null;
      apply(bot.id, { type: 'witch', save, poison });
      break;
    }
  }
}

// ── Talk ────────────────────────────────────────────────────
function dayLine(s: GameState, bot: Player, rng: Rng, apply: Apply): string | null {
  // A Seer bot reveals itself once it has something worth saying.
  if (bot.role === 'seer' && !s.claims.some((c) => c.by === bot.id)) {
    const res = (s.seerResults[bot.id] ?? []).filter((r) => findPlayer(s, r.target)?.alive);
    const aliveCount = s.players.filter((p) => p.alive).length;
    const found = res.find((r) => r.evil);
    if (found || (res.length && (s.round >= 3 || aliveCount <= 5))) {
      for (const r of res) s.claims.push({ by: bot.id, role: 'seer', round: s.round, target: r.target, evil: r.evil });
      if (found) {
        apply(bot.id, { type: 'accuse', target: found.target });
        return `I am the Seer. I looked into ${nameOf(s, found.target)}: a werewolf. Vote them out.`;
      }
      return `I am the Seer. ${res.map((r) => nameOf(s, r.target)).join(' and ')} ${res.length > 1 ? 'are' : 'is'} Good. Look elsewhere.`;
    }
  }
  // A wolf bot may counter-claim a Seer who outed the pack.
  if (bot.role === 'werewolf' && !s.claims.some((c) => c.by === bot.id)) {
    const wolfIds = new Set(s.players.filter((p) => p.role === 'werewolf').map((p) => p.id));
    const threat = s.claims.find((c) => c.evil && wolfIds.has(c.target) && findPlayer(s, c.by)?.alive && !wolfIds.has(c.by));
    if (threat && rng() < 0.5) {
      s.claims.push({ by: bot.id, role: 'seer', round: s.round, target: threat.by, evil: true });
      apply(bot.id, { type: 'accuse', target: threat.by });
      return `They lie. I am the true Seer, and ${nameOf(s, threat.by)} is the wolf among us.`;
    }
  }
  const { id, score } = dayTarget(s, bot, rng);
  if (id && (score > 2.2 || rng() < 0.45)) {
    if (score > 2.2) apply(bot.id, { type: 'accuse', target: id });
    return fill(pick(LINES.accuse, rng)!, nameOf(s, id));
  }
  return pick(LINES.neutral, rng)!;
}

function dawnLine(s: GameState, rng: Rng): string | null {
  const deaths = s.announcement?.deaths ?? [];
  if (!deaths.length) return pick(LINES.peaceful, rng)!;
  return fill(pick(LINES.grief, rng)!, nameOf(s, deaths[0].id));
}

/** Called when a human mentions someone in village chat. */
export function onChatForBots(s: GameState, m: Mention, ctx: BotCtx) {
  const bot = findPlayer(s, m.target);
  if (!bot?.isBot || !bot.alive || ctx.rng() > 0.8) return;
  if (s.botReplies.some((r) => r.botId === bot.id)) return;
  const from = nameOf(s, m.from).split(' ')[0];
  const text = fill(pick(m.hostile ? LINES.defend : LINES.friendly, ctx.rng)!, from);
  s.botReplies.push({ botId: bot.id, at: ctx.now + between(ctx.rng, 1800, 4200), text });
}

// ── Scheduling ──────────────────────────────────────────────
function ensurePlan(s: GameState, bot: Player, rng: Rng): BotPlan {
  const key = `${s.phase}:${s.round}:${s.phaseStartedAt}`;
  const existing = s.botPlans[bot.id];
  if (existing?.key === key) return existing;
  const start = s.phaseStartedAt;
  const dur = (s.phaseEndsAt ?? start + 30000) - start;
  const cap = (ms: number) => start + Math.min(ms, dur * 0.75);
  const plan: BotPlan = { key, actAt: start, readyAt: 0, chatAt: [], acted: false };
  switch (s.phase) {
    case 'reveal':
      plan.actAt = start + between(rng, 600, 2500);
      break;
    case 'night':
      plan.actAt =
        bot.role === 'witch' ? cap(between(rng, 6000, 11000)) :
        bot.role === 'werewolf' ? cap(between(rng, 1500, 5000)) : cap(between(rng, 2000, 7000));
      break;
    case 'day': {
      const n = bot.alive ? (rng() < 0.85 ? 1 : 0) + (rng() < 0.45 ? 1 : 0) : 0;
      for (let i = 0; i < n; i++) plan.chatAt.push(start + between(rng, 2500, Math.max(4000, dur * 0.6)));
      plan.chatAt.sort((a, b) => a - b);
      plan.readyAt = start + dur * between(rng, 0.45, 0.85);
      break;
    }
    case 'dawn':
      if (bot.alive && rng() < 0.3) plan.chatAt.push(start + between(rng, 2500, 6000));
      break;
    case 'vote':
    case 'runoff':
      plan.actAt = cap(between(rng, 2500, 10000));
      break;
    case 'hunter':
      plan.actAt = start + between(rng, 2500, 5000);
      break;
  }
  s.botPlans[bot.id] = plan;
  return plan;
}

/** Let every bot take whatever action is due. */
export function stepBots(s: GameState, ctx: BotCtx, apply: Apply) {
  const { now, rng } = ctx;
  if (s.phase === 'lobby' || s.phase === 'gameover') return;

  // Replies to humans who addressed a bot.
  for (const r of s.botReplies.filter((x) => x.at <= now)) {
    s.botReplies = s.botReplies.filter((x) => x !== r);
    const bot = findPlayer(s, r.botId);
    if (bot?.alive && ['day', 'vote', 'runoff', 'dawn', 'verdict'].includes(s.phase)) {
      apply(bot.id, { type: 'chat', channel: 'village', text: r.text });
    }
  }

  const humanReady = s.players.some((p) => !p.isBot && p.alive && s.dayReady.includes(p.id));

  for (const bot of s.players.filter((p) => p.isBot)) {
    if (s.phase as string === 'gameover') return; // a bot's action may have ended the game
    const plan = ensurePlan(s, bot, rng);

    if (s.phase === 'reveal') {
      if (!bot.ready && now >= plan.actAt) apply(bot.id, { type: 'ready' });
      continue;
    }
    if (s.phase === 'hunter') {
      if (s.hunter?.id === bot.id && !s.hunter.done && now >= plan.actAt) {
        const { id } = argmax(suspicion(s, bot));
        apply(bot.id, { type: 'hunterShot', target: id });
      }
      continue;
    }
    if (!bot.alive) continue;

    switch (s.phase) {
      case 'night':
        if (!plan.acted && now >= plan.actAt) {
          plan.acted = true;
          nightAction(s, bot, rng, apply);
        } else if (plan.acted && bot.role === 'werewolf') {
          // Defer to human packmates if they change their mind.
          const human = aliveWolves(s).find((w) => !w.isBot && s.night.wolfVotes[w.id]);
          const want = human ? s.night.wolfVotes[human.id] : undefined;
          if (want && s.night.wolfVotes[bot.id] !== want) apply(bot.id, { type: 'wolfVote', target: want });
        }
        break;
      case 'dawn':
        if (plan.chatAt.length && now >= plan.chatAt[0]) {
          plan.chatAt.shift();
          const line = dawnLine(s, rng);
          if (line) apply(bot.id, { type: 'chat', channel: 'village', text: line });
        }
        break;
      case 'day':
        if (plan.chatAt.length && now >= plan.chatAt[0]) {
          plan.chatAt.shift();
          const line = dayLine(s, bot, rng, apply);
          if (line) apply(bot.id, { type: 'chat', channel: 'village', text: line });
        }
        if (humanReady && plan.readyAt > now + 4000) plan.readyAt = now + between(rng, 1000, 3500);
        if (!s.dayReady.includes(bot.id) && now >= plan.readyAt) apply(bot.id, { type: 'dayReady', ready: true });
        break;
      case 'vote':
      case 'runoff':
        if (!plan.acted && now >= plan.actAt) {
          plan.acted = true;
          const runoff = s.runoff;
          const allowed = runoff ? (id: string) => runoff.includes(id) : undefined;
          const { id, score } = dayTarget(s, bot, rng, allowed);
          const skip = !id || (!runoff && bot.role !== 'werewolf' && score < 1 && rng() < 0.3);
          apply(bot.id, { type: 'vote', target: skip ? 'skip' : id! });
        }
        break;
    }
  }
}
