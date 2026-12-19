import { AnimatePresence, motion } from 'motion/react';
import { Check, Crosshair, FlaskConical, Ghost, Hourglass, Moon, Scale, Skull, Sparkles, Sun } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import type { PlayerView } from '../../../shared/types';
import { useT, type Key } from '../../i18n';
import { useAction } from '../../lib/actions';
import { useGame } from '../../store/game';
import { RoleIcon } from '../icons/Icons';
import { Button } from '../ui/primitives';

const DREAMS = 6; // dream.0 … dream.5 in the dictionaries

function Shell({ icon, title, children, tone = 'gold' }: { icon: ReactNode; title: string; children?: ReactNode; tone?: 'gold' | 'blood' | 'ghost' }) {
  const c = tone === 'blood' ? 'text-danger border-danger/40' : tone === 'ghost' ? 'text-[#9fb0c8] border-[#9fb0c8]/30' : 'text-accent border-accent/40';
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <span className={`grid place-items-center size-11 shrink-0 rounded-full border ${c}`}>{icon}</span>
        <div className="flex-1 min-w-0">
          <h3 className="font-serif text-[15px] leading-tight tracking-wide">{title}</h3>
          <div className="mt-1 text-[13.5px] text-dim leading-relaxed">{children}</div>
        </div>
      </div>
    </motion.div>
  );
}

function Sleep() {
  const [i, setI] = useState(() => Math.floor(Math.random() * DREAMS));
  const { t } = useT();
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % DREAMS), 7000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="glass rounded-2xl p-6 text-center overflow-hidden relative">
      <div className="relative mx-auto size-20 mb-3 animate-breathe text-accent">
        <Moon size={52} strokeWidth={1.2} className="absolute inset-0 m-auto" />
        {[0, 1, 2].map((k) => (
          <motion.span key={k} className="absolute font-serif text-accent/70" style={{ insetInlineStart: 54 + k * 8, top: 14 - k * 9, fontSize: 11 + k * 3 }}
            animate={{ opacity: [0, 1, 0], y: [4, -6, -12] }} transition={{ duration: 3, repeat: Infinity, delay: k * 0.8 }}>z</motion.span>
        ))}
      </div>
      <h3 className="font-serif tracking-wide">{t('sleep.title')}</h3>
      <AnimatePresence mode="wait">
        <motion.p key={i} className="font-display italic text-[17px] text-dim mt-1.5 min-h-[2.6em]"
          initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.8 }}>
          {t(`dream.${i}` as Key)}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

