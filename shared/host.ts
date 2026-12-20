// GameHost: owns one authoritative GameState, applies commands,
// runs the clock and bots, and notifies listeners on change.
// The same class runs on the Node server and in the browser
// (solo mode), so the networking layer is swappable.
import { stepBots } from './bots';
import { addPlayer, applyCommand, createGame, removePlayer, setConnected, tick, type Ctx, type Result } from './engine';
import type { Command, Emblem, GameState, PlayerView } from './types';
import { viewFor } from './view';

export interface HostOptions {
  clock?: () => number;
  rng?: () => number;
  tickMs?: number;
}

export class GameHost {
  state: GameState;
  private listeners = new Set<(s: GameState) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastVersion = 0;
  private clock: () => number;
  private rng: () => number;
  private tickMs: number;

  constructor(state: GameState, opts: HostOptions = {}) {
    this.state = state;
    this.clock = opts.clock ?? (() => Date.now());
    this.rng = opts.rng ?? Math.random;
    this.tickMs = opts.tickMs ?? 250;
  }

  static create(code: string, host: { id: string; name: string; emblem: Emblem; photo?: string }, opts?: HostOptions) {
    return new GameHost(createGame(code, host, (opts?.clock ?? Date.now)()), opts);
  }

  private ctx(): Ctx {
    return { now: this.clock(), rng: this.rng };
  }

  subscribe(fn: (s: GameState) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emitIfChanged() {
    if (this.state.version === this.lastVersion) return;
    this.lastVersion = this.state.version;
    for (const fn of this.listeners) fn(this.state);
  }

  dispatch(playerId: string, cmd: Command): Result {
    const r = applyCommand(this.state, playerId, cmd, this.ctx());
    this.step(); // let the clock react immediately (e.g. everyone ready)
    return r;
  }

  join(id: string, name: string, emblem: Emblem, photo?: string) {
    const err = addPlayer(this.state, { id, name, emblem, isBot: false, photo }, this.clock());
    this.emitIfChanged();
    return err;
  }

  leave(id: string) {
    removePlayer(this.state, id);
    this.emitIfChanged();
  }

  setConnected(id: string, connected: boolean) {
    setConnected(this.state, id, connected);
    this.emitIfChanged();
  }

  /** One clock step: advance timers, let bots act, then notify. */
  step() {
    const ctx = this.ctx();
    tick(this.state, ctx);
    stepBots(this.state, ctx, (id, cmd) => {
      applyCommand(this.state, id, cmd, ctx);
    });
    tick(this.state, ctx);
    this.emitIfChanged();
  }

  start() {
    if (!this.timer) this.timer = setInterval(() => this.step(), this.tickMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  viewFor(playerId: string): PlayerView {
    return viewFor(this.state, playerId, this.clock());
  }
}
