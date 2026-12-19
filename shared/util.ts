import type { ChatChannel, GameState, LogKind, Params, Player, TimelineKind, VoteTally } from './types';

export type Rng = () => number;

export const findPlayer = (s: GameState, id: string | null | undefined): Player | undefined =>
  id ? s.players.find((p) => p.id === id) : undefined;

export const nameOf = (s: GameState, id: string | null | undefined) => findPlayer(s, id)?.name ?? 'Someone';

export const alivePlayers = (s: GameState) => s.players.filter((p) => p.alive);
export const aliveWolves = (s: GameState) => s.players.filter((p) => p.alive && p.role === 'werewolf');
export const aliveWith = (s: GameState, role: Player['role']) => s.players.filter((p) => p.alive && p.role === role);

export function nextId(s: GameState, prefix: string) {
  s.seq += 1;
  return `${prefix}${s.seq.toString(36)}`;
}

export function pushLog(s: GameState, kind: LogKind, key: string, params: Params, now: number, subject?: string) {
  s.log.push({ id: nextId(s, 'l'), round: s.round, kind, key, params, at: now, subject });
  if (s.log.length > 300) s.log.splice(0, s.log.length - 300);
}

/** Narrator or bot line, stored as a translatable key. */
export function pushChat(s: GameState, channel: ChatChannel, from: string, key: string, params: Params, now: number) {
  s.chat.push({ id: nextId(s, 'm'), channel, from, key, params, at: now });
  trimChat(s);
}

/** What a human typed, stored verbatim. */
export function pushText(s: GameState, channel: ChatChannel, from: string, text: string, now: number) {
  s.chat.push({ id: nextId(s, 'm'), channel, from, text, at: now });
  trimChat(s);
}

function trimChat(s: GameState) {
  if (s.chat.length > 250) s.chat.splice(0, s.chat.length - 250);
}

export function pushTimeline(s: GameState, phase: 'night' | 'day', kind: TimelineKind, key: string, params: Params = {}, tally?: VoteTally[]) {
  s.timeline.push({ id: nextId(s, 't'), round: s.round, phase, kind, key, params, ...(tally ? { tally } : {}) });
}

export function shuffle<T>(arr: T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = <T,>(arr: T[], rng: Rng): T | undefined => (arr.length ? arr[Math.floor(rng() * arr.length)] : undefined);

/** Votes of living wolves, counted. */
export function wolfTally(s: GameState): Map<string, number> {
  const tally = new Map<string, number>();
  for (const w of aliveWolves(s)) {
    const t = s.night.wolfVotes[w.id];
    if (t && findPlayer(s, t)?.alive) tally.set(t, (tally.get(t) ?? 0) + 1);
  }
  return tally;
}

/** The pack's current leading choice. Ties go to the earliest seat unless an rng is given. */
export function wolfConsensus(s: GameState, rng?: Rng): string | null {
  const tally = wolfTally(s);
  if (!tally.size) return null;
  const top = Math.max(...tally.values());
  const leaders = s.players.filter((p) => tally.get(p.id) === top).map((p) => p.id);
  if (leaders.length === 1 || !rng) return leaders[0];
  return pick(leaders, rng) ?? null;
}

/** Simple, stable 0..1 hash used for per-bot personality. */
export function hash01(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
