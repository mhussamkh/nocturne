import { AnimatePresence, motion } from 'motion/react';
import { useMemo } from 'react';

/** Full-bleed atmospheric backdrop: moonlit night or overcast dawn. */
export function Ambient({ mode }: { mode: 'night' | 'day' | 'parchment' }) {
  const stars = useMemo(
    () =>
      Array.from({ length: 70 }, (_, i) => ({
        x: (i * 137.5) % 100,
        y: ((i * 61.8) % 70),
        r: i % 9 === 0 ? 1.6 : i % 3 === 0 ? 1.1 : 0.7,
        d: (i % 7) * 0.7,
      })),
    [],
  );
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden pointer-events-none" aria-hidden="true">
      <AnimatePresence>
        {mode === 'night' && (
          <motion.div key="night" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.6 }}>
            <div className="absolute inset-0" style={{ background: 'radial-gradient(120% 80% at 50% 0%, #121827 0%, #0b0e14 60%)' }} />
            <div className="absolute -top-40 right-[-10%] size-[620px] rounded-full animate-breathe"
              style={{ background: 'radial-gradient(circle, rgb(212 175 55 / .12) 0%, rgb(212 175 55 / .04) 35%, transparent 65%)' }} />
            <svg className="absolute inset-0 w-full h-full">
              {stars.map((s, i) => (
                <circle key={i} cx={`${s.x}%`} cy={`${s.y}%`} r={s.r} fill="#eae6df" className="animate-twinkle" style={{ animationDelay: `${s.d}s`, opacity: 0.6 }} />
              ))}
            </svg>
            <div className="absolute inset-x-[-20%] bottom-[-10%] h-[45%] animate-drift opacity-60"
              style={{ background: 'radial-gradient(60% 60% at 30% 60%, rgb(120 130 160 / .10), transparent 70%), radial-gradient(50% 50% at 75% 70%, rgb(120 130 160 / .08), transparent 70%)' }} />
          </motion.div>
        )}
        {mode === 'day' && (
          <motion.div key="day" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.6 }}>
            <div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, #1a202b 0%, #1c222d 45%, #2a2a33 100%)' }} />
            <div className="absolute left-1/2 -translate-x-1/2 bottom-[-55%] size-[1100px] rounded-full"
              style={{ background: 'radial-gradient(circle, rgb(198 139 89 / .28) 0%, rgb(198 110 70 / .10) 32%, transparent 60%)' }} />
            <div className="absolute inset-x-[-20%] top-[8%] h-[35%] animate-drift opacity-50"
              style={{ background: 'radial-gradient(50% 50% at 30% 50%, rgb(255 255 255 / .05), transparent 70%), radial-gradient(40% 40% at 70% 40%, rgb(255 255 255 / .04), transparent 70%)' }} />
          </motion.div>
        )}
        {mode === 'parchment' && (
          <motion.div key="parch" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.6 }}>
            <div className="absolute inset-0" style={{ background: 'radial-gradient(120% 90% at 50% 100%, #efe4d0 0%, #f4f1ea 55%)' }} />
            <div className="absolute inset-0 opacity-[.35]"
              style={{ backgroundImage: 'radial-gradient(rgb(120 90 50 / .08) 1px, transparent 1px)', backgroundSize: '5px 5px' }} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
