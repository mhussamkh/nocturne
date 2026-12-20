import { motion } from 'motion/react';
import { Bot, Check, Crown, Eye, PawPrint, Pointer, ShieldOff, Skull, WifiOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ROLES } from '../../../shared/roles';
import { useT } from '../../i18n';
import type { PlayerView, PublicPlayer } from '../../../shared/types';
import { VERB, blockReason, intentFor, useAction, type Intent } from '../../lib/actions';
import { sounds } from '../../lib/sound';
import { useGame } from '../../store/game';
import { useNotes } from '../../store/notes';
import { useUI } from '../../store/ui';
import { RoleIcon } from '../icons/Icons';
import { Avatar } from '../ui/primitives';

interface CardProps {
  p: PublicPlayer;
  view: PlayerView;
  intent: Intent;
  compact?: boolean;
}

function PlayerCard({ p, view, intent, compact }: CardProps) {
  const send = useGame((s) => s.send);
  const muted = useUI((s) => s.muted);
  const pending = useAction((s) => s.pending);
  const setPending = useAction((s) => s.setPending);
  const note = useNotes((s) => s.notes[p.id]);
  const { t } = useT();
  const me = view.me;
  const isYou = p.id === view.you;
  const block = intent ? blockReason(view, intent, p) : 'block.none';
  const tappable = !!intent && !block;

  // Derived markers
  const wolfVotes = me.night?.wolfVotes ? Object.entries(me.night.wolfVotes).filter(([, t]) => t === p.id) : [];
  const myWolfPick = me.night?.wolfVotes?.[view.you] === p.id;
  const witchVictim = me.role === 'witch' && view.phase === 'night' && me.night?.wolfTarget === p.id;
  const seen = me.seerResults.filter((r) => r.target === p.id).at(-1);
  const votes = view.voteCounts?.[p.id] ?? 0;
  const voters = view.votes ? Object.entries(view.votes).filter(([, t]) => t === p.id).map(([v]) => v) : [];
  const accusers = Object.entries(view.accusations).filter(([, t]) => t === p.id).map(([a]) => a);
  const myVote = view.yourVote === p.id;
  const myAccuse = view.accusations[view.you] === p.id;
  const isPending = pending === p.id;
  const ally = me.allies.includes(p.id);
  const ready = view.phase === 'day' && view.dayReady.includes(p.id);
  const onTrial = view.phase === 'runoff' && view.runoff?.includes(p.id);
  const nameOf = (id: string) => view.players.find((x) => x.id === id)?.name ?? '';

  const selected = isPending || myVote || myWolfPick || myAccuse;
  const danger = intent === 'wolf' || intent === 'poison' || intent === 'shoot' || intent === 'vote' || intent === 'accuse';

  const onTap = () => {
    if (!tappable) return;
    if (!muted) sounds.tap();
    navigator.vibrate?.(8);
    switch (intent) {
      case 'wolf':
        return void send({ type: 'wolfVote', target: p.id });
      case 'vote':
        return void send({ type: 'vote', target: p.id });
      case 'accuse':
        return void send({ type: 'accuse', target: myAccuse ? null : p.id });
      default:
        setPending(isPending ? null : p.id);
    }
  };

  const ring = selected
    ? danger ? 'border-danger shadow-[0_0_0_1px_var(--danger),0_0_28px_-6px_var(--danger)]' : 'border-accent shadow-[0_0_0_1px_var(--accent),0_0_28px_-6px_var(--accent)]'
    : witchVictim ? 'border-danger/70' : onTrial ? 'border-accent/60' : isYou ? 'border-accent/35' : 'border-line';

  const label = [
    isYou ? t('card.you', { name: p.name }) : p.name,
    p.alive ? t('card.alive') : t('card.fallen'),
    p.role ? t(`role.${p.role}.name`) : '',
    view.voteCounts ? t('card.votes', { count: votes }) : '',
  ].filter(Boolean).join(t('card.sep')) + (tappable && intent ? `. ${t(VERB[intent], { name: p.name })}` : '');

  return (
    <motion.button
      layout
      type="button"
      onClick={onTap}
      disabled={!tappable}
      aria-label={label}
      aria-pressed={selected}
      title={intent && block && p.alive && !isYou ? t(block) : undefined}
      whileTap={tappable ? { scale: 0.96 } : undefined}
      className={`group relative flex flex-col items-center text-center rounded-2xl border transition-[border-color,box-shadow,opacity,filter] duration-300
        ${compact ? 'w-[104px] px-2 pt-3 pb-2.5' : 'w-full px-2 pt-3.5 pb-3'}
        ${p.alive ? '' : 'opacity-40 grayscale saturate-0'} ${tappable ? 'hover:border-accent/60 cursor-pointer' : 'cursor-default'} ${ring}
        disabled:cursor-default`}
      style={{ background: 'linear-gradient(180deg, color-mix(in oklab, var(--card-2) 92%, transparent), color-mix(in oklab, var(--card) 92%, transparent))' }}
    >
      {/* corner badges */}
      <span className="absolute top-1.5 start-1.5 flex gap-0.5 text-faint">
        {p.isHost && <Crown size={11} className="text-accent/80" aria-hidden />}
        {p.isBot && <Bot size={11} aria-hidden />}
        {!p.connected && !p.isBot && <WifiOff size={11} aria-hidden />}
      </span>
      <span className="absolute top-1.5 end-1.5 flex gap-1 items-center">
        {note?.tag && (
          <span className={`size-2 rounded-full ${note.tag === 'suspect' ? 'bg-danger' : 'bg-good'}`} title={note.tag === 'suspect' ? t('notes.youSuspect') : t('notes.youTrust')} />
        )}
        {ready && <Check size={12} className="text-good" aria-hidden />}
      </span>

      <span className="relative">
        <Avatar emblem={p.emblem} photo={p.photo} size={compact ? 40 : 46} dim={!p.alive}
          ring={ally ? 'var(--danger)' : isYou ? 'color-mix(in oklab, var(--accent) 60%, transparent)' : undefined} />
        {!p.alive && <Skull size={14} className="absolute -bottom-1 -end-1 text-danger bg-[var(--card)] rounded-full p-0.5 box-content" aria-hidden />}
        {view.voteCounts && votes > 0 && (
          <motion.span key={votes} initial={{ scale: 0.4 }} animate={{ scale: 1 }}
            className="absolute -top-1.5 -end-2.5 min-w-5 h-5 px-1 rounded-full bg-danger text-white text-[11px] font-semibold grid place-items-center tabular">
            {votes}
          </motion.span>
        )}
      </span>

      <span className={`mt-2 w-full truncate text-[13px] ${isYou ? 'text-accent' : ''}`}>{p.name}</span>

      <span className="mt-0.5 h-4 flex items-center justify-center gap-1 text-[11px] text-faint w-full truncate">
        {p.role ? (
          <span className={`flex items-center gap-1 ${ROLES[p.role].team === 'wolves' ? 'text-danger' : 'text-dim'}`}>
            <RoleIcon role={p.role} size={13} /> {t(`role.${p.role}.name`)}
          </span>
        ) : !p.alive ? t('card.fallen') : isYou ? t('card.youShort') : ''}
      </span>

      {/* contextual markers */}
      <span className="mt-1.5 min-h-[18px] flex flex-wrap items-center justify-center gap-1">
        {seen && (
          <span className={`inline-flex items-center gap-1 h-[18px] px-1.5 rounded-full text-[10px] border ${seen.evil ? 'border-danger/60 text-danger' : 'border-good/60 text-good'}`}>
            <Eye size={10} /> {seen.evil ? t('seer.evil') : t('seer.good')}
          </span>
        )}
        {wolfVotes.length > 0 && (
          <span className="inline-flex items-center gap-0.5 h-[18px] px-1.5 rounded-full text-[10px] border border-danger/60 text-danger" title={wolfVotes.map(([w]) => nameOf(w)).join(t('card.sep'))}>
            {wolfVotes.map(([w]) => <PawPrint key={w} size={10} />)}
          </span>
        )}
        {witchVictim && <span className="h-[18px] px-1.5 rounded-full text-[10px] border border-danger/60 text-danger">{t('card.marked')}</span>}
        {me.night?.doctorBlocked === p.id && intent === 'doctor' && (
          <span className="inline-flex items-center gap-1 h-[18px] px-1.5 rounded-full text-[10px] border border-line2 text-faint"><ShieldOff size={10} /> {t('card.lastNight')}</span>
        )}
        {accusers.length > 0 && view.phase === 'day' && (
          <span className="inline-flex items-center gap-0.5 h-[18px] px-1.5 rounded-full text-[10px] border border-accent/50 text-accent" title={t('card.accusedBy', { names: accusers.map(nameOf) })}>
            <Pointer size={10} /> {accusers.length}
          </span>
        )}
        {voters.length > 0 && !compact && (
          <span className="text-[10px] text-faint truncate max-w-full" title={voters.map(nameOf).join(t('card.sep'))}>
            {voters.map((v) => nameOf(v).split(' ')[0]).join(t('card.sep'))}
          </span>
        )}
      </span>
    </motion.button>
  );
}

