import { rebase } from '../../shared/engine';
import { GameHost } from '../../shared/host';
import type { Command, GameState, PlayerView } from '../../shared/types';
import { randomCode, type ConnStatus, type Profile, type SendResult, type Transport } from './transport';

const KEY = 'nocturne:local';
const YOU = 'you';

type Snapshot = { state: GameState; savedAt: number };

declare global {
  interface Window {
    claude?: { hot?: { snapshot?: (fn: () => unknown) => void; ready?: (fn: (d: unknown) => void) => void; data?: unknown } };
  }
}

function readSnapshot(): Snapshot | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Snapshot) : null;
  } catch {
    return null;
  }
}

/** Seed a snapshot from elsewhere (e.g. the artifact host's hot-reload data). */
export function seedLocalSnapshot(snap: unknown) {
  if (!snap || typeof snap !== 'object' || !('state' in snap)) return;
  try {
    if (!localStorage.getItem(KEY)) localStorage.setItem(KEY, JSON.stringify(snap));
  } catch {
    /* storage unavailable */
  }
  fallbackSnapshot = snap as Snapshot;
}
let fallbackSnapshot: Snapshot | null = null;

/** Solo play: the authoritative engine and the bots run in this tab. */
export class LocalTransport implements Transport {
  readonly kind = 'local' as const;
  private host: GameHost;
  private viewers = new Set<(v: PlayerView) => void>();
  private lastSaved = 0;

  static create(profile: Profile, lang: 'en' | 'ar' = 'en', photo?: string) {
    const host = GameHost.create(randomCode(), { id: YOU, name: profile.name, emblem: profile.emblem, photo });
    host.dispatch(YOU, { type: 'fillBots', total: 7, lang });
    return new LocalTransport(host.state);
  }

  static hasSaved() {
    return !!(readSnapshot() ?? fallbackSnapshot);
  }

  static restore(): LocalTransport | null {
    const snap = readSnapshot() ?? fallbackSnapshot;
    if (!snap?.state?.players?.some((p) => p.id === YOU)) return null;
    rebase(snap.state, Date.now() - snap.savedAt); // the clock paused while you were away
    return new LocalTransport(snap.state);
  }

  private constructor(state: GameState) {
    this.host = new GameHost(state);
    this.host.subscribe(() => {
      const v = this.host.viewFor(YOU);
      for (const cb of this.viewers) cb(v);
      this.save();
    });
    window.claude?.hot?.snapshot?.(() => ({ local: { state: this.host.state, savedAt: Date.now() } }));
    this.host.start();
    this.save(true);
  }

  private save(force = false) {
    const now = Date.now();
    if (!force && now - this.lastSaved < 400) return;
    this.lastSaved = now;
    try {
      localStorage.setItem(KEY, JSON.stringify({ state: this.host.state, savedAt: now }));
    } catch {
      /* private mode or quota: play on without persistence */
    }
  }

  async send(cmd: Command): Promise<SendResult> {
    const r = this.host.dispatch(YOU, cmd);
    this.save(true);
    return r;
  }

  onView(cb: (v: PlayerView) => void) {
    this.viewers.add(cb);
    cb(this.host.viewFor(YOU));
    return () => this.viewers.delete(cb);
  }

  onStatus(cb: (s: ConnStatus) => void) {
    cb('live');
    return () => {};
  }

  close() {
    this.host.stop();
    this.viewers.clear();
    fallbackSnapshot = null;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
}
