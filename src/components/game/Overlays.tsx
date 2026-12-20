import { AnimatePresence, motion } from 'motion/react';
import { Check, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { useState } from 'react';
import { ROLES } from '../../../shared/roles';
import { useT } from '../../i18n';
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
  const { t } = useT();
  if (!role) return null;
  const allies = view.me.allies.map((id) => view.players.find((p) => p.id === id)?.name ?? '');
  return (
    <motion.div className={`${overlay} bg-[var(--bg)]/92 backdrop-blur-md`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="flex flex-col items-center text-center max-w-sm w-full">
        <div className="flex items-center gap-3 mb-4">
          <span className="eyebrow">{t('reveal.secret')}</span>
          <TimerRing endsAt={view.phaseEndsAt} startedAt={view.phaseStartedAt} size={36} />
        </div>
        <motion.div initial={{ y: 30, rotate: -4, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} transition={{ type: 'spring', damping: 18, delay: 0.2 }}>
          <RoleCard role={role} allies={allies} size="lg" />
        </motion.div>
        <div className="mt-3 w-full">
          {me?.ready ? (
            <p className="text-sm text-dim flex items-center justify-center gap-2 h-13"><Check size={16} className="text-good" /> {t('reveal.waiting', { n: readyCount, total: view.players.length })}</p>
          ) : (
            <Button variant="primary" size="lg" className="w-full" onClick={() => send({ type: 'ready' })}>{t('reveal.ready')}</Button>
          )}
        </div>
      </div>
    </motion.div>
  );
}

/** Dawn report, verdict, and the Hunter's shot. Tap anywhere to dismiss. */
export function Announcement({ view }: { view: PlayerView }) {
  const a = view.announcement;
  const key = a ? `${view.phase}:${view.round}:${a.kind}:${JSON.stringify(a.lines)}` : '';
  const { t, tm } = useT();
  const [dismissed, setDismissed] = useState('');
  const show = !!a && ['dawn', 'verdict', 'hunter'].includes(view.phase) && dismissed !== key;
  return (
    <AnimatePresence>
      {show && a && (
        <motion.div key={key} className={`${overlay} bg-black/55 backdrop-blur-[3px] cursor-pointer`} onClick={() => setDismissed(key)}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.6 }} role="dialog" aria-label={a.title}>
          <motion.div className="glass rounded-[28px] shadow-[var(--shadow)] px-7 py-8 max-w-md w-full text-center"
            initial={{ y: 24, scale: 0.96, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ type: 'spring', damping: 22, delay: 0.15 }}>
            <p className="eyebrow">{a.kind === 'dawn' ? t('ann.morning', { n: view.round }) : a.kind === 'verdict' ? t('ann.trial') : t('ann.hunterShot')}</p>
            <h2 className="font-serif text-[28px] tracking-wide mt-2 gold-text">{tm({ key: a.title })}</h2>
            {a.deaths.length > 0 && (
              <div className="flex justify-center gap-4 my-6">
                {a.deaths.map((d, i) => {
                  const p = view.players.find((x) => x.id === d.id);
                  if (!p) return null;
                  return (
                    <motion.div key={d.id} className="flex flex-col items-center" initial={{ opacity: 0, y: 10, filter: 'grayscale(0)' }}
                      animate={{ opacity: 1, y: 0, filter: 'grayscale(1)' }} transition={{ delay: 0.6 + i * 0.4, duration: 1.2 }}>
                      <span className="relative">
                        <Avatar emblem={p.emblem} photo={p.photo} size={64} ring="var(--danger)" />
                        <motion.span className="absolute inset-0 rounded-full" initial={{ boxShadow: '0 0 0 0 var(--danger)' }}
                          animate={{ boxShadow: '0 0 0 18px transparent' }} transition={{ delay: 0.8 + i * 0.4, duration: 1.4 }} />
                      </span>
                      <span className="mt-2 text-sm">{p.name}</span>
                      {p.role && (
                        <span className={`text-xs flex items-center gap-1 ${ROLES[p.role].team === 'wolves' ? 'text-danger' : 'text-dim'}`}>
                          <RoleIcon role={p.role} size={14} /> {t(`role.${p.role}.name`)}
                        </span>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            )}
            <div className="space-y-2 mt-4">
              {a.lines.map((l, i) => <p key={i} className="font-display text-[19px] leading-snug text-ink/90">{typeof l === 'string' ? l : tm(l)}</p>)}
            </div>
            <p className="text-[11px] text-faint mt-6">{t('ann.continue')}</p>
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
  const { t, tm } = useT();
  const rounds = new Map<number, TimelineEntry[]>();
  for (const e of view.timeline ?? []) {
    if (!rounds.has(e.round)) rounds.set(e.round, []);
    rounds.get(e.round)!.push(e);
  }
  return (
    <motion.div className="fixed inset-0 z-40 overflow-y-auto scroll-thin bg-[var(--bg)]/95 backdrop-blur-md safe-top safe-bottom"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1 }}>
      <div className="max-w-4xl mx-auto px-5 py-10 sm:py-14">
        <motion.header className="text-center" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.3, duration: 0.9 }}>
          <span className={`inline-grid place-items-center size-20 rounded-full border ${village ? 'border-accent/60 text-accent' : 'border-danger/60 text-danger'}`}>
            <RoleIcon role={village ? 'villager' : 'werewolf'} size={50} />
          </span>
          <p className="eyebrow mt-5">{won ? t('over.victory') : t('over.defeat')}{myTeam && ` · ${t(myTeam === 'village' ? 'over.playedVillage' : 'over.playedWolves')}`}</p>
          <h1 className={`font-serif text-[34px] sm:text-[48px] tracking-[0.08em] leading-tight mt-2 ${village ? 'gold-text' : 'text-danger'}`}>
            {village ? t('over.villageTitle') : t('over.wolvesTitle')}
          </h1>
          <p className="font-display italic text-xl text-dim mt-2">
            {village ? t('over.villageSub') : t('over.wolvesSub')}
          </p>
        </motion.header>

        <section className="mt-10">
          <h2 className="eyebrow mb-3">{t('over.cards')}</h2>
          <ul className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {view.players.map((p, i) => {
              const wolf = p.role && ROLES[p.role].team === 'wolves';
              return (
                <motion.li key={p.id} initial={{ opacity: 0, rotateY: 90 }} animate={{ opacity: 1, rotateY: 0 }} transition={{ delay: 0.6 + i * 0.06 }}
                  className={`panel p-3 flex items-center gap-3 ${wolf ? '!border-danger/40' : ''} ${p.alive ? '' : 'opacity-70'}`}>
                  <span className={wolf ? 'text-danger' : 'text-accent'}>{p.role && <RoleIcon role={p.role} size={34} />}</span>
                  <span className="min-w-0">
                    <span className={`block truncate text-sm ${p.id === view.you ? 'text-accent' : ''}`}>{p.name}</span>
                    <span className="block text-[11px] text-faint">{p.role && t(`role.${p.role}.name`)} · {p.alive ? t('over.survived') : t('over.fell')}</span>
                  </span>
                </motion.li>
              );
            })}
          </ul>
        </section>

        <section className="mt-10">
          <h2 className="eyebrow mb-3">{t('over.timeline')}</h2>
          <ol className="relative border-s border-line ms-2 space-y-6">
            {[...rounds.entries()].map(([r, entries]) => (
              <li key={r} className="ps-6 relative">
                <span className="absolute -start-[7px] top-1 size-3 rounded-full bg-accent/80 shadow-[0_0_12px_var(--accent)]" />
                <h3 className="font-serif text-[15px] tracking-wide">{t('over.round', { n: r })}</h3>
                <ul className="mt-2 space-y-1.5">
                  {entries.map((e) => (
                    <li key={e.id} className={`text-[13.5px] leading-relaxed ${TL_TONE[e.kind]}`}>
                      <span className="text-faint text-[11px] uppercase tracking-wider me-2">{t(e.phase === 'night' ? 'over.night' : 'over.day')}</span>
                      {e.key ? tm(e) : e.text}
                      {e.tally && (e.tally.length
                        ? ` ${e.tally.map((x) => t('tl.tallyItem', { target: x.target ?? t('tl.skip'), voters: x.voters })).join(' · ')}`
                        : ` ${t('tl.noVotes')}`)}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </section>

        <div className="sticky bottom-0 mt-10 -mx-5 px-5 pt-8 pb-5 flex justify-center gap-3 bg-gradient-to-t from-[var(--bg)] via-[var(--bg)]/90 to-transparent">
          {isHost ? (
            <Button variant="primary" size="lg" onClick={() => send({ type: 'playAgain' })}><RotateCcw size={17} /> {t('over.again')}</Button>
          ) : (
            <span className="glass rounded-2xl px-4 h-13 grid place-items-center text-sm text-dim">{t('over.waitHost')}</span>
          )}
          <Button size="lg" onClick={leave} className="glass"><LogOut size={16} className="rtl:-scale-x-100" /> {t('lobby.leave')}</Button>
        </div>
        <p className="text-center mt-6 text-faint"><Trophy size={14} className="inline -mt-1" /> {t('over.thanks')}</p>
      </div>
    </motion.div>
  );
}
