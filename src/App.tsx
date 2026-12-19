import { MotionConfig } from 'motion/react';
import { useEffect, useState } from 'react';
import { Ambient } from './components/Ambient';
import { HowToPlay } from './components/HowToPlay';
import { Sigil } from './components/icons/Icons';
import { Toasts } from './components/ui/primitives';
import { Game } from './screens/Game';
import { Home } from './screens/Home';
import { Lobby } from './screens/Lobby';
import { useGame } from './store/game';
import { dirOf, useLang } from './i18n';
import { useUI } from './store/ui';

const DAY_PHASES = new Set(['dawn', 'day', 'vote', 'runoff', 'verdict', 'hunter']);

export default function App() {
  const view = useGame((s) => s.view);
  const resume = useGame((s) => s.resume);
  const parchment = useUI((s) => s.parchment);
  const lang = useLang((s) => s.lang);
  const [booting, setBooting] = useState(true);

  // Reconnect to an interrupted game (refresh, dropped signal) before showing Home.
  useEffect(() => {
    resume().finally(() => setBooting(false));
  }, [resume]);

  // Language drives the whole page's direction: Arabic flips every layout to right-to-left.
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = dirOf(lang);
  }, [lang]);

  const mode = view && DAY_PHASES.has(view.phase) ? (parchment ? 'parchment' : 'day') : 'night';
  useEffect(() => {
    document.documentElement.dataset.theme = mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', mode === 'parchment' ? '#f4f1ea' : mode === 'day' ? '#1c222d' : '#0b0e14');
  }, [mode]);

  return (
    <MotionConfig reducedMotion="user">
      <Ambient mode={mode} />
      {booting ? (
        <div className="h-full grid place-items-center text-accent animate-breathe"><Sigil size={72} /></div>
      ) : !view ? (
        <Home />
      ) : view.phase === 'lobby' ? (
        <Lobby view={view} />
      ) : (
        <Game view={view} />
      )}
      <HowToPlay />
      <Toasts />
    </MotionConfig>
  );
}
