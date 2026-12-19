import type { ReactElement, SVGProps } from 'react';
import type { Emblem, Role } from '../../../shared/types';

type P = SVGProps<SVGSVGElement> & { size?: number };

// ── Role emblems: woodcut / tarot line-art, 64×64 ───────────
const ROLE_ART: Record<Role, ReactElement> = {
  werewolf: (
    <>
      <path d="M44 8a10 10 0 1 0 10 13 8 8 0 1 1-10-13Z" opacity=".55" />
      <path d="M13 13l9 13 10-4 10 4 9-13-2 19-7 11-10 9-10-9-7-11Z" />
      <path d="M17 19l5 8M47 19l-5 8" opacity=".6" />
      <path d="M23 33l5 2M41 33l-5 2" />
      <path d="M29 42l3 3 3-3Z" />
      <path d="M26 47l2-2M38 47l-2-2M32 22v5" opacity=".6" />
    </>
  ),
  villager: (
    <>
      <path d="M12 52h40" />
      <path d="M15 52V30l17-14 17 14v22" />
      <path d="M40 22v-8h5v12" />
      <path d="M27 52V41a5 5 0 0 1 10 0v11" />
      <path d="M21 33h6v6h-6ZM37 33h6v6h-6Z" opacity=".7" />
      <path d="M8 31l24-20 24 20" opacity=".5" />
      <path d="M44 9c1-2 3-2 4-4" opacity=".5" />
    </>
  ),
  seer: (
    <>
      <path d="M8 34q24-24 48 0-24 24-48 0Z" />
      <circle cx="32" cy="34" r="8" />
      <circle cx="32" cy="34" r="2.6" fill="currentColor" />
      <path d="M32 8v6M18 12l3 5M46 12l-3 5M10 20l5 3M54 20l-5 3" opacity=".7" />
      <path d="M20 50q12 6 24 0" opacity=".45" />
    </>
  ),
  doctor: (
    <>
      <path d="M32 8l18 6v16c0 12-8 20-18 26-10-6-18-14-18-26V14Z" />
      <path d="M32 20v20M22 30h20" />
      <path d="M32 13l13 4v13c0 9-6 15-13 20" opacity=".4" />
    </>
  ),
  hunter: (
    <>
      <path d="M22 9q24 23 0 46" />
      <path d="M22 9v46" opacity=".55" />
      <path d="M10 32h44" />
      <path d="M47 26l7 6-7 6" />
      <path d="M10 32l-3-4M10 32l-3 4M15 32l-3-4M15 32l-3 4" />
      <circle cx="40" cy="14" r="4" opacity=".5" />
    </>
  ),
  witch: (
    <>
      <path d="M27 10h10M29 10v13L18 42q-3 10 7 10h14q10 0 7-10L35 23V10" />
      <path d="M21 40q11-5 22 0" />
      <circle cx="28" cy="45" r="1.8" />
      <circle cx="35" cy="43" r="1.2" />
      <path d="M48 12l1.5 3 3 1.5-3 1.5-1.5 3-1.5-3-3-1.5 3-1.5ZM14 20l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z" opacity=".7" />
    </>
  ),
};

export function RoleIcon({ role, size = 48, ...rest }: P & { role: Role }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.6}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {ROLE_ART[role]}
    </svg>
  );
}

