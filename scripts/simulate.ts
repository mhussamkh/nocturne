// Headless soak test: plays many all-bot games through the real engine
// and checks that no view ever leaks secrets to an unentitled seat.
import { GameHost } from '../shared/host';
import type { Preset, PlayerView, GameState } from '../shared/types';
import { canSeeRole, isGhost } from '../shared/rules';

let seed = 12345;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);

function checkLeaks(s: GameState, v: PlayerView) {
  const me = s.players.find((p) => p.id === v.you)!;
  for (const pp of v.players) {
    const real = s.players.find((p) => p.id === pp.id)!;
    if (pp.role && !canSeeRole(s, me, real)) throw new Error(`role leak: ${me.name} sees ${real.name}`);
    if (pp.role && pp.role !== real.role) throw new Error('role mismatch');
  }
  const ghostOrOver = isGhost(s, me) || s.phase === 'gameover';
  if (!ghostOrOver && me.role !== 'werewolf' && v.chat.some((m) => m.channel === 'wolves')) throw new Error('wolf chat leak');
  if (!ghostOrOver && v.chat.some((m) => m.channel === 'ghost')) throw new Error('ghost chat leak');
  if (v.timeline && s.phase !== 'gameover') throw new Error('timeline leak');
  if (v.me.night?.wolfVotes && me.role !== 'werewolf') throw new Error('wolf vote leak');
  if (v.me.night?.wolfTarget && me.role !== 'werewolf' && me.role !== 'witch') throw new Error('wolf target leak');
  if (v.me.seerResults.length && me.role !== 'seer') throw new Error('seer leak');
  if (s.settings.anonymousVoting && s.phase !== 'gameover' && (v.votes || v.voteCounts)) throw new Error('anon vote leak');
  if (s.hunter && !s.hunter.done && me.id === s.hunter.id && v.players.some((p) => p.id !== me.id && p.alive && p.role)) throw new Error('hunter sees roles');
  if (JSON.stringify(v).includes('botPlans')) throw new Error('internal leak');
}

const presets: Preset[] = ['classic', 'strategic', 'chaotic'];
const results = { village: 0, wolves: 0, stuck: 0 };
const phasesSeen = new Set<string>();
let rounds = 0;
const GAMES = Number(process.argv[2] ?? 400);
for (let g = 0; g < GAMES; g++) {
  let now = 1_000_000;
  const host = GameHost.create('TEST', { id: 'h', name: 'Host', emblem: 'moon' }, { clock: () => now, rng });
  const s = host.state;
  s.players[0].isBot = true; // let the bot brain drive the host seat too
  const n = 5 + (g % 10);
  host.dispatch('h', { type: 'fillBots', total: n });
  host.dispatch('h', {
    type: 'updateSettings',
    settings: {
      preset: presets[g % 3],
      anonymousVoting: g % 4 === 0,
      revealOnDeath: g % 5 !== 0,
      tieRule: g % 2 ? 'runoff' : 'none',
      timers: { night: 30, day: 60, vote: 30 },
    },
  });
  const r = host.dispatch('h', { type: 'start' });
  if (!r.ok) throw new Error(`start failed: ${r.error} (n=${n})`);
  let steps = 0;
  while (s.phase !== 'gameover' && steps < 40000) {
    now += 250;
    host.step();
    phasesSeen.add(s.phase);
    if (steps % 7 === 0) for (const p of s.players) checkLeaks(s, host.viewFor(p.id));
    steps++;
  }
  for (const p of s.players) checkLeaks(s, host.viewFor(p.id));
  if (s.phase !== 'gameover') { results.stuck++; console.log('STUCK in', s.phase, s.round); continue; }
  results[s.winner!]++;
  rounds += s.round;
  // play again works
  s.players[0].isBot = true;
  const again = host.dispatch('h', { type: 'playAgain' });
  if (!again.ok || (s.phase as string) !== 'lobby' || s.players.some((p) => p.role)) throw new Error('playAgain failed');
}
console.log(`games=${GAMES}`, results, `avg nights=${(rounds / GAMES).toFixed(2)}`);
console.log('phases seen:', [...phasesSeen].sort().join(', '));
