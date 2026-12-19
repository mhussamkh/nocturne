import { create } from 'zustand';
import type { Command, PlayerView } from '../../shared/types';
import { LocalTransport } from '../net/local';
import { SocketTransport, savedOnlineSession } from '../net/socket';
import type { ConnStatus, Profile, SendResult, Transport } from '../net/transport';
import { useUI } from './ui';

interface GameStore {
  transport: Transport | null;
  view: PlayerView | null;
  status: ConnStatus | 'idle';
  busy: boolean;
  error: string | null;
  /** serverNow - Date.now() at the last view, so timers agree across devices. */
  offset: number;
  playSolo(profile: Profile): void;
  hostOnline(profile: Profile): Promise<void>;
  joinOnline(code: string, profile: Profile): Promise<void>;
  resume(): Promise<boolean>;
  leave(): void;
  send(cmd: Command): Promise<SendResult>;
  clearError(): void;
}

let unsub: (() => void)[] = [];

export const useGame = create<GameStore>((set, get) => {
  const attach = (t: Transport) => {
    unsub.forEach((u) => u());
    unsub = [
      t.onView((view) => set({ view, offset: view.serverNow - Date.now() })),
      t.onStatus((status) => {
        set({ status });
        if (status === 'closed') {
          useUI.getState().toast('Your seat could not be recovered.', 'danger');
          set({ transport: null, view: null, status: 'idle' });
        }
      }),
    ];
    set({ transport: t, error: null, busy: false });
  };

  const run = async (fn: () => Promise<Transport>) => {
    set({ busy: true, error: null });
    try {
      attach(await fn());
    } catch (e) {
      set({ busy: false, error: (e as Error).message });
    }
  };

  return {
    transport: null,
    view: null,
    status: 'idle',
    busy: false,
    error: null,
    offset: 0,
    playSolo: (profile) => attach(LocalTransport.create(profile)),
    hostOnline: (profile) => run(() => SocketTransport.create(profile)),
    joinOnline: (code, profile) => run(() => SocketTransport.join(code, profile)),
    async resume() {
      const local = LocalTransport.restore();
      if (local) {
        attach(local);
        return true;
      }
      const online = savedOnlineSession();
      if (online) {
        try {
          attach(await SocketTransport.resume(online));
          return true;
        } catch {
          localStorage.removeItem('nocturne:online');
        }
      }
      return false;
    },
    leave() {
      get().transport?.close();
      unsub.forEach((u) => u());
      unsub = [];
      set({ transport: null, view: null, status: 'idle' });
    },
    async send(cmd) {
      const t = get().transport;
      if (!t) return { ok: false, error: 'Not connected.' };
      const r = await t.send(cmd);
      if (!r.ok) useUI.getState().toast(r.error, 'danger');
      return r;
    },
    clearError: () => set({ error: null }),
  };
});

/** Current time on the host's clock. */
export const hostNow = () => Date.now() + useGame.getState().offset;
