import { Languages } from 'lucide-react';
import { LANGS, useT } from '../i18n';

/** One tap switches between English and Arabic; the label is always in the other language. */
export function LangSwitch({ compact = false }: { compact?: boolean }) {
  const { lang, setLang, t } = useT();
  const other = LANGS.find((l) => l.id !== lang)!;
  return (
    <button
      type="button"
      onClick={() => setLang(other.id)}
      lang={other.id}
      aria-label={t('ui.switchLang', { lang: other.label })}
      className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-[13px] text-dim hover:text-ink hover:bg-white/5 transition"
    >
      <Languages size={16} />
      {!compact && <span className={other.id === 'ar' ? 'font-sans text-[14px]' : ''}>{other.label}</span>}
    </button>
  );
}