function useWide() {
  const q = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const m = matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Center stage: a ring around the candle on desktop, a tidy grid on phones. */
export function PlayerTable({ view, center }: { view: PlayerView; center?: React.ReactNode }) {
  const poisonMode = useAction((s) => s.poisonMode);
  const intent = intentFor(view, poisonMode);
  const wide = useWide();
  const n = view.players.length;
  const sleeping = view.phase === 'night' && (!view.me.alive || !view.me.night || ['villager', 'hunter'].includes(view.me.role ?? ''));

  if (wide && n <= 12) {
    const rx = 42;
    const ry = n > 9 ? 41 : 38;
    return (
      <div className={`relative w-full mx-auto mt-4 mb-2 transition-opacity duration-700 ${sleeping ? 'opacity-55' : ''}`} style={{ aspectRatio: '1.35 / 1', maxHeight: 'calc(100dvh - 290px)', minHeight: 420 }}>
        <div className="absolute inset-[16%_18%] rounded-[50%] border border-line" style={{ background: 'radial-gradient(closest-side, color-mix(in oklab, var(--accent) 7%, transparent), transparent)' }} />
        <div className="absolute inset-[24%_26%] grid place-items-center">{center}</div>
        {view.players.map((p, i) => {
          const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
          return (
            <div key={p.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${50 + rx * Math.cos(a)}%`, top: `${50 + ry * Math.sin(a)}%` }}>
              <PlayerCard p={p} view={view} intent={intent} compact />
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div className={`grid grid-cols-3 sm:grid-cols-4 xl:grid-cols-5 gap-2.5 transition-opacity duration-700 ${sleeping ? 'opacity-55' : ''}`}>
      {view.players.map((p) => (
        <PlayerCard key={p.id} p={p} view={view} intent={intent} />
      ))}
    </div>
  );
}
