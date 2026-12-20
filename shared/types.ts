// ─────────────────────────────────────────────────────────────
// Nocturne — shared domain types (used by client, server & bots)
// ─────────────────────────────────────────────────────────────

export type Role = 'werewolf' | 'villager' | 'seer' | 'doctor' | 'hunter' | 'witch';
export type Team = 'village' | 'wolves';

export type Phase =
  | 'lobby'
  | 'reveal'
  | 'night'
  | 'dawn'
  | 'day'
  | 'vote'
  | 'runoff'
  | 'verdict'
  | 'hunter'
  | 'gameover';

export type Preset = 'classic' | 'strategic' | 'chaotic' | 'custom';
export type ChatChannel = 'village' | 'wolves' | 'ghost';
export type TieRule = 'none' | 'runoff';

export const EMBLEMS = [
  'moon', 'raven', 'rose', 'key', 'candle', 'eye',
  'crown', 'star', 'serpent', 'hourglass', 'feather', 'chalice',
] as const;
export type Emblem = (typeof EMBLEMS)[number];

export interface RoleCounts {
  werewolf: number;
  seer: number;
  doctor: number;
  hunter: number;
  witch: number;
}

export interface Settings {
  preset: Preset;
  custom: RoleCounts;
  timers: { night: number; day: number; vote: number }; // seconds
  anonymousVoting: boolean;
  tieRule: TieRule;
  revealOnDeath: boolean;
}

export interface Player {
  id: string;
  name: string;
  emblem: Emblem;
  photo?: string; // Google profile photo (set by the server from the signed-in account)
  isBot: boolean;
  connected: boolean;
  alive: boolean;
  role: Role | null;
  ready: boolean;
  joinedAt: number;
}

// ── Translatable messages ───────────────────────────────────
// The engine never writes prose. It emits a key plus parameters, and each
// client renders it in its own language (see src/i18n). Conventions:
//   params.role / params.r2 hold a Role id; arrays are rendered as lists.
export type Param = string | number | string[];
export type Params = Record<string, Param>;
export interface Msg {
  key: string;
  params?: Params;
}

export interface ChatMessage {
  id: string;
  channel: ChatChannel;
  from: string; // player id, or '' for the narrator
  text?: string; // what a human typed
  key?: string; // narrator and bot lines
  params?: Params;
  at: number;
}

export type LogKind = 'phase' | 'death' | 'vote' | 'info' | 'accuse' | 'save';
export interface LogEntry {
  id: string;
  round: number;
  kind: LogKind;
  key: string;
  params?: Params;
  text?: string; // games saved before translation support
  at: number;
  subject?: string;
}

export type TimelineKind = 'wolf' | 'seer' | 'doctor' | 'witch' | 'vote' | 'hunter' | 'death' | 'save';
export interface VoteTally {
  target: string | null; // a name, or null for "skip"
  voters: string[];
}

export interface TimelineEntry {
  id: string;
  round: number;
  phase: 'night' | 'day';
  kind: TimelineKind;
  key: string;
  params?: Params;
  tally?: VoteTally[];
  text?: string; // games saved before translation support
}

export type DeathCause = 'wolves' | 'poison' | 'vote' | 'hunter';
export interface Death {
  id: string;
  cause: DeathCause;
}

export interface Announcement {
  kind: 'dawn' | 'verdict' | 'hunter';
  title: string; // message key
  lines: Msg[];
  deaths: Death[];
}

export interface NightState {
  wolfVotes: Record<string, string>; // wolfId -> targetId
  seer: Record<string, string>; // seerId -> targetId (one inspection a night)
  doctor: Record<string, string>; // doctorId -> targetId
  witch: Record<string, { save: boolean; poison: string | null }>;
  allDoneAt: number | null;
}

export interface SeerResult {
  target: string;
  evil: boolean;
  round: number;
}

export interface VoteRecord {
  round: number;
  runoff: boolean;
  votes: Record<string, string>; // voter -> target | 'skip'
  eliminated: string | null;
}

export interface PublicClaim {
  by: string;
  role: 'seer';
  round: number;
  target: string;
  evil: boolean;
}

