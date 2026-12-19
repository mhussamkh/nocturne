import { motion } from 'motion/react';
import { BookOpen, Bot, Globe, LogIn, LogOut, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EMBLEMS } from '../../shared/types';
import { EmblemIcon, Sigil } from '../components/icons/Icons';
import { Button } from '../components/ui/primitives';
import { useMe } from '../lib/auth';
import { unlockAudio } from '../lib/sound';
import { ONLINE_ENABLED } from '../net/transport';
import { useGame } from '../store/game';
import { useUI } from '../store/ui';

export function Home() {
  const profile = useUI((s) => s.profile);
  const setProfile = useUI((s) => s.setProfile);
  const setHowTo = useUI((s) => s.setHowTo);
  const muted = useUI((s) => s.muted);
  const setMuted = useUI((s) => s.setMuted);
  const { playSolo, hostOnline, joinOnline, busy, error, clearError } = useGame();
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get('room')?.toUpperCase().slice(0, 4) ?? '');
  const me = useMe();
  const name = profile.name.trim();

  // First visit after signing in: seat them under their Google first name.
  useEffect(() => {
    if (me?.given && !useUI.getState().profile.name.trim()) setProfile({ ...useUI.getState().profile, name: me.given.slice(0, 18) });
  }, [me, setProfile]);
  const p = { name: name || 'Wanderer', emblem: profile.emblem };

  useEffect(() => {
    if (error) {
      const t = setTimeout(clearError, 6000);
      return () => clearTimeout(t);
    }
  }, [error, clearError]);

  const go = (fn: () => void) => {
    unlockAudio();
    if (!name) setProfile({ ...profile, name: p.name });
    fn();
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin safe-top safe-bottom">
      <div className="absolute top-[calc(env(safe-area-inset-top)+12px)] right-3 flex items-center gap-1">
        {me && (
          <span className="flex items-center gap-2 h-9 pl-1.5 pr-1 rounded-full border border-line text-[13px] text-dim mr-1" title={me.email}>
            {me.picture ? (
              <img src={me.picture} alt="" referrerPolicy="no-referrer" className="size-6 rounded-full" />
            ) : (
              <span className="grid place-items-center size-6 rounded-full bg-accent/15 text-accent text-xs">{me.name.slice(0, 1)}</span>
            )}
            <span className="hidden sm:inline max-w-40 truncate">{me.email}</span>
            <a href="/auth/logout" className="flex items-center gap-1 h-7 px-2 rounded-full hover:bg-white/5 hover:text-ink" aria-label="Sign out">
              <LogOut size={14} /> <span className="sr-only sm:not-sr-only">Sign out</span>
            </a>
          </span>
        )}
        <Button variant="subtle" size="sm" aria-label={muted ? 'Turn sound on' : 'Mute sound'} onClick={() => (unlockAudio(), setMuted(!muted))}>
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </Button>
        <Button variant="subtle" size="sm" onClick={() => setHowTo(true)}>
          <BookOpen size={16} /> <span className="hidden sm:inline">How to play</span>
        </Button>
      </div>

      <main className="min-h-full grid lg:grid-cols-[1.1fr_1fr] items-center gap-10 max-w-6xl mx-auto px-5 py-16 lg:py-10">
        {/* Title */}
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1 }} className="text-center lg:text-left">
          <div className="inline-block text-accent mb-6 animate-breathe">
            <Sigil size={96} />
          </div>
          <h1 className="font-serif text-[44px] sm:text-[64px] leading-none tracking-[0.12em] gold-text">NOCTURNE</h1>
          <p className="font-display italic text-[22px] sm:text-[26px] text-dim mt-4 leading-snug max-w-md mx-auto lg:mx-0">
            A parlour game of secrets, suspicion and moonlight.
          </p>
          <ul className="hidden lg:flex mt-10 gap-6 text-[13px] text-faint">
            <li>5 to 16 players</li>
            <li aria-hidden>·</li>
            <li>Six roles</li>
            <li aria-hidden>·</li>
            <li>Smart bots for solo play</li>
          </ul>
        </motion.section>

        {/* Entry card */}
        <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.15 }}
          className="glass rounded-[28px] p-6 sm:p-8 shadow-[var(--shadow)] w-full max-w-md mx-auto">
          <label className="block">
            <span className="eyebrow">Your name</span>
            <input
              id="player-name" value={profile.name} maxLength={18} autoComplete="nickname" placeholder="Wanderer"
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              className="mt-2 w-full h-12 px-4 rounded-xl bg-black/20 border border-line2 focus:border-accent/70 outline-none font-display text-xl placeholder:text-faint"
            />
          </label>

          <fieldset className="mt-5">
            <legend className="eyebrow mb-2">Your emblem</legend>
            <div className="grid grid-cols-6 gap-2">
              {EMBLEMS.map((e) => (
                <button
                  key={e} aria-label={`Emblem: ${e}`} aria-pressed={profile.emblem === e}
                  onClick={() => setProfile({ ...profile, emblem: e })}
                  className={`aspect-square grid place-items-center rounded-xl border transition ${profile.emblem === e ? 'border-accent text-accent bg-accent/10 shadow-[inset_0_0_16px_-6px_var(--accent)]' : 'border-line text-dim hover:text-ink hover:border-line2'}`}
                >
                  <EmblemIcon emblem={e} size={22} />
                </button>
              ))}
            </div>
          </fieldset>

          <div className="mt-7 grid gap-3">
            <Button variant="primary" size="lg" onClick={() => go(() => playSolo(p))}>
              <Bot size={18} /> Play solo with bots
            </Button>
            <div className="flex items-center gap-3 text-faint text-xs my-1">
              <span className="h-px flex-1 bg-line" /> or play with friends online <span className="h-px flex-1 bg-line" />
            </div>
            <Button size="lg" disabled={!ONLINE_ENABLED || busy} onClick={() => go(() => void hostOnline(p))}>
              <Globe size={17} /> Host a table
            </Button>
            <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), code.length === 4 && go(() => void joinOnline(code, p)))}>
              <input
                id="room-code" value={code} placeholder="CODE" maxLength={4} aria-label="Room code" disabled={!ONLINE_ENABLED}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                className="w-0 flex-1 h-13 px-4 rounded-2xl bg-black/20 border border-line2 focus:border-accent/70 outline-none font-mono tracking-[0.5em] text-center text-lg placeholder:text-faint disabled:opacity-40"
              />
              <Button size="lg" type="submit" disabled={!ONLINE_ENABLED || code.length !== 4 || busy}>
                <LogIn size={17} /> Join
              </Button>
            </form>
            {!ONLINE_ENABLED && (
              <p className="text-xs text-faint leading-relaxed">
                Online tables need the Nocturne server. Run the project locally (see the README) to host rooms with 4-letter codes and invite links.
              </p>
            )}
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </div>
        </motion.section>
      </main>
    </div>
  );
}
