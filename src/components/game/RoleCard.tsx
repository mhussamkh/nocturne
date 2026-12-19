import { Eye, EyeOff, Hand, MousePointerClick } from 'lucide-react';
import { useState } from 'react';
import { ROLES } from '../../../shared/roles';
import type { Role } from '../../../shared/types';
import { CardBack, RoleIcon } from '../icons/Icons';

function Face({ role, allies, size }: { role: Role; allies: string[]; size: 'lg' | 'sm' }) {
  const info = ROLES[role];
  const wolf = info.team === 'wolves';
  const lg = size === 'lg';
  return (
    <div className={`h-full w-full rounded-[22px] border flex flex-col items-center text-center overflow-hidden ${wolf ? 'border-danger/60' : 'border-accent/50'} ${lg ? 'p-6' : 'p-4'}`}
      style={{ background: `radial-gradient(120% 70% at 50% 0%, color-mix(in oklab, ${wolf ? 'var(--danger)' : 'var(--accent)'} 16%, var(--card-2)), var(--card) 70%)` }}>
      <span className={`eyebrow ${wolf ? '!text-danger' : ''}`}>{wolf ? 'Werewolf pack' : 'The village'}</span>
      <span className={`${wolf ? 'text-danger' : 'text-accent'} ${lg ? 'my-5' : 'my-2'}`}>
        <RoleIcon role={role} size={lg ? 108 : 60} strokeWidth={lg ? 1.3 : 1.6} />
      </span>
      <h3 className={`font-serif tracking-[0.12em] ${lg ? 'text-3xl' : 'text-lg'} ${wolf ? 'text-danger' : 'gold-text'}`}>{info.name.toUpperCase()}</h3>
      <p className={`font-display italic text-dim ${lg ? 'text-lg mt-1' : 'text-[14px]'}`}>{info.tagline}</p>
      {lg && <p className="text-[14px] text-ink/85 mt-4 leading-relaxed">{info.description}</p>}
      <p className={`mt-auto pt-3 text-faint ${lg ? 'text-[13px]' : 'text-[11.5px] leading-snug'}`}>{info.winCondition}</p>
      {wolf && allies.length > 0 && (
        <p className={`text-danger/90 ${lg ? 'text-[13px] mt-2' : 'text-[11.5px] mt-1'}`}>Your pack: {allies.join(', ')}</p>
      )}
    </div>
  );
}

/**
 * A secret card. "hold" mode reveals only while pressed (safe on a crowded couch);
 * "toggle" mode flips on tap. Keyboard: Space or Enter toggles.
 */
export function RoleCard({ role, allies, size = 'sm', defaultMode = 'hold' }: { role: Role; allies: string[]; size?: 'lg' | 'sm'; defaultMode?: 'hold' | 'toggle' }) {
  const [shown, setShown] = useState(false);
  const [mode, setMode] = useState<'hold' | 'toggle'>(defaultMode);
  const lg = size === 'lg';
  const hold = mode === 'hold';

  return (
    <div className="flex flex-col items-center">
      <button
        type="button"
        aria-label={shown ? `Your role: ${ROLES[role].name}. ${hold ? 'Release' : 'Tap'} to hide.` : `${hold ? 'Press and hold' : 'Tap'} to reveal your role`}
        aria-pressed={shown}
        className={`flip select-none touch-none ${lg ? 'w-[min(78vw,320px)] aspect-[2/3]' : 'w-full aspect-[3/4] max-h-[300px]'}`}
        onPointerDown={(e) => {
          if (!hold) return;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setShown(true);
          navigator.vibrate?.(12);
        }}
        onPointerUp={() => hold && setShown(false)}
        onPointerCancel={() => hold && setShown(false)}
        onBlur={() => setShown(false)}
        onClick={() => !hold && setShown((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            setShown((v) => !v);
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      >
        <div className={`flip-inner ${shown ? 'is-flipped' : ''}`}>
          <div className="flip-face rounded-[22px] border border-accent/40 overflow-hidden text-accent"
            style={{ background: 'radial-gradient(100% 70% at 50% 40%, var(--card-2), var(--card))' }}>
            <CardBack className="w-full h-full" />
            <span className="absolute inset-x-0 bottom-[9%] flex items-center justify-center gap-1.5 text-[12px] text-dim">
              {hold ? <Hand size={13} /> : <MousePointerClick size={13} />} {hold ? 'Press and hold to peek' : 'Tap to reveal'}
            </span>
          </div>
          <div className="flip-face flip-back">
            <Face role={role} allies={allies} size={size} />
          </div>
        </div>
      </button>
      <button type="button" onClick={() => (setMode(hold ? 'toggle' : 'hold'), setShown(false))}
        className="mt-2.5 h-9 px-3 rounded-lg text-[12px] text-faint hover:text-ink flex items-center gap-1.5">
        {hold ? <Eye size={13} /> : <EyeOff size={13} />} {hold ? 'Switch to tap to reveal' : 'Switch to hold to peek'}
      </button>
    </div>
  );
}
