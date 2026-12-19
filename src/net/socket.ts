import { io, type Socket } from 'socket.io-client';
import type { Command, PlayerView } from '../../shared/types';
import { goToSignIn } from '../lib/auth';
import { serverUrl, type ConnStatus, type Profile, type SendResult, type Transport } from './transport';

const KEY = 'nocturne:online';
export interface OnlineSession {
  url: string;
  code: string;
  token: string;
}

export function savedOnlineSession(): OnlineSession | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as OnlineSession) : null;
  } catch {
    return null;
  }
}

type JoinAck = { ok: true; code: string; token: string; playerId: string } | { ok: false; error: string };

/** Online play against the authoritative Node server. */
export class SocketTransport implements Transport {
  readonly kind = 'online' as const;
  private viewers = new Set<(v: PlayerView) => void>();
  private statusers = new Set<(s: ConnStatus) => void>();
  private last: PlayerView | null = null;
  private session: OnlineSession;

  private constructor(private socket: Socket, session: OnlineSession, first: PlayerView | null) {
    this.session = session;
    this.last = first;
    socket.on('view', (v: PlayerView) => {
      this.last = v;
      for (const cb of this.viewers) cb(v);
    });
    socket.on('disconnect', () => this.status('reconnecting'));
    socket.on('connect_error', (err) => err.message === 'unauthorized' && goToSignIn());
    socket.io.on('reconnect', async () => {
      const r = (await socket.emitWithAck('resume', { code: this.session.code, token: this.session.token })) as JoinAck;
      if (r.ok) this.status('live');
      else {
        this.status('closed');
        localStorage.removeItem(KEY);
      }
    });
  }

  private status(s: ConnStatus) {
    for (const cb of this.statusers) cb(s);
  }

  private static async open(event: 'create' | 'join' | 'resume', payload: object, url = serverUrl()) {
    const socket = io(url, { transports: ['websocket', 'polling'], reconnectionDelayMax: 4000, timeout: 6000 });
    await new Promise<void>((resolve, reject) => {
      socket.once('connect', () => resolve());
      socket.once('connect_error', (err) => {
        socket.close();
        if (err.message === 'unauthorized') {
          goToSignIn();
          reject(new Error('Please sign in to play online.'));
        } else reject(new Error('Could not reach the Nocturne server. Is it running?'));
      });
    });
    // The server sends the first view just before it acknowledges the request,
    // so listen before asking, or the table never appears until something changes.
    let first: PlayerView | null = null;
    const early = (v: PlayerView) => (first = v);
    socket.on('view', early);
    let r: JoinAck;
    try {
      r = (await socket.timeout(6000).emitWithAck(event, payload)) as JoinAck;
    } catch {
      socket.close();
      throw new Error('The Nocturne server did not answer. Try again.');
    }
    socket.off('view', early);
    if (!r.ok) {
      socket.close();
      throw new Error(r.error);
    }
    const session = { url, code: r.code, token: r.token };
    localStorage.setItem(KEY, JSON.stringify(session));
    return new SocketTransport(socket, session, first);
  }

  static create(profile: Profile) {
    return SocketTransport.open('create', profile);
  }

  static join(code: string, profile: Profile) {
    return SocketTransport.open('join', { code: code.toUpperCase(), ...profile });
  }

  static resume(s: OnlineSession) {
    return SocketTransport.open('resume', { code: s.code, token: s.token }, s.url);
  }

  async send(cmd: Command): Promise<SendResult> {
    try {
      return (await this.socket.timeout(5000).emitWithAck('cmd', cmd)) as SendResult;
    } catch {
      return { ok: false, error: 'The connection is unsteady. Try again.' };
    }
  }

  onView(cb: (v: PlayerView) => void) {
    this.viewers.add(cb);
    if (this.last) cb(this.last);
    return () => this.viewers.delete(cb);
  }

  onStatus(cb: (s: ConnStatus) => void) {
    this.statusers.add(cb);
    cb(this.socket.connected ? 'live' : 'connecting');
    return () => this.statusers.delete(cb);
  }

  close() {
    this.socket.emit('leave');
    localStorage.removeItem(KEY);
    this.socket.close();
    this.viewers.clear();
  }
}
