import { motion } from 'motion/react';
import { BookOpen, Bot, Check, Copy, Crown, LogOut, Play, UserPlus, Users, X } from 'lucide-react';
import { useState } from 'react';
import {
  MAX_PLAYERS, MIN_PLAYERS, PRESET_ORDER, ROLES, ROLE_ORDER, SPECIAL_ROLES, composition, validateComposition,
} from '../../shared/roles';
import type { PlayerView, RoleCounts, Settings } from '../../shared/types';
import { LangSwitch } from '../components/LangSwitch';
import { useT, type Key } from '../i18n';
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
  const { t, lang } = useT();

  const patch = (p: Partial<Settings>) => send({ type: 'updateSettings', settings: p });
  const invite = `${location.origin}${location.pathname}?room=${view.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(kind === 'online' ? invite : view.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast(t('lobby.shareCode', { code: view.code }), 'gold');
    }
  };

  return (
    <div className="h-full flex flex-col safe-top">
      <header className="shrink-0 flex items-center gap-3 px-4 sm:px-6 h-16 border-b border-line">
        <span className="text-accent"><Sigil size={30} /></span>
        <span className="brand font-serif tracking-[0.14em] text-sm hidden sm:block" dir="ltr">NOCTURNE</span>
        <span className="h-6 w-px bg-line mx-1 hidden sm:block" />
        {kind === 'online' ? (
          <button onClick={copy} className="flex items-center gap-2 h-10 px-3 rounded-xl border border-line2 hover:border-accent/60" aria-label={t('lobby.copyInvite')}>
            <span className="text-faint text-xs">{t('lobby.room')}</span>
            <span className="font-mono tracking-[0.3em] text-accent" dir="ltr">{view.code}</span>
            {copied ? <Check size={14} className="text-good" /> : <Copy size={14} className="text-dim" />}
          </button>
        ) : (
          <span className="text-sm text-dim">{t('lobby.solo')}</span>
        )}
        <span className="flex-1" />
        <LangSwitch compact />
        <Button variant="subtle" size="sm" onClick={() => setHowTo(true)} aria-label={t('ui.howToPlay')}><BookOpen size={16} /></Button>
        <Button variant="subtle" size="sm" onClick={leave}><LogOut size={16} className="rtl:-scale-x-100" /> <span className="hidden sm:inline">{t('lobby.leave')}</span></Button>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin">
        <div className="max-w-6xl mx-auto p-4 sm:p-6 grid lg:grid-cols-[1.15fr_1fr] gap-5 pb-36">
          {/* Players */}
          <section className="panel p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-serif text-lg flex items-center gap-2"><Users size={17} className="text-accent" /> {t('lobby.gathering')}</h2>
              <span className="font-mono tabular text-sm text-dim" dir="ltr">{n}/{MAX_PLAYERS}</span>
            </div>
            <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {view.players.map((p) => (
                <motion.li layout key={p.id} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }}
                  className={`relative flex items-center gap-2.5 p-2.5 rounded-xl border ${p.id === view.you ? 'border-accent/50 bg-accent/5' : 'border-line bg-black/10'}`}>
                  <Avatar emblem={p.emblem} photo={p.photo} size={36} />
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{p.name}{p.id === view.you && <span className="text-faint"> {t('lobby.you')}</span>}</span>
                    <span className="flex items-center gap-1 text-[11px] text-faint">
                      {p.isHost ? <><Crown size={11} className="text-accent" /> {t('lobby.host')}</> : p.isBot ? <><Bot size={11} /> {t('lobby.bot')}</> : p.connected ? t('lobby.ready') : t('lobby.away')}
                    </span>
                  </span>
                  {isHost && !p.isHost && (
                    <button aria-label={t('lobby.remove', { name: p.name })} onClick={() => send({ type: 'kick', playerId: p.id })}
                      className="absolute top-1 end-1 grid place-items-center size-7 rounded-lg text-faint hover:text-danger hover:bg-white/5">
                      <X size={14} />
                    </button>
                  )}
                </motion.li>
              ))}
              {Array.from({ length: Math.max(0, MIN_PLAYERS - n) }, (_, i) => (
                <li key={`e${i}`} className="flex items-center justify-center h-[58px] rounded-xl border border-dashed border-line2 text-xs text-faint">{t('lobby.emptySeat')}</li>
              ))}
            </ul>
            {isHost && (
              <div className="flex flex-wrap gap-2 mt-4">
                <Button size="sm" onClick={() => send({ type: 'addBot', lang })} disabled={n >= MAX_PLAYERS}><UserPlus size={15} /> {t('lobby.addBot')}</Button>
                <Button size="sm" variant="subtle" onClick={() => send({ type: 'fillBots', total: 8, lang })} disabled={n >= 8}><Bot size={15} /> {t('lobby.fill', { count: 8 })}</Button>
              </div>
            )}
            <div className="mt-6 h-72 lg:h-80">
              <ChatPanel view={view} compact />
            </div>
          </section>

          {/* House rules */}
          <section className="panel p-5">
            <h2 className="font-serif text-lg mb-1">{t('lobby.rules')}</h2>
            <p className="text-xs text-faint mb-4">{isHost ? t('lobby.rulesHost') : t('lobby.rulesGuest')}</p>

            <span className="eyebrow">{t('lobby.roles')}</span>
            <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl border border-line bg-black/10" role="radiogroup" aria-label={t('lobby.preset')}>
              {PRESET_ORDER.map((key) => (
                <button key={key} role="radio" aria-checked={s.preset === key} disabled={!isHost}
                  onClick={() => patch({ preset: key })}
                  className={`h-9 rounded-lg text-[13px] transition ${s.preset === key ? 'bg-accent/15 text-accent border border-accent/40' : 'text-dim hover:text-ink border border-transparent'}`}>
                  {t(`preset.${key}.name`)}
                </button>
              ))}
            </div>
            <p className="text-xs text-dim mt-2 min-h-[2.5em]">{t(`preset.${s.preset}.blurb`)}</p>

            {s.preset === 'custom' ? (
              <ul className="mt-2 divide-y divide-line">
                {SPECIAL_ROLES.map((r) => (
                  <li key={r} className="flex items-center gap-3 py-2">
                    <span className={ROLES[r].team === 'wolves' ? 'text-danger' : 'text-accent'}><RoleIcon role={r} size={28} /></span>
                    <span className="flex-1 text-sm">{t(`role.${r}.name`)}</span>
                    <Stepper label={t(`role.${r}.name`)} value={s.custom[r]} min={r === 'werewolf' ? 1 : 0} max={r === 'werewolf' ? 5 : 1} disabled={!isHost}
                      onChange={(v) => patch({ custom: { ...s.custom, [r]: v } as RoleCounts })} />
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="flex flex-wrap gap-1.5 mt-3" aria-label={t('lobby.composition')}>
              {ROLE_ORDER.filter((r) => comp[r] > 0).map((r) => (
                <span key={r} className={`flex items-center gap-1.5 h-8 ps-1.5 pe-2.5 rounded-full border text-xs ${ROLES[r].team === 'wolves' ? 'border-danger/50 text-danger' : 'border-line2 text-dim'}`}>
                  <RoleIcon role={r} size={20} /> {t(`role.${r}.name`)} <span className="font-mono" dir="ltr">×{comp[r]}</span>
                </span>
              ))}
            </div>

            <div className="mt-6">
              <span className="eyebrow">{t('lobby.timers')}</span>
              <Slider unit={t('unit.s')} label={t('lobby.tNight')} value={s.timers.night} min={15} max={120} disabled={!isHost} onChange={(v) => patch({ timers: { ...s.timers, night: v } })} />
              <Slider unit={t('unit.s')} label={t('lobby.tDay')} value={s.timers.day} min={30} max={300} step={15} disabled={!isHost} onChange={(v) => patch({ timers: { ...s.timers, day: v } })} />
              <Slider unit={t('unit.s')} label={t('lobby.tVote')} value={s.timers.vote} min={15} max={90} disabled={!isHost} onChange={(v) => patch({ timers: { ...s.timers, vote: v } })} />
            </div>

            <div className="mt-4 divide-y divide-line">
              <Toggle label={t('lobby.anon')} hint={t('lobby.anonHint')} checked={s.anonymousVoting} disabled={!isHost} onChange={(v) => patch({ anonymousVoting: v })} />
              <Toggle label={t('lobby.reveal')} hint={t('lobby.revealHint')} checked={s.revealOnDeath} disabled={!isHost} onChange={(v) => patch({ revealOnDeath: v })} />
              <div className="py-3">
                <span className="block text-sm mb-2">{t('lobby.tie')}</span>
                <Segmented label={t('lobby.tie')} value={s.tieRule} disabled={!isHost} onChange={(v) => patch({ tieRule: v })}
                  options={[{ value: 'runoff', label: t('lobby.tieRunoff') }, { value: 'none', label: t('lobby.tieNone') }]} />
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Start bar */}
      <div className="fixed inset-x-0 bottom-0 z-20 glass border-x-0 border-b-0 safe-bottom">
        <div className="max-w-6xl mx-auto flex items-center gap-4 px-4 sm:px-6 py-3">
          <p className={`flex-1 text-sm ${problem ? 'text-dim' : 'text-good'}`}>
            {problem ? t(problem.key as Key, problem.params) : t('lobby.readyToStart', { count: n })}
          </p>
          {isHost ? (
            <Button variant="primary" size="lg" disabled={!!problem} onClick={() => send({ type: 'start' })}>
              <Play size={17} className="rtl:-scale-x-100" /> {t('lobby.begin')}
            </Button>
          ) : (
            <span className="text-sm text-faint">{t('lobby.waitHost')}</span>
          )}
        </div>
      </div>
    </div>
  );
}
