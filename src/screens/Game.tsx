import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen, Check, Copy, Crosshair, Gavel, LogOut, Menu, MessageCircle, Moon, NotebookPen, ScrollText, Scale, Sparkles, Sun,
  Sunrise, Trophy, Users, Volume2, VolumeX, WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Phase, PlayerView } from '../../shared/types';
import { ActionPanel } from '../components/game/ActionPanel';
import { ChatPanel } from '../components/game/ChatPanel';
import { Announcement, GameOver, RoleReveal } from '../components/game/Overlays';
import { PlayerTable } from '../components/game/PlayerTable';
import { RoleCard } from '../components/game/RoleCard';
import { LogPanel, NotesAndLog, NotesPanel } from '../components/game/Sidebar';
import { Sigil } from '../components/icons/Icons';
import { Button, Modal, Segmented, TimerRing, Toggle } from '../components/ui/primitives';
import { LANGS, useT, type Key } from '../i18n';
import { useAction } from '../lib/actions';
import { useMe } from '../lib/auth';
import { sounds, unlockAudio } from '../lib/sound';
import { useGame } from '../store/game';
import { useNotes } from '../store/notes';
import { useUI, type Tab } from '../store/ui';

const PHASE_ICON: Record<Phase, typeof Moon> = {
  lobby: Users, reveal: Sparkles, night: Moon, dawn: Sunrise, day: Sun,
  vote: Scale, runoff: Scale, verdict: Gavel, hunter: Crosshair, gameover: Trophy,
};
/** "Night II" / "الليلة الثانية" etc. */
const phaseKey = (p: Phase): Key => `phase.${p}`;

/** Sounds, toasts and selection resets driven by state changes. */
function usePhaseEffects(view: PlayerView) {
  const muted = useUI((s) => s.muted);
  const toast = useUI((s) => s.toast);
  const sync = useAction((s) => s.sync);
  const { t } = useT();
  const prev = useRef<{ phase: Phase; alive: boolean; seen: number } | null>(null);
  useEffect(() => {
    sync(`${view.phase}:${view.round}`);
    const p = prev.current;
    prev.current = { phase: view.phase, alive: view.me.alive, seen: view.me.seerResults.length };
    if (!p) return;
    if (p.phase !== view.phase && !muted) {
      if (view.phase === 'night') sounds.nightfall();
      else if (view.phase === 'dawn') sounds.daybreak();
      else if ((view.phase === 'verdict' || view.phase === 'hunter') && view.announcement?.deaths.length) sounds.doom();
      else sounds.chime();
    }
    if (p.alive && !view.me.alive && view.phase !== 'gameover') toast(t('toast.fallen'), 'danger');
    if (view.me.seerResults.length > p.seen) {
      const r = view.me.seerResults.at(-1)!;
      const name = view.players.find((x) => x.id === r.target)?.name;
      toast(t(r.evil ? 'toast.visionEvil' : 'toast.visionGood', { name: name ?? '' }), r.evil ? 'danger' : 'good');
    }
  }, [view, muted, toast, sync]); // eslint-disable-line react-hooks/exhaustive-deps
}

function TopBar({ view }: { view: PlayerView }) {
  const Icon = PHASE_ICON[view.phase];
  const { t } = useT();
  const { muted, setMuted, setHowTo, setMenu } = useUI();
  const kind = useGame((s) => s.transport?.kind);
  const status = useGame((s) => s.status);
  return (
    <header className="shrink-0 z-20 glass border-x-0 border-t-0 safe-top">
      <div className="flex items-center gap-2 sm:gap-3 h-15 px-3 sm:px-5">
        <span className="text-accent hidden sm:block"><Sigil size={28} /></span>
        <motion.div key={view.phase} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-2 h-10 ps-2.5 pe-3.5 rounded-full border border-accent/35 bg-accent/[.07]">
          <Icon size={16} className="text-accent" />
          <span className="font-serif text-[13.5px] tracking-[0.08em] whitespace-nowrap">{t(phaseKey(view.phase), { n: view.round })}</span>
        </motion.div>
        {kind === 'online' && (
          <span className="hidden sm:flex items-center gap-1.5 text-xs text-faint">
            {t('lobby.room')} <span className="font-mono tracking-[0.25em] text-dim" dir="ltr">{view.code}</span>
          </span>
        )}
        {status === 'reconnecting' && <span className="flex items-center gap-1 text-xs text-danger"><WifiOff size={13} /> {t('ui.reconnecting')}</span>}
        <span className="flex-1" />
        {view.phaseEndsAt && <TimerRing endsAt={view.phaseEndsAt} startedAt={view.phaseStartedAt} />}
        <button aria-label={muted ? t('ui.soundOn') : t('ui.soundOff')} onClick={() => (unlockAudio(), setMuted(!muted))}
          className="grid place-items-center size-11 rounded-xl text-dim hover:text-ink hover:bg-white/5">
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <button aria-label={t('ui.howToPlay')} onClick={() => setHowTo(true)} className="grid place-items-center size-11 rounded-xl text-dim hover:text-ink hover:bg-white/5">
          <BookOpen size={18} />
        </button>
        <button aria-label={t('ui.menu')} onClick={() => setMenu(true)} className="grid place-items-center size-11 rounded-xl text-dim hover:text-ink hover:bg-white/5">
          <Menu size={18} />
        </button>
      </div>
    </header>
  );
}

