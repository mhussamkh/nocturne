import { AnimatePresence, motion } from 'motion/react';
import { Check, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { useState } from 'react';
import { ROLES, roman } from '../../../shared/roles';
import type { PlayerView, TimelineEntry } from '../../../shared/types';
import { useGame } from '../../store/game';
import { RoleIcon } from '../icons/Icons';
import { Avatar, Button, TimerRing } from '../ui/primitives';
import { RoleCard } from './RoleCard';

const overlay = 'fixed inset-0 z-40 grid place-items-center p-4 safe-top safe-bottom';

/** Full-screen private role reveal at the start of the game. */
export function RoleReveal({ view }: { view: PlayerView }) {
  const send = useGame((s) => s.send);
  const role = view.me.role;
  const me = view.players.find((p) => p.id === view.you);
  const readyCount = view.players.filter((p) => p.ready).length;
  if (!role) return null;
  const allies = view.me.allies.map((id) => view.players.find((p) => p.id === id)?.name ?? '');
  return (
    <motion.div className={`${overlay} bg-[var(--bg)]/92 backdrop-blur-md`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="flex flex-col items-center text-center max-w-sm w-full">
        <div className="flex items-center gap-3 mb-4">
          <span className="eyebrow">Your secret</span>
          <TimerRing endsAt={view.phaseEndsAt} startedAt={view.phaseStartedAt} size={36} />
        </div>
        <motion.div initial={{ y: 30, rotate: -4, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} transition={{ type: 'spring', damping: 18, delay: 0.2 }}>
          <RoleCard role={role} allies={allies} size="lg" />
        </motion.div>
        <div className="mt-3 w-full">
          {me?.ready ? (
            <p className="text-sm text-dim flex items-center justify-center gap-2 h-13"><Check size={16} className="text-good" /> Waiting for the others… {readyCount}/{view.players.length}</p>
          ) : (
            <Button variant="primary" size="lg" className="w-full" onClick={() => send({ type: 'ready' })}>I know my role</Button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

/** Dawn report, verdict, and the Hunter's shot. Tap anywhere to dismiss. */
export function Announcement({ view }: { view: PlayerView }) {
  const a = view.announcement;
  const key = a ? `${view.phase}:${view.round}:${a.kind}:${a.lines.join()}` : '';
  const [dismissed, setDismissed] = useState('');
  const show = !!a && ['dawn', 'verdict', 'hunter'].includes(view.phase) && dismissed !== key;
  return (
    <AnimatePresence>
      {show && a && (
        <motion.div key={key} className={`${overlay} bg-black/55 backdrop-blur-[3px] cursor-pointer`} onClick={() => setDismissed(key)}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} role="dialog" aria-label={a.title}>
          <motion.div className="glass rounded-[28px] shadow-[var(--shadow)] px-7 py-8 max-w-md w-full text-center"
            initial={{ y: 24, scale: 0.96, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 22, delay: 0.15 }}>
            <p className="eyebrow">{a.kind === 'dawn' ? `Morning of day ${roman(view.round)}` : a.kind === 'verdict' ? 'The trial' : "The Hunter's shot"}</p>
            <h2 className="font-serif text-[28px] tracking-wide mt-2 gold-text">{a.title}</h2>
            {a.deaths.length > 0 && (
              <div className="flex justify-center gap-4 my-6">
                {a.deaths.map((d, i) => {
                  const p = view.players.find((x) => x.id === d.id);
                  if (!p) return null;
                  return (
                    <motion.div key={d.id} className="flex flex-col items-center" initial={{ opacity: 0, y: 10, filter: 'grayscale(0)' }}
                      animate={{ opacity: 1, y: 0, filter: 'grayscale(1)' }} transition={{ delay: 0.6 + i * 0.4, duration: 1.2 }}>
                      <span className="relative">
                        <Avatar emblem={p.emblem} size={64} ring="var(--danger)" />
                        <motion.span className="absolute inset-0 rounded-full" initial={{ boxShadow: '0 0 0 0 var(--danger)' }}
                          animate={{ boxShadow: '0 0 0 18px transparent' }} transition={{ delay: 0.8 + i * 0.4, duration: 1.4 }} />
                      </span>
                      <span className="mt-2 text-sm">{p.name}</span>
                      {p.role && (
                        <span className={`text-xs flex items-center gap-1 ${ROLES[p.role].team === 'wolves' ? 'text-danger' : 'text-dim'}`}>
                          <RoleIcon role={p.role} size={14} /> {ROLES[p.role].name}
                        </span>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            )}
            <div className="space-y-2 mt-4">
              {a.lines.map((l) => <p key={l} className="font-display text-[19px] leading-snug text-ink/90">{l}</p>)}
            </div>
            <p className="text-[11px] text-faint mt-6">Tap to continue</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const TL_TONE: Record<TimelineEntry['kind'], string> = {
  wolf: 'text-danger', seer: 'text-accent', doctor: 'text-good', witch: 'text-[#b493d6]', vote: 'text-dim',
  hunter: 'text-danger', death: 'text-ink', save: 'text-good',
};

/** Full match summary. */
export function GameOver({ view }: { view: PlayerView }) {
  const send = useGame((s) => s.send);
  const leave = useGame((s) => s.leave);
  const isHost = view.hostId === view.you;
  const village = view.winner === 'village';
  const myTeam = view.me.team;
  const won = myTeam === view.winner;
  const rounds = new Map<number, TimelineEntry[]>();
  for (const t of view.timeline ?? []) {
    if (!rounds.has(t.round)) rounds.set(t.round, []);
    rounds.get(t.round)!.push(t);
  }
  return (
    <motion.div className="fixed inset-0 z-40 overflow-y-auto scroll-thin bg-[var(--bg)]/95 backdrop-blur-md safe-top safe-bottom"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1 }}>
      <div className="max-w-4xl mx-auto px-5 py-10 sm:py-14">
        <motion.header className="text-center" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3, duration: 0.9 }}>
          <span className={`inline-grid place-items-center size-20 rounded-full border ${village ? 'border-accent/60 text-accent' : 'border-danger/60 text-danger'}`}>
            <RoleIcon role={village ? 'villager' : 'werewolf'} size={50} />
          </span>
          <p className="eyebrow mt-5">{won ? 'Victory' : 'Defeat'}{myTeam && ` · you played for the ${myTeam === 'village' ? 'Village' : 'Wolves'}`}</p>
          <h1 className={`font-serif text-[34px] sm:text-[48px] tracking-[0.08em] leading-tight mt-2 ${village ? 'gold-text' : 'text-danger'}`}>
            {village ? 'The Village Prevails' : 'The Wolves Feast'}
          </h1>
          <p className="font-display italic text-xl text-dim mt-2">
            {village ? 'Dawn rises over a village free of wolves.' : 'No one is left to bar the doors.'}
          </p>
        </motion.header>

        <section className="mt-10">
          <h2 className="eyebrow mb-3">Every card, revealed</h2>
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {view.players.map((p, i) => {
              const wolf = p.role && ROLES[p.role].team === 'wolves';
              return (
                <motion.li key={p.id} initial={{ opacity: 0, rotateY: 90 }} animate={{ opacity: 1, rotateY: 0 }} transition={{ delay: 0.6 + i * 0.06 }}
                  className={`panel p-3 flex items-center gap-3 ${wolf ? '!border-danger/40' : ''} ${p.alive ? '' : 'opacity-70'}`}>
                  <span className={wolf ? 'text-danger' : 'text-accent'}>{p.role && <RoleIcon role={p.role} size={34} />}</span>
                  <span className="min-w-0">
                    <span className={`block truncate text-sm ${p.id === view.you ? 'text-accent' : ''}`}>{p.name}</span>
                    <span className="block text-[11px] text-faint">{p.role && ROLES[p.role].name} · {p.alive ? 'survived' : 'fell'}</span>
                  </span>
                </motion.li>
              );
            })}
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="eyebrow mb-3">What really happened</h2>
          <ol className="relative border-l border-line ml-2 space-y-6">
            {[...rounds.entries()].map(([r, entries]) => (
              <li key={r} className="pl-6 relative">
                <span className="absolute -left-[7px] top-1 size-3 rounded-full bg-accent/80 shadow-[0_0_12px_var(--accent)]" />
                <h3 className="font-serif text-[15px] tracking-wide">Night & day {roman(r)}</h3>
                <ul className="mt-2 space-y-1.5">
                  {entries.map((t) => (
                    <li key={t.id} className={`text-[13.5px] leading-relaxed ${TL_TONE[t.kind]}`}>
                      <span className="text-faint text-[11px] uppercase tracking-wider mr-2">{t.phase}</span>{t.text}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <div className="sticky bottom-0 mt-10 -mx-5 px-5 pt-8 pb-5 flex justify-center gap-3 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/90 to-transparent">
          {isHost ? (
            <Button variant="primary" size="lg" onClick={() => send({ type: 'playAgain' })}><RotateCcw size={17} /> Play again</Button>
          ) : (
            <span className="glass rounded-2xl px-4 h-13 grid place-items-center text-sm text-dim">Waiting for the host to gather a new game…</span>
          )}
          <Button size="lg" onClick={leave} className="glass"><LogOut size={16} /> Leave</Button>
        </div>
        <p className="text-center mt-6 text-faint"><Trophy size={14} className="inline -mt-1" /> Thanks for playing Nocturne.</p>
      </div>
    </motion.div>
  );
}
