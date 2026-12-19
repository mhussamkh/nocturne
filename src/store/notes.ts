import { create } from 'zustand';

export type NoteTag = 'suspect' | 'trusted' | null;
export interface Note {
  tag: NoteTag;
  text: string;
}

/** Private notes on other players, kept only in this browser, per table. */
interface NotesStore {
  code: string | null;
  notes: Record<string, Note>;
  bind(code: string): void;
  setTag(id: string, tag: NoteTag): void;
  setText(id: string, text: string): void;
}

const key = (code: string) => `nocturne:notes:${code}`;
const persist = (code: string | null, notes: Record<string, Note>) => {
  if (!code) return;
  try {
    localStorage.setItem(key(code), JSON.stringify(notes));
  } catch {
    /* ignore */
  }
};

export const useNotes = create<NotesStore>((set, get) => ({
  code: null,
  notes: {},
  bind(code) {
    if (get().code === code) return;
    let notes: Record<string, Note> = {};
    try {
      notes = JSON.parse(localStorage.getItem(key(code)) ?? '{}');
    } catch {
      /* ignore */
    }
    set({ code, notes });
  },
  setTag(id, tag) {
    const cur = get().notes[id] ?? { tag: null, text: '' };
    const notes = { ...get().notes, [id]: { ...cur, tag: cur.tag === tag ? null : tag } };
    persist(get().code, notes);
    set({ notes });
  },
  setText(id, text) {
    const cur = get().notes[id] ?? { tag: null, text: '' };
    const notes = { ...get().notes, [id]: { ...cur, text: text.slice(0, 200) } };
    persist(get().code, notes);
    set({ notes });
  },
}));
