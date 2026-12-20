import { create } from 'zustand';
import type { Command, Params, PlayerView } from '../../shared/types';
import { t as tx, translateMsg, useLang, type Lang } from '../i18n';
import { fetchMe } from '../lib/auth';
import { LocalTransport } from '../net/local';
import { SocketTransport, savedOnlineSession } from '../net/socket';
import type { ConnStatus, Profile, SendResult, Transport } from '../net/transport';
import { useUI } from './ui';

interface GameStore {
  transport: Transport | null;
  view: PlayerView | null;
  status: ConnStatus | 'idle';
  busy: boolean;
  error: { key: string; params?: Params } | null;
  /** serverNow - Date.now() at the last view, so timers agree across devices. */
  offset: number;
  playSolo(profile: Profile, lang?: Lang): Promise<void>;
  hostOnline(profile: Profile, lang?: Lang): Promise<void>;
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
          useUI.getState().toast(tx('err.seatLost'), 'danger');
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
      set({ busy: false, error: { key: (e as Error).message } });
    }
  };

  return {
    transport: null,
    view: null,
    status: 'idle',
    busy: false,
    error: null,
    offset: 0,
    async playSolo(profile, lang) {
      // Solo runs in this tab, so take the photo from the signed-in account here.
      const me = profile.usePhoto !== false ? await fetchMe() : null;
      attach(LocalTransport.create(profile, lang, me?.picture));
    },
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
      const tr = get().transport;
      if (!tr) return { ok: false, error: 'err.notConnected' };
      const r = await tr.send(cmd);
      if (!r.ok) useUI.getState().toast(translateMsg(useLang.getState().lang, { key: r.error, params: r.params }), 'danger');
      return r;
    },
    clearError: () => set({ error: null }),
  };
});

/** Current time on the host's clock. */
export const hostNow = () => Date.now() + useGame.getState().offset;
