import { create } from 'zustand';
import type { Emblem } from '../../shared/types';

export type Tab = 'table' | 'chat' | 'log' | 'role';
export type Tone = 'info' | 'good' | 'danger' | 'gold';
export interface Toast {
  id: number;
  text: string;
  tone: Tone;
}

const load = <T,>(k: string, d: T): T => {
  try {
    const raw = localStorage.getItem(k);
    return raw == null ? d : (JSON.parse(raw) as T);
  } catch {
    return d;
  }
};
const save = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* ignore */
  }
};

interface UIStore {
  muted: boolean;
  parchment: boolean;
  tab: Tab;
  howTo: boolean;
  menu: boolean;
  toasts: Toast[];
  profile: { name: string; emblem: Emblem };
  setMuted(v: boolean): void;
  setParchment(v: boolean): void;
  setTab(t: Tab): void;
  setHowTo(v: boolean): void;
  setMenu(v: boolean): void;
  setProfile(p: { name: string; emblem: Emblem }): void;
  toast(text: string, tone?: Tone): void;
  dismiss(id: number): void;
}

let tid = 0;
export const useUI = create<UIStore>((set, get) => ({
  muted: load('nocturne:muted', true),
  parchment: load('nocturne:parchment', false),
  tab: 'table',
  howTo: false,
  menu: false,
  toasts: [],
  profile: load('nocturne:profile', { name: '', emblem: 'moon' as Emblem }),
  setMuted: (muted) => (save('nocturne:muted', muted), set({ muted })),
  setParchment: (parchment) => (save('nocturne:parchment', parchment), set({ parchment })),
  setTab: (tab) => set({ tab }),
  setHowTo: (howTo) => set({ howTo }),
  setMenu: (menu) => set({ menu }),
  setProfile: (profile) => (save('nocturne:profile', profile), set({ profile })),
  toast(text, tone = 'info') {
    const id = ++tid;
    set({ toasts: [...get().toasts.slice(-3), { id, text, tone }] });
    setTimeout(() => get().dismiss(id), 4200);
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));
