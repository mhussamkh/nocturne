import { Gavel, Moon, Pointer, ScrollText, ShieldCheck, Skull, Sun, ThumbsUp } from 'lucide-react';
import { useState } from 'react';
import type { LogEntry, PlayerView } from '../../../shared/types';
import { useT, type Key } from '../../i18n';
import { useNotes, type NoteTag } from '../../store/notes';
import { Avatar, Segmented } from '../ui/primitives';

const LOG_ICON: Record<LogEntry['kind'], typeof Moon> = {
  phase: Moon, death: Skull, vote: Gavel, info: ScrollText, accuse: Pointer, save: ShieldCheck,
};

export function LogPanel({ view }: { view: PlayerView }) {
  const entries = view.log.slice().reverse();
  const { t, tm } = useT();
  return (
    <ol className="space-y-2.5" aria-label={t('side.history')}>
      {!entries.length && <li className="text-xs text-faint py-4 text-center">{t('log.empty')}</li>}
      {entries.map((e, i) => {
        const Icon = e.kind === 'phase' && /^log\.(day|voteCalled)$/.test(e.key ?? '') ? Sun : LOG_ICON[e.kind];
        const showRound = i === 0 || entries[i - 1].round !== e.round;
        return (
          <li key={e.id}>
            {showRound && e.round > 0 && <p className="eyebrow mt-3 mb-2">{t('log.round', { n: e.round })}</p>}
            <p className="flex gap-2.5 text-[13px] leading-snug">
              <Icon size={14} className={`shrink-0 mt-0.5 ${e.kind === 'death' ? 'text-danger' : e.kind === 'save' ? 'text-good' : 'text-faint'}`} />
              <span className={e.kind === 'phase' ? 'text-dim italic' : 'text-ink/90'}>{e.key ? tm(e) : e.text}</span>
            </p>
          </li>
        );
      })}
    </ol>
  );
}

export function NotesPanel({ view }: { view: PlayerView }) {
  const { notes, setTag, setText } = useNotes();
  const others = view.players.filter((p) => p.id !== view.you);
  const { t } = useT();
  return (
    <ul className="space-y-2" aria-label={t('side.notes')}>
      <li className="text-[12px] text-faint pb-1">{t('notes.intro')}</li>
      {others.map((p) => {
        const n = notes[p.id];
        const btn = (tag: Exclude<NoteTag, null>, Icon: typeof Skull, label: Key, on: string) => (
          <button aria-label={t(label, { name: p.name })} aria-pressed={n?.tag === tag} onClick={() => setTag(p.id, tag)}
            className={`grid place-items-center size-8 rounded-lg border transition ${n?.tag === tag ? on : 'border-line text-faint hover:text-ink'}`}>
            <Icon size={13} />
          </button>
        );
        return (
          <li key={p.id} className={`rounded-xl border border-line p-2 ${p.alive ? '' : 'opacity-50'}`}>
            <div className="flex items-center gap-2">
              <Avatar emblem={p.emblem} photo={p.photo} size={26} dim={!p.alive} />
              <span className="flex-1 truncate text-[13px]">{p.name}</span>
              {btn('suspect', Skull, 'notes.suspect', 'border-danger/70 text-danger bg-danger/10')}
              {btn('trusted', ThumbsUp, 'notes.trust', 'border-good/70 text-good bg-good/10')}
            </div>
            <input
              id={`note-${p.id}`} value={n?.text ?? ''} placeholder={t('notes.placeholder')} aria-label={t('notes.on', { name: p.name })} dir="auto"
              onChange={(e) => setText(p.id, e.target.value)}
              className="mt-1.5 w-full h-8 px-2 rounded-lg bg-transparent border border-transparent focus:border-line2 outline-none text-[13px] placeholder:text-faint"
            />
          </li>
        );
      })}
    </ul>
  );
}

export function NotesAndLog({ view }: { view: PlayerView }) {
  const [tab, setTab] = useState<'log' | 'notes'>('log');
  const { t } = useT();
  return (
    <div className="panel flex flex-col min-h-0 flex-1">
      <div className="p-2 border-b border-line">
        <Segmented label={t('side.label')} value={tab} onChange={setTab} options={[{ value: 'log', label: t('side.history') }, { value: 'notes', label: t('side.notes') }]} />
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto scroll-thin p-3">
        {tab === 'log' ? <LogPanel view={view} /> : <NotesPanel view={view} />}
      </div>
    </div>
  );
}

