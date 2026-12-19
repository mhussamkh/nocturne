import { motion } from 'motion/react';
import { BookOpen, Bot, Check, Copy, Crown, LogOut, Play, UserPlus, Users, X } from 'lucide-react';
import { useState } from 'react';
import {
  MAX_PLAYERS, MIN_PLAYERS, PRESETS, ROLES, ROLE_ORDER, SPECIAL_ROLES, composition, validateComposition,
} from '../../shared/roles';
import type { Preset, PlayerView, RoleCounts, Settings } from '../../shared/types';
import { ChatPanel } from '../components/game/ChatPanel';
import { RoleIcon, Sigil } from '../components/icons/Icons';
import { Avatar, Button, Segmented, Slider, Stepper, Toggle } from '../components/ui/primitives';
import { useGame } from '../store/game';
import { useUI } from '../store/ui';

export function Lobby({ view }: { view: PlayerView }) {
  const send = useGame((s) => s.send);
  const leave = useGame((s) => s.leave);
  const kind = useGame((s) => s.transport?.kind);
  const setHowTo = useUI((s) => s.setHowTo);
  const toast = useUI((s) => s.toast);
  const isHost = view.hostId === view.you;
  const n = view.players.length;
  const s = view.settings;
  const comp = composition(s, Math.max(n, MIN_PLAYERS));
  const problem = validateComposition(s, n);
  const [copied, setCopied] = useState(false);

  const patch = (p: Partial<Settings>) => send({ type: 'updateSettings', settings: p });
  const invite = `${location.origin}${location.pathname}?room=${view.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(kind === 'online' ? invite : view.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(`Share this code: ${view.code}`, 'gold');
    }
  };

  return (
    <div className="h-full flex flex-col safe-top">
      <header className="shrink-0 flex items-center gap-3 px-4 sm:px-6 h-16 border-b border-line">
        <span className="text-accent"><Sigil size={30} /></span>
        <span className="font-serif tracking-[0.14em] text-sm hidden sm:block">NOCTURNE</span>
        <span className="h-6 w-px bg-line mx-1 hidden sm:block" />
        {kind === 'online' ? (
          <button onClick={copy} className="flex items-center gap-2 h-10 px-3 rounded-xl border border-line2 hover:border-accent/60" aria-label="Copy invite link">
            <span className="text-faint text-xs">Room</span>
            <span className="font-mono tracking-[0.3em] text-accent">{view.code}</span>
            {copied ? <Check size={14} className="text-good" /> : <Copy size={14} className="text-dim" />}
          </button>
        ) : (
          <span className="text-sm text-dim">Solo table · bots take the empty seats</span>
        )}
        <span className="flex-1" />
        <Button variant="subtle" size="sm" onClick={() => setHowTo(true)} aria-label="How to play"><BookOpen size={16} /></Button>
        <Button variant="subtle" size="sm" onClick={leave}><LogOut size={16} /> <span className="hidden sm:inline">Leave</span></Button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin">
        <div className="max-w-6xl mx-auto p-4 sm:p-6 grid lg:grid-cols-[1.15fr_1fr] gap-5 pb-36">
          {/* Players */}
          <section className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-serif text-lg flex items-center gap-2"><Users size={17} className="text-accent" /> The gathering</h2>
              <span className="font-mono tabular text-sm text-dim">{n}/{MAX_PLAYERS}</span>
            </div>
            <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {view.players.map((p) => (
                <motion.li layout key={p.id} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }}
                  className={`relative flex items-center gap-2.5 p-2.5 rounded-xl border ${p.id === view.you ? 'border-accent/50 bg-accent/5' : 'border-line bg-black/10'}`}>
                  <Avatar emblem={p.emblem} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{p.name}{p.id === view.you && <span className="text-faint"> (you)</span>}</span>
                    <span className="flex items-center gap-1 text-[11px] text-faint">
                      {p.isHost ? <><Crown size={11} className="text-accent" /> Host</> : p.isBot ? <><Bot size={11} /> Bot</> : p.connected ? 'Ready' : 'Away'}
                    </span>
                  </span>
                  {isHost && !p.isHost && (
                    <button aria-label={`Remove ${p.name}`} onClick={() => send({ type: 'kick', playerId: p.id })}
                      className="absolute top-1 right-1 grid place-items-center size-7 rounded-lg text-faint hover:text-danger hover:bg-white/5">
                      <X size={14} />
                    </button>
                  )}
                </motion.li>
              ))}
              {Array.from({ length: Math.max(0, MIN_PLAYERS - n) }, (_, i) => (
                <li key={`e${i}`} className="flex items-center justify-center h-[58px] rounded-xl border border-dashed border-line2 text-xs text-faint">Empty seat</li>
              ))}
            </ul>
            {isHost && (
              <div className="flex flex-wrap gap-2 mt-4">
                <Button size="sm" onClick={() => send({ type: 'addBot' })} disabled={n >= MAX_PLAYERS}><UserPlus size={15} /> Add a bot</Button>
                <Button size="sm" variant="subtle" onClick={() => send({ type: 'fillBots', total: 8 })} disabled={n >= 8}><Bot size={15} /> Fill to 8</Button>
              </div>
            )}
            <div className="mt-6 h-72 lg:h-80">
              <ChatPanel view={view} compact />
            </div>
          </section>

          {/* House rules */}
          <section className="panel p-5">
            <h2 className="font-serif text-lg mb-1">House rules</h2>
            <p className="text-xs text-faint mb-4">{isHost ? 'Set the table as you like it.' : 'Only the host can change these.'}</p>

            <span className="eyebrow">Roles</span>
            <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl border border-line bg-black/10" role="radiogroup" aria-label="Role preset">
              {(Object.keys(PRESETS) as Preset[]).map((key) => (
                <button key={key} role="radio" aria-checked={s.preset === key} disabled={!isHost}
                  onClick={() => patch({ preset: key })}
                  className={`h-9 rounded-lg text-[13px] transition ${s.preset === key ? 'bg-accent/15 text-accent border border-accent/40' : 'text-dim hover:text-ink border border-transparent'}`}>
                  {PRESETS[key].name}
                </button>
              ))}
            </div>
            <p className="text-xs text-dim mt-2 min-h-[2.5em]">{PRESETS[s.preset].blurb}</p>

            {s.preset === 'custom' ? (
              <ul className="mt-2 divide-y divide-line">
                {SPECIAL_ROLES.map((r) => (
                  <li key={r} className="flex items-center gap-3 py-2">
                    <span className={ROLES[r].team === 'wolves' ? 'text-danger' : 'text-accent'}><RoleIcon role={r} size={28} /></span>
                    <span className="flex-1 text-sm">{ROLES[r].name}</span>
                    <Stepper label={ROLES[r].name} value={s.custom[r]} min={r === 'werewolf' ? 1 : 0} max={r === 'werewolf' ? 5 : 1} disabled={!isHost}
                      onChange={(v) => patch({ custom: { ...s.custom, [r]: v } as RoleCounts })} />
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap gap-1.5 mt-3" aria-label="Role composition">
              {ROLE_ORDER.filter((r) => comp[r] > 0).map((r) => (
                <span key={r} className={`flex items-center gap-1.5 h-8 pl-1.5 pr-2.5 rounded-full border text-xs ${ROLES[r].team === 'wolves' ? 'border-danger/50 text-danger' : 'border-line2 text-dim'}`}>
                  <RoleIcon role={r} size={20} /> {ROLES[r].name} <span className="font-mono">×{comp[r]}</span>
                </span>
              ))}
            </div>

            <div className="mt-6">
              <span className="eyebrow">Timers</span>
              <Slider label="Night" value={s.timers.night} min={15} max={120} disabled={!isHost} onChange={(v) => patch({ timers: { ...s.timers, night: v } })} />
              <Slider label="Discussion" value={s.timers.day} min={30} max={300} step={15} disabled={!isHost} onChange={(v) => patch({ timers: { ...s.timers, day: v } })} />
              <Slider label="Voting" value={s.timers.vote} min={15} max={90} disabled={!isHost} onChange={(v) => patch({ timers: { ...s.timers, vote: v } })} />
            </div>

            <div className="mt-4 divide-y divide-line">
              <Toggle label="Anonymous voting" hint="Tallies stay hidden until the verdict." checked={s.anonymousVoting} disabled={!isHost} onChange={(v) => patch({ anonymousVoting: v })} />
              <Toggle label="Reveal roles on death" hint="The fallen show their card." checked={s.revealOnDeath} disabled={!isHost} onChange={(v) => patch({ revealOnDeath: v })} />
              <div className="py-3">
                <span className="block text-sm mb-2">On a tied vote</span>
                <Segmented label="Tie rule" value={s.tieRule} disabled={!isHost} onChange={(v) => patch({ tieRule: v })}
                  options={[{ value: 'runoff', label: '20-second runoff' }, { value: 'none', label: 'No elimination' }]} />
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Start bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 glass border-x-0 border-b-0 safe-bottom">
        <div className="max-w-6xl mx-auto flex items-center gap-4 px-4 sm:px-6 py-3">
          <p className={`flex-1 text-sm ${problem ? 'text-dim' : 'text-good'}`}>
            {problem ?? `${n} players seated. The table is ready.`}
          </p>
          {isHost ? (
            <Button variant="primary" size="lg" disabled={!!problem} onClick={() => send({ type: 'start' })}>
              <Play size={17} /> Begin the night
            </Button>
          ) : (
            <span className="text-sm text-faint">Waiting for the host…</span>
          )}
        </div>
      </div>
    </div>
  );
}
