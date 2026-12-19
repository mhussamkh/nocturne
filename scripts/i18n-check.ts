// Translation check: dictionary parity, plus every message the engine really emits
// (collected from hundreds of simulated games) renders fully in English and Arabic.
import { readFileSync } from 'node:fs';
import { GameHost } from '../shared/host';
import type { Command, GameState, Msg, Preset } from '../shared/types';
import { ar } from '../src/i18n/ar';
import { en } from '../src/i18n/en';
import { translateMsg, type Entry } from '../src/i18n';

let failures = 0;
const fail = (m: string) => (failures++, console.log('  ✗', m));
const holes = (e: Entry) => {
  const text = typeof e === 'string' ? e : Object.values(e).join(' ');
  return new Set([...text.matchAll(/\{(\w+)(?:\|\w+)?\}/g)].map((m) => m[1]));
};

console.log('1. Dictionary parity');
const enKeys = Object.keys(en) as (keyof typeof en)[];
for (const k of Object.keys(ar)) if (!(k in en)) fail(`ar has extra key ${k}`);
for (const k of enKeys) {
  const a = holes(en[k] as Entry), b = holes(ar[k] as Entry);
  const diff = [...a].filter((x) => !b.has(x)).concat([...b].filter((x) => !a.has(x)));
  if (diff.length) fail(`${k}: placeholders differ (${diff.join(', ')})`);
}
console.log(`   ${enKeys.length} keys in each language`);

console.log('2. Every key the engine and server can send exists');
const src = ['shared/engine.ts', 'shared/bots.ts', 'shared/roles.ts', 'server/index.ts', 'src/net/socket.ts', 'src/store/game.ts']
  .map((f) => readFileSync(f, 'utf8')).join('\n');
const literal = new Set([...src.matchAll(/'((?:err|comp)\.[a-zA-Z]+)'/g)].map((m) => m[1]));
for (const k of literal) if (!(k in en)) fail(`missing key ${k}`);
console.log(`   ${literal.size} error/composition keys checked`);

console.log('3. Simulated games: render every emitted message');
let seed = 7;
const rng = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const seen = new Map<string, Msg>();
const collect = (s: GameState) => {
  for (const m of s.chat) if (m.key) seen.set(m.key + JSON.stringify(Object.keys(m.params ?? {})), { key: m.key, params: m.params });
  for (const l of s.log) seen.set(l.key + JSON.stringify(Object.keys(l.params ?? {})), { key: l.key, params: l.params });
  for (const t of s.timeline) seen.set(t.key + JSON.stringify(Object.keys(t.params ?? {})), { key: t.key, params: t.params });
  if (s.announcement) {
    seen.set(s.announcement.title, { key: s.announcement.title });
    for (const l of s.announcement.lines) seen.set(l.key + JSON.stringify(Object.keys(l.params ?? {})), l);
  }
};
const presets: Preset[] = ['classic', 'strategic', 'chaotic'];
for (let g = 0; g < 240; g++) {
  let now = 1_000_000;
  const lang = g % 2 ? 'ar' : 'en';
  const host = GameHost.create('TEST', { id: 'h', name: lang === 'ar' ? 'حسام' : 'Host', emblem: 'moon' }, { clock: () => now, rng });
  const s = host.state;
  s.players[0].isBot = true;
  host.dispatch('h', { type: 'fillBots', total: 5 + (g % 10), lang });
  host.dispatch('h', { type: 'updateSettings', settings: { preset: presets[g % 3], revealOnDeath: g % 3 !== 0, tieRule: g % 2 ? 'runoff' : 'none', timers: { night: 30, day: 60, vote: 30 } } });
  host.dispatch('h', { type: 'start' });
  for (let i = 0; i < 40000 && s.phase !== 'gameover'; i++) {
    now += 250;
    host.step();
    if (i % 3 === 0) collect(s);
  }
  collect(s);
  // A human chats an Arabic accusation: bots must notice the name and reply.
  if (g === 1) {
    const r = host.dispatch('h', { type: 'chat', channel: 'village', text: 'x' } as Command);
    if (r.ok) collect(s);
  }
  host.dispatch('h', { type: 'playAgain' });
  collect(s);
}
// Errors from bad commands
const errHost = GameHost.create('ERR', { id: 'h', name: 'H', emblem: 'moon' });
for (const cmd of [{ type: 'start' }, { type: 'vote', target: 'skip' }, { type: 'seer', target: 'x' }, { type: 'chat', channel: 'wolves', text: 'hi' }, { type: 'nope' }] as Command[]) {
  const r = errHost.dispatch('h', cmd);
  if (!r.ok) seen.set(r.error, { key: r.error, params: r.params });
}
console.log(`   ${seen.size} distinct message shapes collected`);
for (const m of seen.values()) {
  if (!(m.key in en)) { fail(`emitted key not in dictionary: ${m.key}`); continue; }
  const need = holes(en[m.key as keyof typeof en] as Entry);
  for (const h of need) if (m.params?.[h] == null) fail(`${m.key}: engine did not send {${h}}`);
  for (const lang of ['en', 'ar'] as const) {
    const out = translateMsg(lang, m);
    if (/\{\w+/.test(out) || out === m.key || /undefined|NaN/.test(out)) fail(`${lang} ${m.key} renders badly: ${out}`);
  }
}
const sample = [...seen.values()].filter((m) => /^(dawn|verdict|bot\.seerClaim|log\.night|chat\.tie)/.test(m.key)).slice(0, 8);
for (const m of sample) console.log(`   ar · ${translateMsg('ar', m)}`);

console.log('4. Arabic name detection in chat');
{
  let now = 1;
  const h = GameHost.create('AR', { id: 'h', name: 'حسام', emblem: 'moon' }, { clock: () => now, rng });
  h.dispatch('h', { type: 'fillBots', total: 6, lang: 'ar' });
  h.dispatch('h', { type: 'start' });
  const s = h.state;
  while (s.phase !== 'day' && now < 4e6) { now += 250; if (s.phase === 'reveal') h.dispatch('h', { type: 'ready' }); h.step(); }
  const bot = s.players.find((p) => p.isBot && p.alive)!;
  const before = s.mentions.length;
  h.dispatch('h', { type: 'chat', channel: 'village', text: `أشك في ${bot.name}، أظنه ذئب` });
  const m = s.mentions.slice(before).find((x) => x.target === bot.id);
  if (!m) fail('Arabic name in chat was not detected');
  else if (!m.hostile) fail('Arabic accusation was not read as hostile');
  else console.log(`   detected hostile mention of ${bot.name}`);
}

console.log(failures ? `\n${failures} problem(s)` : '\nAll translation checks passed.');
process.exit(failures ? 1 : 0);