function GameMenu({ view }: { view: PlayerView }) {
  const { menu, setMenu, parchment, setParchment } = useUI();
  const leave = useGame((s) => s.leave);
  const kind = useGame((s) => s.transport?.kind);
  const [copied, setCopied] = useState(false);
  const me = useMe();
  const { t, lang, setLang } = useT();
  const invite = `${location.origin}${location.pathname}?room=${view.code}`;
  return (
    <Modal open={menu} onClose={() => setMenu(false)} title={t('menu.title')}>
      {kind === 'online' && (
        <button onClick={() => navigator.clipboard.writeText(invite).then(() => setCopied(true), () => {})}
          className="w-full flex items-center justify-between h-12 px-4 rounded-xl border border-line2 mb-3">
          <span className="text-sm">{t('lobby.room')} <span className="font-mono tracking-[0.3em] text-accent ms-2" dir="ltr">{view.code}</span></span>
          {copied ? <Check size={16} className="text-good" /> : <Copy size={16} className="text-dim" />}
        </button>
      )}
      <div className="flex items-center justify-between gap-4 py-2.5">
        <span className="text-sm">{t('menu.language')}</span>
        <Segmented label={t('menu.language')} value={lang} onChange={setLang} options={LANGS.map((l) => ({ value: l.id, label: l.label }))} />
      </div>
      <Toggle label={t('menu.parchment')} hint={t('menu.parchmentHint')} checked={parchment} onChange={setParchment} />
      {me && (
        <p className="mt-3 text-sm text-dim flex items-center justify-between gap-3">
          <span className="truncate">{t('auth.signedInAs', { email: me.email })}</span>
          <a href="/auth/logout" className="text-accent hover:underline shrink-0">{t('auth.signOut')}</a>
        </p>
      )}
      <div className="mt-5 pt-4 border-t border-line flex justify-end">
        <Button variant="danger" onClick={() => (setMenu(false), leave())}><LogOut size={16} className="rtl:-scale-x-100" /> {t('menu.leave')}</Button>
      </div>
    </Modal>
  );
}

function MyRolePanel({ view }: { view: PlayerView }) {
  const { t } = useT();
  if (!view.me.role) return null;
  const allies = view.me.allies.map((id) => view.players.find((p) => p.id === id)?.name ?? '');
  return (
    <div className="panel p-4">
      <p className="eyebrow mb-3">{t('tab.role')}</p>
      <RoleCard role={view.me.role} allies={allies} />
    </div>
  );
}

const TABS: { id: Tab; icon: typeof Moon }[] = [
  { id: 'table', icon: Users },
  { id: 'chat', icon: MessageCircle },
  { id: 'log', icon: ScrollText },
  { id: 'role', icon: NotebookPen },
];

