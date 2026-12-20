import { AnimatePresence, motion } from 'motion/react';
import { Ghost, MessageCircle, Send } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChatChannel, PlayerView } from '../../../shared/types';
import { useT, type Key } from '../../i18n';
import { useGame } from '../../store/game';
import { RoleIcon } from '../icons/Icons';
import { Avatar } from '../ui/primitives';

const TONE: Record<ChatChannel, string> = {
  village: 'text-accent',
  wolves: 'text-danger',
  ghost: 'text-[#9fb0c8]',
};

function closedReason(view: PlayerView, ch: ChatChannel): Key | null {
  if (ch === 'village' && !view.me.alive && view.phase !== 'lobby' && view.phase !== 'gameover') return 'chat.closedDead';
  if (ch === 'village' && view.phase === 'night') return 'chat.closedNight';
  if (ch === 'village' && view.phase === 'reveal') return 'chat.closedReveal';
  if (ch === 'wolves' && !view.me.alive) return 'chat.closedPack';
  if (ch === 'ghost' && view.me.alive && view.phase !== 'gameover') return null;
  return 'chat.closed';
}

export function ChatPanel({ view, compact = false }: { view: PlayerView; compact?: boolean }) {
  const send = useGame((s) => s.send);
  const { t, tm } = useT();
  const channels = view.me.canRead;
  const [active, setActive] = useState<ChatChannel>(() => (view.me.canWrite.includes('wolves') && view.phase === 'night' ? 'wolves' : 'village'));
  const [text, setText] = useState('');
  const [seen, setSeen] = useState<Record<string, number>>({});
  const list = useRef<HTMLDivElement>(null);

  // Auto-switch: wolves to the pack at night, ghosts to the veil.
  useEffect(() => {
    if (!view.me.alive && channels.includes('ghost') && view.phase !== 'gameover') setActive('ghost');
    else if (view.phase === 'night' && view.me.canWrite.includes('wolves')) setActive('wolves');
    else if (view.phase === 'day' || view.phase === 'lobby') setActive('village');
  }, [view.phase, view.me.alive]); // eslint-disable-line react-hooks/exhaustive-deps

  const ch = channels.includes(active) ? active : 'village';
  const msgs = useMemo(() => view.chat.filter((m) => m.channel === ch), [view.chat, ch]);
  const byId = useMemo(() => new Map(view.players.map((p) => [p.id, p])), [view.players]);
  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const m of view.chat) c[m.channel] = (c[m.channel] ?? 0) + 1;
    return c;
  }, [view.chat]);

  useEffect(() => {
    setSeen((s) => ({ ...s, [ch]: counts[ch] ?? 0 }));
    const el = list.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [msgs.length, ch]); // eslint-disable-line react-hooks/exhaustive-deps

  const canWrite = view.me.canWrite.includes(ch);
  const submit = async () => {
    const t = text.trim();
    if (!t) return;
    setText('');
    const r = await send({ type: 'chat', channel: ch, text: t });
    if (!r.ok) setText(t);
  };

  return (
    <div className={`h-full flex flex-col ${compact ? '' : 'panel'} overflow-hidden`}>
      <div className={`flex items-center gap-1 ${compact ? 'pb-2' : 'p-2 border-b border-line'}`} role="tablist" aria-label={t('chat.channels')}>
        {compact && <MessageCircle size={15} className="text-accent me-1" />}
        {channels.map((c) => {
          const unread = Math.max(0, (counts[c] ?? 0) - (seen[c] ?? 0));
          return (
            <button key={c} role="tab" aria-selected={c === ch} onClick={() => setActive(c)}
              className={`relative h-9 px-3 rounded-lg text-[13px] transition ${c === ch ? `bg-white/[.06] ${TONE[c]}` : 'text-dim hover:text-ink'}`}>
              {c === 'ghost' && <Ghost size={13} className="inline -mt-0.5 me-1" />}
              {t(`chan.${c}`)}
              {unread > 0 && c !== ch && (
                <span className="absolute -top-0.5 -end-0.5 min-w-4 h-4 px-1 rounded-full bg-accent text-accent-ink text-[10px] font-semibold grid place-items-center" dir="ltr">{unread > 9 ? '9+' : unread}</span>
              )}
            </button>
          );
        })}
      </div>

      <div ref={list} className={`flex-1 min-h-0 overflow-y-auto scroll-thin ${compact ? 'pe-1' : 'px-3 py-3'} space-y-2.5`} aria-live="polite">
        {!msgs.length && <p className="text-center text-xs text-faint py-6">{t('chat.silence')}</p>}
        <AnimatePresence initial={false}>
          {msgs.map((m) => {
            if (!m.from) {
              return (
                <motion.p key={m.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                  className="text-center font-display italic text-[15px] text-dim px-4 leading-snug">{tm(m)}</motion.p>
              );
            }
            const p = byId.get(m.from);
            const mine = m.from === view.you;
            return (
              <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2.5 items-start">
                {p ? <Avatar emblem={p.emblem} photo={p.photo} size={28} dim={!p.alive} /> : <span className="size-7" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[12px]">
                    <span className={mine ? 'text-accent' : 'text-ink/90 font-medium'}>{p?.name ?? t('chat.unknown')}</span>
                    {p?.role && ch !== 'village' && <RoleIcon role={p.role} size={13} className="text-faint" />}
                    {p?.isBot && <span className="text-[10px] text-faint">{t('lobby.bot')}</span>}
                  </div>
                  {/* Typed text picks its own direction; translated bot lines follow the interface language. */}
                  <p className="text-[14px] leading-snug break-words text-ink/90" dir={m.key ? undefined : 'auto'}>{tm(m)}</p>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <form className={`flex gap-2 ${compact ? 'pt-2' : 'p-2 border-t border-line'}`} onSubmit={(e) => (e.preventDefault(), void submit())}>
        {canWrite ? (
          <>
            <input
              id={`chat-${compact ? 'lobby' : 'game'}`} value={text} maxLength={280} autoComplete="off"
              aria-label={t('chat.messageTo', { chan: t(`chan.${ch}`) })} placeholder={t(`chat.placeholder.${ch}`)} dir="auto"
              onChange={(e) => setText(e.target.value)}
              className="flex-1 w-0 h-11 px-3.5 rounded-xl bg-black/20 border border-line2 focus:border-accent/60 outline-none placeholder:text-faint text-[15px]"
            />
            <button type="submit" aria-label={t('chat.send')} disabled={!text.trim()}
              className="grid place-items-center size-11 rounded-xl bg-accent text-accent-ink disabled:opacity-30">
              <Send size={16} className="rtl:-scale-x-100" />
            </button>
          </>
        ) : (
          <p className="flex-1 text-center text-xs text-faint py-3">{(() => { const k = closedReason(view, ch); return k ? t(k) : ''; })()}</p>
        )}
      </form>
    </div>
  );
}
