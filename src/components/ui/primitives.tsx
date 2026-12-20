import { AnimatePresence, motion } from 'motion/react';
import { X } from 'lucide-react';
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { Emblem } from '../../../shared/types';
import { useT } from '../../i18n';
import { hostNow } from '../../store/game';
import { useUI } from '../../store/ui';
import { EmblemIcon } from '../icons/Icons';

// ── Button ──────────────────────────────────────────────────
type Variant = 'primary' | 'ghost' | 'danger' | 'subtle';
export function Button({
  variant = 'ghost', size = 'md', className = '', children, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const v: Record<Variant, string> = {
    primary:
      'bg-accent text-accent-ink border border-transparent shadow-[0_8px_28px_-12px_var(--accent)] hover:brightness-110 active:brightness-95',
    ghost: 'border border-line2 text-ink hover:bg-white/5 hover:border-accent/50',
    danger: 'bg-blood text-[#f3e9e4] border border-transparent hover:brightness-110',
    subtle: 'text-dim hover:text-ink hover:bg-white/5 border border-transparent',
  };
  const s = { sm: 'h-9 px-3 text-[13px] rounded-lg', md: 'h-11 px-4 text-sm rounded-xl', lg: 'h-13 px-6 text-[15px] rounded-2xl' };
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 font-medium transition duration-200 select-none disabled:opacity-40 disabled:pointer-events-none ${v[variant]} ${s[size]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

// ── Avatar ──────────────────────────────────────────────────
/** Google asks for a size in the URL (…=s96-c); request a crisp one for this display. */
function sized(photo: string, px: number) {
  const want = Math.min(256, Math.ceil(px * 2));
  return /=s\d+(-c)?$/.test(photo) ? photo.replace(/=s\d+(-c)?$/, `=s${want}-c`) : photo;
}

/** A player's face: their Google photo when there is one, otherwise their emblem. */
export function Avatar({ emblem, photo, size = 40, dim = false, ring }: {
  emblem: Emblem; photo?: string | null; size?: number; dim?: boolean; ring?: string;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [photo]);
  const showPhoto = !!photo && !broken;
  return (
    <span
      className={`relative grid place-items-center rounded-full border overflow-hidden shrink-0 transition ${dim ? 'text-faint' : 'text-accent'}`}
      style={{
        width: size, height: size, borderColor: ring ?? 'var(--line-2)',
        background: 'radial-gradient(circle at 35% 30%, color-mix(in oklab, var(--card-2) 100%, white 6%), var(--card))',
      }}
    >
      {showPhoto ? (
        <img
          src={sized(photo, size)} alt="" width={size} height={size} loading="lazy" decoding="async"
          referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(true)}
          className={`size-full object-cover ${dim ? 'grayscale opacity-60' : ''}`}
        />
      ) : (
        <EmblemIcon emblem={emblem} size={Math.round(size * 0.52)} />
      )}
    </span>
  );
}

// ── Modal ───────────────────────────────────────────────────
export function Modal({
  open, onClose, title, children, wide = false,
}: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const { t } = useT();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', onKey);
    return () => {
      removeEventListener('keydown', onKey);
      prev?.focus?.();
    };
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 grid place-items-end sm:place-items-center bg-black/60 backdrop-blur-sm p-0 sm:p-6"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.div
            ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
            className={`glass shadow-[var(--shadow)] w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} max-h-[88dvh] overflow-y-auto scroll-thin rounded-t-3xl sm:rounded-3xl outline-none safe-bottom`}
            initial={{ y: 40, opacity: 0, scale: 0.98 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 30, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 pt-5 pb-3 glass border-x-0 border-t-0">
              <h2 className="font-serif text-lg tracking-wide">{title}</h2>
              <button aria-label={t('ui.close')} onClick={onClose} className="grid place-items-center size-11 -me-2 rounded-xl text-dim hover:text-ink hover:bg-white/5">
                <X size={18} />
              </button>
            </div>
            <div className="px-6 pb-6 pt-2">{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

// ── Toasts ──────────────────────────────────────────────────
export function Toasts() {
  const toasts = useUI((s) => s.toasts);
  const dismiss = useUI((s) => s.dismiss);
  const tone = { info: 'border-line2', good: 'border-good/60', danger: 'border-danger/70', gold: 'border-accent/70' };
  return (
    <div className="fixed z-[60] left-1/2 -translate-x-1/2 top-[calc(env(safe-area-inset-top)+68px)] w-[min(92vw,420px)] flex flex-col gap-2 pointer-events-none" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.button
            key={t.id} layout onClick={() => dismiss(t.id)}
            initial={{ opacity: 0, y: -12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -8, scale: 0.97 }}
            className={`pointer-events-auto glass rounded-2xl px-4 py-3 text-start text-sm shadow-[var(--shadow)] ${tone[t.tone]}`}
          >
            {t.text}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  );
}

// ── Countdown ───────────────────────────────────────────────
export function useCountdown(endsAt: number | null, startedAt: number) {
  const [now, setNow] = useState(hostNow());
  useEffect(() => {
    if (endsAt == null) return;
    const id = setInterval(() => setNow(hostNow()), 200);
    return () => clearInterval(id);
  }, [endsAt]);
  if (endsAt == null) return { secs: null as number | null, frac: 0 };
  const total = Math.max(1, endsAt - startedAt);
  const left = Math.max(0, endsAt - now);
  return { secs: Math.ceil(left / 1000), frac: left / total };
}

export function TimerRing({ endsAt, startedAt, size = 44 }: { endsAt: number | null; startedAt: number; size?: number }) {
  const { secs, frac } = useCountdown(endsAt, startedAt);
  const { t } = useT();
  const r = size / 2 - 3;
  const c = 2 * Math.PI * r;
  const urgent = secs != null && secs <= 10;
  const label = secs == null ? '—' : secs >= 60 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : String(secs);
  return (
    <div className={`relative grid place-items-center ${urgent ? 'animate-pulse-glow' : ''}`} style={{ width: size, height: size }}
      role="timer" aria-label={secs == null ? t('ui.noTimer') : t('ui.secondsLeft', { count: secs })}>
      <svg width={size} height={size} className="-rotate-90 rtl:scale-y-[-1] absolute inset-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-2)" strokeWidth="2" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth="2.5" strokeLinecap="round"
          stroke={urgent ? 'var(--danger)' : 'var(--accent)'} strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          style={{ transition: 'stroke-dashoffset .25s linear, stroke .4s' }}
        />
      </svg>
      <span className={`font-mono tabular text-[12px] ${urgent ? 'text-danger' : 'text-ink'}`}>{label}</span>
    </div>
  );
}

// ── Form controls ───────────────────────────────────────────
export function Toggle({ checked, onChange, label, hint, disabled }: {
  checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean;
}) {
  return (
    <label className={`flex items-center justify-between gap-4 py-2.5 ${disabled ? 'opacity-60' : 'cursor-pointer'}`}>
      <span>
        <span className="block text-sm">{label}</span>
        {hint && <span className="block text-xs text-faint">{hint}</span>}
      </span>
      <button
        role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
        className={`relative shrink-0 h-7 w-12 rounded-full border transition ${checked ? 'bg-accent/90 border-accent' : 'bg-white/5 border-line2'}`}
      >
        <span className={`absolute top-0.5 size-5.5 rounded-full transition-all ${checked ? 'start-6 bg-accent-ink' : 'start-0.5 bg-dim'}`} />
      </button>
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange, disabled, label }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; disabled?: boolean; label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex p-1 rounded-xl border border-line bg-black/10 gap-1">
      {options.map((o) => (
        <button
          key={o.value} role="radio" aria-checked={value === o.value} disabled={disabled} onClick={() => onChange(o.value)}
          className={`flex-1 h-9 px-2 rounded-lg text-[13px] transition whitespace-nowrap ${value === o.value ? 'bg-accent/15 text-accent border border-accent/40' : 'text-dim hover:text-ink border border-transparent'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stepper({ value, min, max, onChange, disabled, label }: {
  value: number; min: number; max: number; onChange: (v: number) => void; disabled?: boolean; label: string;
}) {
  const { t } = useT();
  return (
    <div className="flex items-center gap-1" aria-label={label}>
      <button aria-label={t('ui.fewer', { what: label })} disabled={disabled || value <= min} onClick={() => onChange(value - 1)}
        className="size-9 rounded-lg border border-line2 text-dim hover:text-ink disabled:opacity-30">−</button>
      <span className="w-7 text-center font-mono tabular">{value}</span>
      <button aria-label={t('ui.more', { what: label })} disabled={disabled || value >= max} onClick={() => onChange(value + 1)}
        className="size-9 rounded-lg border border-line2 text-dim hover:text-ink disabled:opacity-30">+</button>
    </div>
  );
}

export function Slider({ value, min, max, step = 5, onChange, disabled, label, unit = 's' }: {
  value: number; min: number; max: number; step?: number; onChange: (v: number) => void; disabled?: boolean; label: string; unit?: string;
}) {
  const [local, setLocal] = useState(value);
  useEffect(() => setLocal(value), [value]);
  const pct = ((local - min) / (max - min)) * 100;
  const { dir } = useT();
  return (
    <label className="block py-2">
      <span className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="font-mono tabular text-accent">{local}{unit}</span>
      </span>
      <input
        type="range" min={min} max={max} step={step} value={local} disabled={disabled} aria-label={label}
        onChange={(e) => setLocal(Number(e.target.value))}
        onPointerUp={() => local !== value && onChange(local)}
        onKeyUp={() => local !== value && onChange(local)}
        onBlur={() => local !== value && onChange(local)}
        className="mt-2 w-full h-6 appearance-none bg-transparent cursor-pointer disabled:cursor-default
          [&::-webkit-slider-runnable-track]:h-1 [&::-webkit-slider-runnable-track]:rounded-full
          [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:size-5 [&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:border-4 [&::-webkit-slider-thumb]:border-[var(--card)]
          [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-accent [&::-moz-range-thumb]:border-0 [&::-moz-range-track]:h-1 [&::-moz-range-track]:bg-[var(--line-2)]"
        style={{ ['--p' as string]: `${pct}%`, background: `linear-gradient(to ${dir === 'rtl' ? 'left' : 'right'}, var(--accent) ${pct}%, var(--line-2) ${pct}%) center / 100% 4px no-repeat` }}
      />
    </label>
  );
}