export function Game({ view }: { view: PlayerView }) {
  const tab = useUI((s) => s.tab);
  const setTab = useUI((s) => s.setTab);
  const bindNotes = useNotes((s) => s.bind);
  const [chatSeen, setChatSeen] = useState(0);
  const { t } = useT();
  usePhaseEffects(view);
  useEffect(() => bindNotes(view.code), [view.code, bindNotes]);
  useEffect(() => {
    if (tab === 'chat') setChatSeen(view.chat.length);
  }, [tab, view.chat.length]);
  const unread = Math.max(0, view.chat.filter((m) => m.from).length - view.chat.slice(0, chatSeen).filter((m) => m.from).length);

  const center = (
    <div className="text-center pointer-events-none">
      <div className="text-accent/80 mx-auto w-fit animate-breathe">
        {view.phase === 'night' ? <Moon size={46} strokeWidth={1} /> : view.phase === 'vote' || view.phase === 'runoff' ? <Scale size={46} strokeWidth={1} /> : <Sun size={46} strokeWidth={1} />}
      </div>
      <p className="font-serif tracking-[0.14em] text-sm mt-2">{t(phaseKey(view.phase), { n: view.round }).toUpperCase()}</p>
      <p className="text-xs text-faint mt-1">{t('game.breathe', { n: view.players.filter((p) => p.alive).length, total: view.players.length })}</p>
    </div>
  );

  return (
    <div className="h-full flex flex-col">
      <TopBar view={view} />

      {/* Desktop: three-panel command center */}
      <div className="hidden lg:grid flex-1 min-h-0 grid-cols-[minmax(250px,300px)_1fr_minmax(300px,360px)] gap-4 p-4">
        <aside className="flex flex-col gap-4 min-h-0 overflow-y-auto scroll-thin">
          <MyRolePanel view={view} />
          <NotesAndLog view={view} />
        </aside>
        <main className="min-h-0 overflow-y-auto scroll-thin flex flex-col gap-4">
          <PlayerTable view={view} center={center} />
          <div className="max-w-2xl w-full mx-auto"><ActionPanel view={view} /></div>
        </main>
        <aside className="min-h-0"><ChatPanel view={view} /></aside>
      </div>

      {/* Mobile & tablet: tabbed */}
      <div className="lg:hidden flex-1 min-h-0 flex flex-col">
        <div className="flex-1 min-h-0 overflow-y-auto scroll-thin p-3 sm:p-4">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={tab} className="h-full" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              {tab === 'table' && (
                <div className="flex flex-col gap-3 pb-2">
                  <ActionPanel view={view} />
                  <PlayerTable view={view} />
                </div>
              )}
              {tab === 'chat' && <ChatPanel view={view} />}
              {tab === 'log' && <div className="panel p-4"><LogPanel view={view} /></div>}
              {tab === 'role' && (
                <div className="flex flex-col gap-3">
                  <MyRolePanel view={view} />
                  {view.me.role && <p className="text-center text-xs text-faint -mt-1">{t(`role.${view.me.role}.ability`)}</p>}
                  <div className="panel p-3"><p className="eyebrow mb-2">Notes</p><NotesPanel view={view} /></div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
        <nav className="shrink-0 glass border-x-0 border-b-0 safe-bottom" aria-label={t('tab.sections')}>
          <ul className="grid grid-cols-4">
            {TABS.map(({ id, icon: Icon }) => (
              <li key={id}>
                <button onClick={() => setTab(id)} aria-current={tab === id ? 'page' : undefined}
                  className={`relative w-full h-15 flex flex-col items-center justify-center gap-1 text-[11px] transition ${tab === id ? 'text-accent' : 'text-faint hover:text-dim'}`}>
                  {tab === id && <motion.span layoutId="tab-glow" className="absolute top-0 h-0.5 w-10 rounded-full bg-accent shadow-[0_0_12px_var(--accent)]" />}
                  <Icon size={19} />
                  {t(`tab.${id}`)}
                  {id === 'chat' && unread > 0 && tab !== 'chat' && (
                    <span className="absolute top-2 start-1/2 ms-2 min-w-4 h-4 px-1 rounded-full bg-accent text-accent-ink text-[10px] font-semibold grid place-items-center" dir="ltr">{unread > 9 ? '9+' : unread}</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <AnimatePresence>{view.phase === 'reveal' && <RoleReveal key="reveal" view={view} />}</AnimatePresence>
      <Announcement view={view} />
      <AnimatePresence>{view.phase === 'gameover' && <GameOver key="over" view={view} />}</AnimatePresence>
      <GameMenu view={view} />
    </div>
  );
}
