import type { Command, Emblem, Params, PlayerView } from '../../shared/types';

export type ConnStatus = 'connecting' | 'live' | 'reconnecting' | 'closed';
/** `error` is a message key; the UI translates it. */
export type SendResult = { ok: true } | { ok: false; error: string; params?: Params };

export interface Profile {
  name: string;
  emblem: Emblem;
  /** Show the Google photo to other players (online: the server uses the signed-in account's photo). */
  usePhoto?: boolean;
}

/**
 * The only surface the UI talks to. Swap implementations freely:
 * LocalTransport runs the authoritative engine in this tab (solo vs bots);
 * SocketTransport talks to the Node/Socket.io server.
 */
export interface Transport {
  readonly kind: 'local' | 'online';
  send(cmd: Command): Promise<SendResult>;
  onView(cb: (v: PlayerView) => void): () => void;
  onStatus(cb: (s: ConnStatus) => void): () => void;
  /** Leave the table for good (clears any saved session). */
  close(): void;
}

export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export function randomCode() {
  let c = '';
  for (let i = 0; i < 4; i++) c += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return c;
}

export const ONLINE_ENABLED = import.meta.env.VITE_ONLINE !== 'false';
export function serverUrl() {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  // In dev the server runs beside Vite; in production it serves the client itself.
  return import.meta.env.DEV ? `${location.protocol}//${location.hostname}:3001` : location.origin;
}