export function ActionPanel({ view }: { view: PlayerView }) {
  const send = useGame((s) => s.send);
  const { pending, setPending, poisonMode, setPoisonMode } = useAction();
  const [witchSave, setWitchSave] = useState(false);
  const { t, tr } = useT();
  const me = view.me;
  const name = (id: string | null | undefined) => view.players.find((p) => p.id === id)?.name ?? '—';
  const aliveCount = view.players.filter((p) => p.alive).length;
  useEffect(() => setWitchSave(false), [view.round, view.phase]);

  if (view.phase === 'reveal') return <Shell icon={<Sparkles size={18} />} title={t('act.reveal.title')}>{t('act.reveal.body')}</Shell>;
  if (view.phase === 'dawn') return <Shell icon={<Sun size={18} />} title={t('act.dawn.title')}>{t('act.dawn.body')}</Shell>;
  if (view.phase === 'verdict') return <Shell icon={<Scale size={18} />} title={t('act.verdict.title')}>{t('act.verdict.body')}</Shell>;

  if (view.phase === 'hunter') {
    const h = view.hunter;
    if (h?.id === view.you && !h.done) {
      return (
        <Shell icon={<Crosshair size={18} />} title={t('act.hunter.title')} tone="blood">
          {t('act.hunter.body')}
          <div className="flex flex-wrap gap-2 mt-3">
            <Button variant="danger" disabled={!pending} onClick={() => send({ type: 'hunterShot', target: pending })}>
              <Crosshair size={15} /> {pending ? t('verb.shoot', { name: name(pending) }) : t('act.chooseTarget')}
            </Button>
            <Button variant="subtle" onClick={() => send({ type: 'hunterShot', target: null })}>{t('act.hunter.lower')}</Button>
          </div>
        </Shell>
      );
    }
    return <Shell icon={<Crosshair size={18} />} title={t('act.hunterOther.title')} tone="blood">{t('act.hunterOther.body', { name: name(h?.id) })}</Shell>;
  }

  if (!me.alive && view.phase !== 'gameover') {
    return <Shell icon={<Ghost size={18} />} title={t('act.ghost.title')} tone="ghost">{t('act.ghost.body')}</Shell>;
  }

  if (view.phase === 'night') {
    const n = me.night;
    if (!n || !me.role) return <Sleep />;
    switch (me.role) {
      case 'werewolf': {
        const entries = Object.entries(n.wolfVotes ?? {});
        return (
          <Shell icon={<RoleIcon role="werewolf" size={24} />} title={t('act.wolf.title')} tone="blood">
            {t('act.wolf.body')}
            {entries.length > 0 && (
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {entries.map(([w, target]) => (
                  <li key={w} className="text-[12px] px-2.5 h-7 rounded-full border border-danger/40 grid place-items-center">
                    <span>{tr('act.wolf.pick', { wolf: w === view.you ? t('card.youShort') : name(w), target: name(target) })}</span>
                  </li>
                ))}
              </ul>
            )}
            {!me.allies.length && <p className="mt-2 text-xs text-faint">{t('act.wolf.alone')}</p>}
          </Shell>
        );
      }
      case 'seer': {
        const res = me.seerResults.find((r) => r.round === view.round);
        if (n.done && res) {
          return (
            <Shell icon={<RoleIcon role="seer" size={24} />} title={t('act.seerDone.title')}>
              {tr(res.evil ? 'act.seerDone.evil' : 'act.seerDone.good', { name: name(res.target) })}
            </Shell>
          );
        }
        return (
          <Shell icon={<RoleIcon role="seer" size={24} />} title={t('act.seer.title')}>
            {t('act.seer.body')}
            <div className="mt-3"><Button variant="primary" disabled={!pending} onClick={() => pending && send({ type: 'seer', target: pending }).then(() => setPending(null))}>
              <Check size={15} /> {pending ? t('verb.seer', { name: name(pending) }) : t('act.chooseSomeone')}
            </Button></div>
          </Shell>
        );
      }
      case 'doctor':
        if (n.done) return <Shell icon={<RoleIcon role="doctor" size={24} />} title={t('act.doctorDone.title')}>{tr('act.doctorDone.body', { name: name(n.doctorTarget) })}</Shell>;
        return (
          <Shell icon={<RoleIcon role="doctor" size={24} />} title={t('act.doctor.title')}>
            {t('act.doctor.body')}{n.doctorBlocked && <> {tr('act.doctor.blocked', { name: name(n.doctorBlocked) })}</>}
            <div className="mt-3"><Button variant="primary" disabled={!pending} onClick={() => pending && send({ type: 'doctor', target: pending }).then(() => setPending(null))}>
              <Check size={15} /> {pending ? t('verb.doctor', { name: name(pending) }) : t('act.chooseSomeone')}
            </Button></div>
          </Shell>
        );
      case 'witch': {
        const pot = n.witchPotions ?? { save: false, poison: false };
        if (n.done) {
          const c = n.witchChoice;
          const key: Key = c?.save && c.poison ? 'act.witchDone.both' : c?.save ? 'act.witchDone.save' : c?.poison ? 'act.witchDone.poison' : 'act.witchDone.none';
          return <Shell icon={<RoleIcon role="witch" size={24} />} title={t('act.witchDone.title')}>{tr(key, c?.poison ? { name: name(c.poison) } : {})}</Shell>;
        }
        return (
          <Shell icon={<RoleIcon role="witch" size={24} />} title={t('act.witch.title')}>
            {n.wolfTarget ? tr('act.witch.marked', { name: name(n.wolfTarget) }, 'text-danger') : t('act.witch.unmarked')}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Button variant={witchSave ? 'primary' : 'ghost'} disabled={!pot.save || !n.wolfTarget} aria-pressed={witchSave} onClick={() => setWitchSave(!witchSave)}>
                <FlaskConical size={15} /> {pot.save ? (witchSave ? t('act.witch.elixirReady') : t('act.witch.useElixir')) : t('act.witch.elixirSpent')}
              </Button>
              <Button variant={poisonMode ? 'danger' : 'ghost'} disabled={!pot.poison} aria-pressed={poisonMode} onClick={() => setPoisonMode(!poisonMode)}>
                <Skull size={15} /> {!pot.poison ? t('act.witch.poisonSpent') : poisonMode ? (pending ? t('verb.poison', { name: name(pending) }) : t('act.witch.tapVictim')) : t('act.witch.usePoison')}
              </Button>
            </div>
            <div className="mt-2 flex gap-2">
              <Button variant="primary" className="flex-1" disabled={poisonMode && !pending}
                onClick={() => send({ type: 'witch', save: witchSave, poison: poisonMode ? pending : null }).then(() => setPoisonMode(false))}>
                <Check size={15} /> {witchSave || (poisonMode && pending) ? t('act.witch.seal') : t('act.witch.nothing')}
              </Button>
            </div>
          </Shell>
        );
      }
      default:
        return <Sleep />;
    }
  }

  if (view.phase === 'day') {
    const ready = view.dayReady.includes(view.you);
    return (
      <Shell icon={<Sun size={18} />} title={t('act.day.title')}>
        {t('act.day.body')}
        <div className="mt-3 flex items-center gap-3">
          <Button variant={ready ? 'primary' : 'ghost'} aria-pressed={ready} onClick={() => send({ type: 'dayReady', ready: !ready })}>
            <Hourglass size={15} /> {ready ? t('act.day.ready') : t('act.day.call')}
          </Button>
          <span className="text-xs text-faint tabular">{t('act.day.count', { n: view.dayReady.length, total: aliveCount })}</span>
        </div>
      </Shell>
    );
  }

  if (view.phase === 'vote' || view.phase === 'runoff') {
    const skip = view.yourVote === 'skip';
    return (
      <Shell icon={<Scale size={18} />} title={view.phase === 'runoff' ? t('act.runoff.title', { names: (view.runoff ?? []).map(name) }) : t('act.vote.title')} tone="blood">
        {view.yourVote && !skip ? tr('act.vote.yours', { name: name(view.yourVote) }) : t('act.vote.body')}
        <div className="mt-3 flex items-center gap-3">
          <Button variant={skip ? 'primary' : 'ghost'} aria-pressed={skip} onClick={() => send({ type: 'vote', target: 'skip' })}>
            {skip ? t('act.vote.skipping') : t('act.vote.skip')}
          </Button>
          <span className="text-xs text-faint tabular">
            {t('act.vote.count', { n: view.votedCount, total: aliveCount })}{view.settings.anonymousVoting && ` · ${t('act.vote.anon')}`}
          </span>
        </div>
      </Shell>
    );
  }

  if (me.role) return <Shell icon={<RoleIcon role={me.role} size={24} />} title={t(`role.${me.role}.name`)}>{t(`role.${me.role}.tagline`)}</Shell>;
  return null;
}
