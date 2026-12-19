import type { Preset, Role, RoleCounts, Settings, Team } from './types';

export interface RoleInfo {
  id: Role;
  name: string;
  team: Team;
  tagline: string;
  description: string;
  winCondition: string;
  nightAbility: string | null;
}

export const ROLES: Record<Role, RoleInfo> = {
  werewolf: {
    id: 'werewolf',
    name: 'Werewolf',
    team: 'wolves',
    tagline: 'Hunger beneath a borrowed face.',
    description: 'Each night, agree with your pack on one villager to devour. By day, pass as one of the village.',
    winCondition: 'Win when the wolves equal or outnumber everyone else.',
    nightAbility: 'Choose a victim with your pack.',
  },
  villager: {
    id: 'villager',
    name: 'Villager',
    team: 'village',
    tagline: 'No gift but reason, and a vote.',
    description: 'You have no night power. Read the table, weigh every word, and vote the wolves out by daylight.',
    winCondition: 'Win when every werewolf has been eliminated.',
    nightAbility: null,
  },
  seer: {
    id: 'seer',
    name: 'Seer',
    team: 'village',
    tagline: 'The candle shows what masks conceal.',
    description: 'Each night, look into one soul and learn whether it is Good or Evil. Reveal what you know with care.',
    winCondition: 'Win when every werewolf has been eliminated.',
    nightAbility: 'Inspect one living player.',
  },
  doctor: {
    id: 'doctor',
    name: 'Doctor',
    team: 'village',
    tagline: 'A steady hand against the dark.',
    description: 'Each night, shield one player from the wolves. You cannot guard the same person two nights running.',
    winCondition: 'Win when every werewolf has been eliminated.',
    nightAbility: 'Protect one player from the wolves.',
  },
  hunter: {
    id: 'hunter',
    name: 'Hunter',
    team: 'village',
    tagline: 'Even in death, the aim holds true.',
    description: 'If you are eliminated, by night or by vote, you fire one last shot and take someone with you.',
    winCondition: 'Win when every werewolf has been eliminated.',
    nightAbility: null,
  },
  witch: {
    id: 'witch',
    name: 'Witch',
    team: 'village',
    tagline: 'Two vials. One mercy, one ruin.',
    description: 'You see who the wolves mark. Once per game you may save them; once per game you may poison anyone.',
    winCondition: 'Win when every werewolf has been eliminated.',
    nightAbility: 'Use your Save or Poison potion.',
  },
};

export const ROLE_ORDER: Role[] = ['werewolf', 'seer', 'doctor', 'witch', 'hunter', 'villager'];
export const SPECIAL_ROLES: (keyof RoleCounts)[] = ['werewolf', 'seer', 'doctor', 'witch', 'hunter'];

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 16;

export const teamOf = (role: Role): Team => ROLES[role].team;

export const DEFAULT_SETTINGS: Settings = {
  preset: 'classic',
  custom: { werewolf: 2, seer: 1, doctor: 1, hunter: 0, witch: 0 },
  timers: { night: 45, day: 120, vote: 45 },
  anonymousVoting: false,
  tieRule: 'runoff',
  revealOnDeath: true,
};

export const PRESETS: Record<Preset, { name: string; blurb: string }> = {
  classic: { name: 'Classic', blurb: 'Wolves, a Seer and a Doctor. The original ritual.' },
  strategic: { name: 'Strategic', blurb: 'Adds the Hunter, and the Witch at eight or more.' },
  chaotic: { name: 'Chaotic', blurb: 'Every power in play and an extra wolf at large tables.' },
  custom: { name: 'Custom', blurb: 'Set each role by hand.' },
};

function wolvesFor(n: number) {
  if (n >= 12) return 3;
  if (n >= 7) return 2;
  return n >= 6 ? 2 : 1;
}

const presetBuilders = {
  classic: (n: number): RoleCounts => ({ werewolf: wolvesFor(n), seer: 1, doctor: 1, hunter: 0, witch: 0 }),
  strategic: (n: number): RoleCounts => ({
    werewolf: wolvesFor(n), seer: 1, doctor: 1, hunter: n >= 6 ? 1 : 0, witch: n >= 8 ? 1 : 0,
  }),
  chaotic: (n: number): RoleCounts => ({
    werewolf: wolvesFor(n) + (n >= 10 ? 1 : 0), seer: 1, doctor: n >= 6 ? 1 : 0, hunter: 1, witch: 1,
  }),
  custom: (_n: number): RoleCounts => ({ werewolf: 1, seer: 0, doctor: 0, hunter: 0, witch: 0 }),
};

/** Counts for every role (villagers fill the rest) for a table of n players. */
export function composition(settings: Settings, n: number): Record<Role, number> {
  const base = settings.preset === 'custom' ? { ...settings.custom } : presetBuilders[settings.preset](n);
  const specials = SPECIAL_ROLES.reduce((s, r) => s + base[r], 0);
  return { ...base, villager: Math.max(0, n - specials) };
}

/** Returns an error message if the composition cannot start a fair game. */
export function validateComposition(settings: Settings, n: number): string | null {
  if (n < MIN_PLAYERS) return `At least ${MIN_PLAYERS} players are needed.`;
  if (n > MAX_PLAYERS) return `At most ${MAX_PLAYERS} players can sit at the table.`;
  const c = composition(settings, n);
  const specials = SPECIAL_ROLES.reduce((s, r) => s + c[r], 0);
  if (specials > n) return 'There are more special roles than players.';
  if (c.werewolf < 1) return 'At least one werewolf must prowl.';
  if (c.werewolf * 2 >= n) return 'Wolves would already hold the village. Add players or remove a wolf.';
  return null;
}

export function buildRoleList(settings: Settings, n: number): Role[] {
  const c = composition(settings, n);
  const list: Role[] = [];
  for (const r of ROLE_ORDER) for (let i = 0; i < c[r]; i++) list.push(r);
  return list;
}

export const BOT_NAMES = [
  'Ambrose', 'Beatrix', 'Cassius', 'Delphine', 'Edmund', 'Florence', 'Gideon', 'Hester',
  'Ignatius', 'Juniper', 'Lucian', 'Mireille', 'Octavia', 'Percival', 'Rosalind', 'Silas',
  'Thaddeus', 'Vesper', 'Wilhelmina', 'Corvin', 'Isolde', 'Lenore',
];

export const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI'];
export const roman = (n: number) => ROMAN[n] ?? String(n);
