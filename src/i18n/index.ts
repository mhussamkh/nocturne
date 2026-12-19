// ─────────────────────────────────────────────────────────────
// Translations. The UI calls t('key', params); messages from the
// game engine arrive as { key, params } and go through tm().
//
// Placeholders: {name} inserts a value; {x|fmt} formats it first:
//   |roman  → II          (English night/day numbers)
//   |ordF   → الثانية      (Arabic feminine ordinal: ليلة)
//   |ordM   → الثاني       (Arabic masculine ordinal: يوم)
//   |role   → role id → localized role name
//   |list   → ['a','b'] → "a and b" / "a وb"
// Plurals: an entry may be { one, two, few, many, other, zero } and is
// chosen by params.count with the language's plural rules.
// ─────────────────────────────────────────────────────────────
import { createElement, type ReactNode } from 'react';
import { create } from 'zustand';
import type { Msg, Params, Role } from '../../shared/types';
import { ar } from './ar';
import { en } from './en';

export type Lang = 'en' | 'ar';
export type Plural = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Entry = string | Plural;
export type Key = keyof typeof en;
export type Dict = Record<Key, Entry>;

const DICTS: Record<Lang, Dict> = { en, ar };
export const LANGS: { id: Lang; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'ar', label: 'العربية' },
];

function initialLang(): Lang {
  try {
    const saved = localStorage.getItem('nocturne:lang');
    if (saved === 'en' || saved === 'ar') return saved;
  } catch {
    /* storage unavailable */
  }
  return /^ar\b/i.test(navigator.language || '') ? 'ar' : 'en';
}

interface LangStore {
  lang: Lang;
  setLang(l: Lang): void;
}

export const useLang = create<LangStore>((set) => ({
  lang: initialLang(),
  setLang(lang) {
    try {
      localStorage.setItem('nocturne:lang', lang);
    } catch {
      /* ignore */
    }
    // Lets the server render the sign-in page in the same language.
    document.cookie = `nct_lang=${lang}; path=/; max-age=31536000; samesite=lax`;
    set({ lang });
  },
}));

export const dirOf = (l: Lang) => (l === 'ar' ? 'rtl' : 'ltr');

// ── Formatting ──────────────────────────────────────────────
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'];
const ORD_F = ['', 'الأولى', 'الثانية', 'الثالثة', 'الرابعة', 'الخامسة', 'السادسة', 'السابعة', 'الثامنة', 'التاسعة', 'العاشرة'];
const ORD_M = ['', 'الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];

const listFmt: Partial<Record<Lang, Intl.ListFormat>> = {};
const pluralFmt: Partial<Record<Lang, Intl.PluralRules>> = {};

function format(lang: Lang, value: unknown, fmt?: string): string {
  if (value == null) return '';
  switch (fmt) {
    case 'roman':
      return ROMAN[Number(value)] ?? String(value);
    case 'ordF':
      return ORD_F[Number(value)] ?? `رقم ${value}`;
    case 'ordM':
      return ORD_M[Number(value)] ?? `رقم ${value}`;
    case 'role':
      return lookup(lang, `role.${value as Role}.name` as Key, {});
    case 'list': {
      const arr = Array.isArray(value) ? value.map(String) : [String(value)];
      listFmt[lang] ??= new Intl.ListFormat(lang, { style: 'long', type: 'conjunction' });
      return listFmt[lang]!.format(arr);
    }
    default:
      return Array.isArray(value) ? value.join(lang === 'ar' ? '، ' : ', ') : String(value);
  }
}

function lookup(lang: Lang, key: string, params: Params): string {
  const entry: Entry | undefined = (DICTS[lang] as Record<string, Entry>)[key] ?? (DICTS.en as Record<string, Entry>)[key];
  if (entry == null) {
    if (import.meta.env?.DEV) console.warn('Missing translation:', key);
    return key;
  }
  let template: string;
  if (typeof entry === 'string') template = entry;
  else {
    pluralFmt[lang] ??= new Intl.PluralRules(lang);
    const n = Number(params.count ?? 0);
    const rule = pluralFmt[lang]!.select(n);
    template = (n === 0 && entry.zero) || entry[rule] || entry.other;
  }
  return template.replace(/\{(\w+)(?:\|(\w+))?\}/g, (_, name: string, fmt?: string) => format(lang, params[name], fmt));
}

/** Translate a UI key. */
export function translate(lang: Lang, key: Key, params: Params = {}) {
  return lookup(lang, key, params);
}

/** Translate a message that came from the game engine (its key is only known at runtime). */
export function translateMsg(lang: Lang, m: { key?: string; params?: Params; text?: string }) {
  if (m.key) return lookup(lang, m.key, m.params ?? {});
  return m.text ?? '';
}

/**
 * Like t(), but each parameter (except count) is wrapped in a <span className={cls}>,
 * so a name can be highlighted inside a translated sentence whatever the word order.
 */
function rich(lang: Lang, key: Key, params: Params, cls: string): ReactNode[] {
  const names = Object.keys(params).filter((n) => n !== 'count');
  const marked: Params = { ...params };
  names.forEach((n, i) => (marked[n] = `\uE000${i}\uE001`));
  return lookup(lang, key, marked)
    .split(/(\uE000\d+\uE001)/)
    .filter(Boolean)
    .map((part, j) => {
      const m = /^\uE000(\d+)\uE001$/.exec(part);
      return m ? createElement('span', { key: j, className: cls }, String(params[names[Number(m[1])]])) : part;
    });
}

/** Hook: { t, tm, tr, lang, dir, setLang }. Components re-render when the language changes. */
export function useT() {
  const lang = useLang((s) => s.lang);
  const setLang = useLang((s) => s.setLang);
  return {
    lang,
    dir: dirOf(lang),
    setLang,
    t: (key: Key, params?: Params) => lookup(lang, key, params ?? {}),
    tm: (m: Msg | { key?: string; params?: Params; text?: string }) => translateMsg(lang, m),
    tr: (key: Key, params: Params, cls = 'text-ink') => rich(lang, key, params, cls),
  };
}

/** Outside React (stores, transports). */
export const t = (key: Key, params?: Params) => lookup(useLang.getState().lang, key, params ?? {});