export interface Mention {
  from: string;
  target: string;
  round: number;
  hostile: boolean;
}

export interface BotPlan {
  key: string;
  actAt: number;
  readyAt: number;
  chatAt: number[];
  acted: boolean;
}

export interface HunterState {
  id: string;
  resume: 'day' | 'night';
  shot: string | null;
  done: boolean;
}

export interface GameState {
  code: string;
  hostId: string;
  phase: Phase;
  round: number;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  players: Player[];
  settings: Settings;

  night: NightState;
  lastDoctorTarget: Record<string, string | null>;
  witchPotions: Record<string, { save: boolean; poison: boolean }>;
  seerResults: Record<string, SeerResult[]>;

  votes: Record<string, string>;
  runoff: string[] | null;
  dayReady: string[];
  accusations: Record<string, string>;
  voteHistory: VoteRecord[];

  announcement: Announcement | null;
  hunter: HunterState | null;
  winner: Team | null;

  chat: ChatMessage[];
  log: LogEntry[];
  timeline: TimelineEntry[];
  claims: PublicClaim[];
  mentions: Mention[];

  botPlans: Record<string, BotPlan>;
  botReplies: { botId: string; at: number; key: string; params: Params }[];

  seq: number;
  version: number;
}

// ── Commands a client may send ──────────────────────────────
export type Command =
  | { type: 'updateProfile'; name: string; emblem: Emblem }
  | { type: 'updateSettings'; settings: Partial<Settings> }
  | { type: 'addBot'; lang?: 'en' | 'ar' }
  | { type: 'fillBots'; total: number; lang?: 'en' | 'ar' }
  | { type: 'kick'; playerId: string }
  | { type: 'start' }
  | { type: 'ready' }
  | { type: 'wolfVote'; target: string }
  | { type: 'seer'; target: string }
  | { type: 'doctor'; target: string }
  | { type: 'witch'; save: boolean; poison: string | null }
  | { type: 'dayReady'; ready: boolean }
  | { type: 'accuse'; target: string | null }
  | { type: 'vote'; target: string }
  | { type: 'hunterShot'; target: string | null }
  | { type: 'chat'; channel: ChatChannel; text: string }
  | { type: 'botChat'; channel: ChatChannel; key: string; params?: Params } // bots only
  | { type: 'playAgain' };

// ── What one client is allowed to see ───────────────────────
export interface PublicPlayer {
  id: string;
  name: string;
  emblem: Emblem;
  photo: string | null;
  isBot: boolean;
  connected: boolean;
  alive: boolean;
  ready: boolean;
  isHost: boolean;
  role: Role | null; // only when this viewer may know it
}

export interface MyNightView {
  done: boolean;
  wolfVotes: Record<string, string> | null; // wolves only
  wolfTarget: string | null; // wolves & witch
  seerTarget: string | null;
  doctorTarget: string | null;
  doctorBlocked: string | null;
  witchPotions: { save: boolean; poison: boolean } | null;
  witchChoice: { save: boolean; poison: string | null } | null;
}

export interface PlayerView {
  you: string;
  code: string;
  hostId: string;
  phase: Phase;
  round: number;
  phaseStartedAt: number;
  phaseEndsAt: number | null;
  serverNow: number;
  settings: Settings;
  players: PublicPlayer[];
  chat: ChatMessage[];
  log: LogEntry[];
  votes: Record<string, string> | null; // full map, public voting only
  voteCounts: Record<string, number> | null; // tallies, public voting only
  votedCount: number;
  yourVote: string | null;
  runoff: string[] | null;
  dayReady: string[];
  accusations: Record<string, string>;
  announcement: Announcement | null;
  hunter: { id: string; shot: string | null; done: boolean } | null;
  winner: Team | null;
  timeline: TimelineEntry[] | null; // only revealed at game over
  me: {
    role: Role | null;
    team: Team | null;
    alive: boolean;
    allies: string[];
    canWrite: ChatChannel[];
    canRead: ChatChannel[];
    seerResults: SeerResult[];
    night: MyNightView | null;
  };
}
