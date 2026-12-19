import { create } from 'zustand';
import type { PlayerView, PublicPlayer } from '../../shared/types';

/** What tapping a player card does right now, for this viewer. */
export type Intent = 'wolf' | 'seer' | 'doctor' | 'poison' | 'accuse' | 'vote' | 'shoot' | null;

interface ActionStore {
  pending: string | null;
  poisonMode: boolean;
  key: string;
  setPending(id: string | null): void;
  setPoisonMode(v: boolean): void;
  sync(key: string): void;
}

/** Local, not-yet-confirmed selections (Seer, Doctor, Witch, Hunter). Reset each phase. */
export const useAction = create<ActionStore>((set, get) => ({
  pending: null,
  poisonMode: false,
  key: '',
  setPending: (pending) => set({ pending }),
  setPoisonMode: (poisonMode) => set({ poisonMode, pending: null }),
  sync: (key) => get().key !== key && set({ key, pending: null, poisonMode: false }),
}));

export function intentFor(view: PlayerView, poisonMode: boolean): Intent {
  const { me, phase } = view;
  if (!me.alive) return phase === 'hunter' && view.hunter?.id === view.you && !view.hunter.done ? 'shoot' : null;
  switch (phase) {
    case 'night':
      if (!me.night) return null;
      if (me.role === 'werewolf') return 'wolf';
      if (me.night.done) return null;
      if (me.role === 'seer') return 'seer';
      if (me.role === 'doctor') return 'doctor';
      if (me.role === 'witch' && poisonMode) return 'poison';
      return null;
    case 'day':
      return 'accuse';
    case 'vote':
    case 'runoff':
      return 'vote';
    default:
      return null;
  }
}

/** null when allowed, otherwise a short reason (used for aria + tooltip). */
export function blockReason(view: PlayerView, intent: Intent, p: PublicPlayer): string | null {
  if (!intent) return 'No action';
  if (!p.alive) return 'Fallen';
  const self = p.id === view.you;
  switch (intent) {
    case 'wolf':
      return self || view.me.allies.includes(p.id) ? 'Packmate' : null;
    case 'seer':
      return self ? 'You' : view.me.seerResults.some((r) => r.target === p.id) ? 'Already seen' : null;
    case 'doctor':
      return view.me.night?.doctorBlocked === p.id ? 'Guarded last night' : null;
    case 'poison':
    case 'accuse':
    case 'shoot':
      return self ? 'You' : null;
    case 'vote':
      if (self) return 'You';
      if (view.runoff && !view.runoff.includes(p.id)) return 'Not on trial';
      return null;
  }
}

export const VERB: Record<Exclude<Intent, null>, string> = {
  wolf: 'Hunt',
  seer: 'Inspect',
  doctor: 'Protect',
  poison: 'Poison',
  accuse: 'Accuse',
  vote: 'Vote for',
  shoot: 'Shoot',
};
