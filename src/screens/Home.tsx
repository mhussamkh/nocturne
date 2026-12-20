import { motion } from 'motion/react';
import { BookOpen, Bot, Globe, LogIn, LogOut, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { EMBLEMS } from '../../shared/types';
import { EmblemIcon, Sigil } from '../components/icons/Icons';
import { LangSwitch } from '../components/LangSwitch';
import { Avatar, Button, Toggle } from '../components/ui/primitives';
import { useT, type Key } from '../i18n';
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
  const { t, lang } = useT();
  const name = profile.name.trim();
  /** The default name: the Google first name (or full name) when signed in. */
  const googleName = (me?.given || me?.name || '').trim().slice(0, 18);

  // Until the player types a name of their own, they sit at the table under their Google name.
  useEffect(() => {
    const cur = useUI.getState().profile;
    if (googleName && !cur.nameCustom && cur.name !== googleName) setProfile({ ...cur, name: googleName });
  }, [googleName, setProfile]);
  const p = { name: name || googleName || t('home.defaultName'), emblem: profile.emblem, usePhoto: profile.usePhoto };
  const photo = me?.picture && profile.usePhoto ? me.picture : null;

  useEffect(() => {
    if (error) {
      const timer = setTimeout(clearError, 6000);
      return () => clearTimeout(timer);
    }
  }, [error, clearError]);

  const go = (fn: () => void) => {
    unlockAudio();
    if (!name) setProfile({ ...profile, name: p.name, nameCustom: !googleName });
    fn();
  };

  return (
    <div className="h-full overflow-y-auto scroll-thin safe-top safe-bottom">
      <div className="absolute top-[calc(env(safe-area-inset-top)+12px)] end-3 flex items-center gap-1">
        <LangSwitch />
        {me && (
          <span className="flex items-center gap-2 h-9 ps-1.5 pe-1 rounded-full border border-line text-[13px] text-dim me-1" title={me.email}>
            {me.picture ? (
              <img src={me.picture} alt="" referrerPolicy="no-referrer" className="size-6 rounded-full" />
            ) : (
              <span className="grid place-items-center size-6 rounded-full bg-accent/15 text-accent text-xs">{me.name.slice(0, 1)}</span>
            )}
            <span className="hidden sm:inline max-w-40 truncate" dir="ltr">{me.email}</span>
            <a href="/auth/logout" className="flex items-center gap-1 h-7 px-2 rounded-full hover:bg-white/5 hover:text-ink" aria-label={t('auth.signOut')}>
              <LogOut size={14} className="rtl:-scale-x-100" /> <span className="sr-only sm:not-sr-only">{t('auth.signOut')}</span>
            </a>
          </span>
        )}
        <Button variant="subtle" size="sm" aria-label={muted ? t('ui.soundOn') : t('ui.soundOff')} onClick={() => (unlockAudio(), setMuted(!muted))}>
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </Button>
        <Button variant="subtle" size="sm" onClick={() => setHowTo(true)} aria-label={t('ui.howToPlay')}>
          <BookOpen size={16} /> <span className="hidden sm:inline">{t('ui.howToPlay')}</span>
        </Button>
      </div>

      <main className="min-h-full grid lg:grid-cols-[1.1fr_1fr] items-center gap-10 max-w-6xl mx-auto px-5 py-16 lg:py-10">
        {/* Title */}
        <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1 }} className="text-center lg:text-start">
          <div className="inline-block text-accent mb-6 animate-breathe">
            <Sigil size={96} />
          </div>
          <h1 className="brand font-serif text-[44px] sm:text-[64px] leading-none tracking-[0.12em] gold-text" dir="ltr">NOCTURNE</h1>
          <p className="font-display italic text-[22px] sm:text-[26px] text-dim mt-4 leading-snug max-w-md mx-auto lg:mx-0">
            {t('home.tagline')}
          </p>
          <ul className="hidden lg:flex mt-10 gap-6 text-[13px] text-faint">
            <li>{t('home.factPlayers')}</li>
            <li aria-hidden>·</li>
            <li>{t('home.factRoles')}</li>
            <li aria-hidden>·</li>
            <li>{t('home.factBots')}</li>
          </ul>
        </motion.section>

        {/* Entry card */}
        <motion.section initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, delay: 0.15 }}
          className="glass rounded-[28px] p-6 sm:p-8 shadow-[var(--shadow)] w-full max-w-md mx-auto">
          <label className="block">
            <span className="eyebrow">{t('home.yourName')}</span>
            <input
              id="player-name" value={profile.name} maxLength={18} autoComplete="nickname" placeholder={googleName || t('home.defaultName')}
              onChange={(e) => setProfile({ ...profile, name: e.target.value, nameCustom: true })}
              className="mt-2 w-full h-12 px-4 rounded-xl bg-black/20 border border-line2 focus:border-accent/70 outline-none font-display text-xl placeholder:text-faint"
            />
          </label>
          {googleName && profile.nameCustom && name !== googleName && (
            <button type="button" onClick={() => setProfile({ ...profile, name: googleName, nameCustom: false })}
              className="mt-1.5 text-[12.5px] text-accent hover:underline">
              {t('home.useGoogleName', { name: googleName })}
            </button>
          )}

          {me?.picture && (
            <div className="mt-5 flex items-center gap-3 p-3 rounded-xl border border-line bg-black/10">
              <Avatar emblem={profile.emblem} photo={photo} size={44} />
              <div className="flex-1 min-w-0">
                <Toggle label={t('home.photo')} hint={t('home.photoHint')} checked={profile.usePhoto}
                  onChange={(usePhoto) => setProfile({ ...profile, usePhoto })} />
              </div>
            </div>
          )}

          <fieldset className="mt-5">
            <legend className="eyebrow mb-2">{t('home.yourEmblem')}</legend>
            {photo && <p className="text-[12px] text-faint -mt-1 mb-2">{t('home.emblemFallback')}</p>}
            <div className="grid grid-cols-6 gap-2">
              {EMBLEMS.map((e) => (
                <button
                  key={e} aria-label={t('home.emblem', { name: t(`emblem.${e}` as Key) })} aria-pressed={profile.emblem === e}
                  onClick={() => setProfile({ ...profile, emblem: e })}
                  className={`aspect-square grid place-items-center rounded-xl border transition ${profile.emblem === e ? 'border-accent text-accent bg-accent/10 shadow-[inset_0_0_16px_-6px_var(--accent)]' : 'border-line text-dim hover:text-ink hover:border-line2'}`}
                >
                  <EmblemIcon emblem={e} size={22} />
                </button>
              ))}
            </div>
          </fieldset>

          <div className="mt-7 grid gap-3">
            <Button variant="primary" size="lg" onClick={() => go(() => playSolo(p, lang))}>
              <Bot size={18} /> {t('home.playSolo')}
            </Button>
            <div className="flex items-center gap-3 text-faint text-xs my-1">
              <span className="h-px flex-1 bg-line" /> {t('home.orOnline')} <span className="h-px flex-1 bg-line" />
            </div>
            <Button size="lg" disabled={!ONLINE_ENABLED || busy} onClick={() => go(() => void hostOnline(p, lang))}>
              <Globe size={17} /> {t('home.host')}
            </Button>
            <form className="flex gap-2" onSubmit={(e) => (e.preventDefault(), code.length === 4 && go(() => void joinOnline(code, p)))}>
              <input
                id="room-code" value={code} placeholder={t('home.codePlaceholder')} maxLength={4} aria-label={t('home.roomCode')} disabled={!ONLINE_ENABLED} dir="ltr"
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
                className="w-0 flex-1 h-13 px-4 rounded-2xl bg-black/20 border border-line2 focus:border-accent/70 outline-none font-mono tracking-[0.5em] text-center text-lg placeholder:text-faint placeholder:tracking-normal placeholder:font-sans disabled:opacity-40"
              />
              <Button size="lg" type="submit" disabled={!ONLINE_ENABLED || code.length !== 4 || busy}>
                <LogIn size={17} className="rtl:-scale-x-100" /> {t('home.join')}
              </Button>
            </form>
            {!ONLINE_ENABLED && (
              <p className="text-xs text-faint leading-relaxed">
                {t('home.offline')}
              </p>
            )}
            {error && <p role="alert" className="text-sm text-danger">{t(error.key as Key, error.params)}</p>}
          </div>
        </motion.section>
      </main>
    </div>
  );
}