// ── Player emblems, 24×24 ───────────────────────────────────
const EMBLEM_ART: Record<Emblem, ReactElement> = {
  moon: <path d="M15 3a9 9 0 1 0 6 13A7.5 7.5 0 1 1 15 3Z" />,
  raven: (
    <>
      <path d="M3 14c4-1 6-4 9-4l3-3 3 1-2 2c2 1 3 3 3 5-3 0-5 2-8 2l-3 3v-3c-2 0-3-1-5-3Z" />
      <circle cx="15.5" cy="8.6" r=".6" fill="currentColor" />
    </>
  ),
  rose: (
    <>
      <path d="M12 12c-3 0-5-2-5-5 2-1 3 0 5 1 2-1 3-2 5-1 0 3-2 5-5 5Z" />
      <path d="M12 8c1 1 1 2 0 3M12 12v9M12 16c-2-1-4-1-5 1M12 18c2-1 3-2 5-1" />
    </>
  ),
  key: (
    <>
      <circle cx="7.5" cy="12" r="4" />
      <path d="M11.5 12H21M17 12v3M20 12v2" />
    </>
  ),
  candle: (
    <>
      <path d="M9 21h6M10 21V10h4v11" />
      <path d="M12 3c-2 2.5-2 4 0 5.5 2-1.5 2-3 0-5.5Z" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12q9.5-9 19 0-9.5 9-19 0Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  crown: <path d="M4 18h16M5 18l-1.5-10 5 4L12 5l3.5 7 5-4L19 18" />,
  star: <path d="M12 3l2.6 6 6.4.6-4.9 4.2 1.5 6.2L12 16.8 6.4 20l1.5-6.2L3 9.6l6.4-.6Z" />,
  serpent: <path d="M5 20c4 0 6-3 4-6s0-6 4-6 5 3 3 5-1 4 2 4M16 5l1.5-1.5M16 5l2 .5" />,
  hourglass: <path d="M6 3h12M6 21h12M7 3c0 5 5 6 5 9s-5 4-5 9M17 3c0 5-5 6-5 9s5 4 5 9M9.5 18h5" />,
  feather: <path d="M20 4C12 4 6 10 6 18l-2 2M6 18c5 0 10-3 12-9M10 14h5M8 16h3" />,
  chalice: <path d="M6 4h12c0 5-2.5 8-6 8s-6-3-6-8ZM12 12v6M8 20h8M7.5 7.5h9" />,
};

export function EmblemIcon({ emblem, size = 22, ...rest }: P & { emblem: Emblem }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.5}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...rest}>
      {EMBLEM_ART[emblem]}
    </svg>
  );
}

/** The Nocturne sigil: a crescent within a ring of stars. */
export function Sigil({ size = 64, ...rest }: P) {
  const stars = Array.from({ length: 12 }, (_, i) => {
    const a = (i / 12) * Math.PI * 2;
    return [32 + Math.cos(a) * 27, 32 + Math.sin(a) * 27] as const;
  });
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={1.2} aria-hidden="true" {...rest}>
      <circle cx="32" cy="32" r="22" opacity=".35" />
      <circle cx="32" cy="32" r="30" opacity=".18" />
      {stars.map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 === 0 ? 1.1 : 0.6} fill="currentColor" stroke="none" />
      ))}
      <path d="M38 15a17 17 0 1 0 9 24 14 14 0 1 1-9-24Z" strokeWidth={1.6} />
      <path d="M28 26l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Ornamental card back, used for hidden roles. */
export function CardBack({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 300" className={className} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <pattern id="nct-lattice" width="20" height="20" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <path d="M0 10h20M10 0v20" stroke="currentColor" strokeWidth=".5" opacity=".18" />
        </pattern>
      </defs>
      <rect width="200" height="300" fill="url(#nct-lattice)" />
      <rect x="10" y="10" width="180" height="280" rx="12" fill="none" stroke="currentColor" opacity=".5" />
      <rect x="16" y="16" width="168" height="268" rx="9" fill="none" stroke="currentColor" opacity=".25" />
      <g transform="translate(100 150)" fill="none" stroke="currentColor">
        <circle r="46" opacity=".35" />
        <circle r="38" opacity=".2" />
        <path d="M10-30a31 31 0 1 0 17 44 26 26 0 1 1-17-44Z" strokeWidth="1.6" />
        {Array.from({ length: 8 }, (_, i) => (
          <path key={i} d="M0-58v-10" transform={`rotate(${i * 45})`} opacity=".5" />
        ))}
      </g>
      {[[30, 30], [170, 30], [30, 270], [170, 270]].map(([x, y], i) => (
        <path key={i} d={`M${x} ${y - 6}l2 4 4 2-4 2-2 4-2-4-4-2 4-2Z`} fill="currentColor" opacity=".6" />
      ))}
    </svg>
  );
}
