import type { Msg, Preset, Role, RoleCounts, Settings, Team } from './types';

// Display text (names, taglines, descriptions) lives in src/i18n so it can be translated.
export interface RoleInfo {
  id: Role;
  team: Team;
  /** Does this role act at night? */
  acts: boolean;
}

export const ROLES: Record<Role, RoleInfo> = {
  werewolf: { id: 'werewolf', team: 'wolves', acts: true },
  villager: { id: 'villager', team: 'village', acts: false },
  seer: { id: 'seer', team: 'village', acts: true },
  doctor: { id: 'doctor', team: 'village', acts: true },
  hunter: { id: 'hunter', team: 'village', acts: false },
  witch: { id: 'witch', team: 'village', acts: true },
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

export const PRESET_ORDER: Preset[] = ['classic', 'strategic', 'chaotic', 'custom'];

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

/** Returns a message key (with parameters) if the composition cannot start a fair game. */
export function validateComposition(settings: Settings, n: number): Msg | null {
  if (n < MIN_PLAYERS) return { key: 'comp.tooFew', params: { count: MIN_PLAYERS } };
  if (n > MAX_PLAYERS) return { key: 'comp.tooMany', params: { count: MAX_PLAYERS } };
  const c = composition(settings, n);
  const specials = SPECIAL_ROLES.reduce((s, r) => s + c[r], 0);
  if (specials > n) return { key: 'comp.tooManyRoles' };
  if (c.werewolf < 1) return { key: 'comp.noWolf' };
  if (c.werewolf * 2 >= n) return { key: 'comp.wolvesWin' };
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

export const BOT_NAMES_AR = [
  'ليلى', 'سهيل', 'نجوى', 'قمر', 'زياد', 'رغد', 'فارس', 'سلمى', 'نزار', 'هالة', 'بدر',
  'عبير', 'وضّاح', 'سُهى', 'كنان', 'دانة', 'يزن', 'لمى', 'غيث', 'نور', 'مهنّد', 'ميساء',
];
