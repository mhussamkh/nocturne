// Authoritative state filtering: build what ONE player may see.
// Nothing secret (roles, pack chat, Seer results, night picks)
// leaves the host unless this viewer is entitled to it.
import { teamOf } from './roles';
import { canSeeRole, readableChannels, writableChannels } from './rules';
import type { GameState, MyNightView, PlayerView } from './types';
import { aliveWolves, findPlayer, wolfConsensus } from './util';

export function viewFor(s: GameState, viewerId: string, now: number): PlayerView {
  const me = findPlayer(s, viewerId);
  const canRead = readableChannels(s, me);
  const publicVotes = !s.settings.anonymousVoting || s.phase === 'gameover';
  const inTrial = s.phase === 'vote' || s.phase === 'runoff';

  const aliveVoters = Object.entries(s.votes).filter(([v]) => findPlayer(s, v)?.alive);
  const counts: Record<string, number> = {};
  for (const [, t] of aliveVoters) counts[t] = (counts[t] ?? 0) + 1;

  let night: MyNightView | null = null;
  if (me && me.alive && s.phase === 'night' && me.role) {
    const isWolf = me.role === 'werewolf';
    const isWitch = me.role === 'witch';
    const done =
      isWolf ? !!s.night.wolfVotes[me.id] :
      me.role === 'seer' ? !!s.night.seer[me.id] :
      me.role === 'doctor' ? !!s.night.doctor[me.id] :
      isWitch ? !!s.night.witch[me.id] : true;
    const wolfVotes: Record<string, string> = {};
    if (isWolf) for (const w of aliveWolves(s)) if (s.night.wolfVotes[w.id]) wolfVotes[w.id] = s.night.wolfVotes[w.id];
    night = {
      done,
      wolfVotes: isWolf ? wolfVotes : null,
      wolfTarget: isWolf || isWitch ? wolfConsensus(s) : null,
      seerTarget: me.role === 'seer' ? s.night.seer[me.id] ?? null : null,
      doctorTarget: me.role === 'doctor' ? s.night.doctor[me.id] ?? null : null,
      doctorBlocked: me.role === 'doctor' ? s.lastDoctorTarget[me.id] ?? null : null,
      witchPotions: isWitch ? { ...s.witchPotions[me.id] } : null,
      witchChoice: isWitch ? s.night.witch[me.id] ?? null : null,
    };
  }

  const allies = me?.role === 'werewolf' ? s.players.filter((p) => p.role === 'werewolf' && p.id !== me.id).map((p) => p.id) : [];

  return {
    you: viewerId,
    code: s.code,
    hostId: s.hostId,
    phase: s.phase,
    round: s.round,
    phaseStartedAt: s.phaseStartedAt,
    phaseEndsAt: s.phaseEndsAt,
    serverNow: now,
    settings: structuredClone(s.settings),
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      emblem: p.emblem,
      photo: p.photo ?? null,
      isBot: p.isBot,
      connected: p.connected,
      alive: p.alive,
      ready: p.ready,
      isHost: p.id === s.hostId,
      role: canSeeRole(s, me, p) ? p.role : null,
    })),
    chat: s.chat.filter((m) => canRead.includes(m.channel)),
    log: s.log.slice(),
    votes: publicVotes && inTrial ? Object.fromEntries(aliveVoters) : null,
    voteCounts: publicVotes && inTrial ? counts : null,
    votedCount: aliveVoters.length,
    yourVote: s.votes[viewerId] ?? null,
    runoff: s.runoff ? s.runoff.slice() : null,
    dayReady: s.dayReady.slice(),
    accusations: { ...s.accusations },
    announcement: s.announcement ? structuredClone(s.announcement) : null,
    hunter: s.hunter ? { id: s.hunter.id, shot: s.hunter.shot, done: s.hunter.done } : null,
    winner: s.winner,
    timeline: s.phase === 'gameover' ? s.timeline.slice() : null,
    me: {
      role: me?.role ?? null,
      team: me?.role ? teamOf(me.role) : null,
      alive: me?.alive ?? false,
      allies,
      canWrite: writableChannels(s, me),
      canRead,
      seerResults: me?.role === 'seer' ? (s.seerResults[me.id] ?? []).slice() : [],
      night,
    },
  };
}
