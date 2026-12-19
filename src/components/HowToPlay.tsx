import { Moon, Scale, Sun, Trophy } from 'lucide-react';
import { ROLES, ROLE_ORDER } from '../../shared/roles';
import { useT, type Key } from '../i18n';
import { useUI } from '../store/ui';
import { RoleIcon } from './icons/Icons';
import { Modal } from './ui/primitives';

const CYCLE: { icon: typeof Moon; id: 'night' | 'day' | 'vote' | 'win' }[] = [
  { icon: Moon, id: 'night' },
  { icon: Sun, id: 'day' },
  { icon: Scale, id: 'vote' },
  { icon: Trophy, id: 'win' },
];

export function HowToPlay() {
  const open = useUI((s) => s.howTo);
  const setOpen = useUI((s) => s.setHowTo);
  const { t } = useT();
  return (
    <Modal open={open} onClose={() => setOpen(false)} title={t('how.title')} wide>
      <p className="font-display text-[19px] leading-snug text-dim italic mb-5">{t('how.intro')}</p>
      <ol className="grid sm:grid-cols-2 gap-3 mb-6">
        {CYCLE.map(({ icon: Icon, id }, i) => (
          <li key={id} className="panel p-4 flex gap-3">
            <span className="grid place-items-center size-9 shrink-0 rounded-full border border-accent/40 text-accent">
              <Icon size={16} />
            </span>
            <span>
              <span className="block text-sm font-medium"><span className="text-faint me-1.5 font-mono">{i + 1}</span>{t(`how.${id}.title` as Key)}</span>
              <span className="block text-[13px] text-dim leading-relaxed">{t(`how.${id}.text` as Key)}</span>
            </span>
          </li>
        ))}
      </ol>
      <h3 className="eyebrow mb-3">{t('how.roles')}</h3>
      <ul className="grid sm:grid-cols-2 gap-3">
        {ROLE_ORDER.map((r) => {
          const wolf = ROLES[r].team === 'wolves';
          return (
            <li key={r} className="panel p-4 flex gap-3.5">
              <span className={wolf ? 'text-danger' : 'text-accent'}>
                <RoleIcon role={r} size={40} />
              </span>
              <span>
                <span className="flex items-baseline gap-2">
                  <span className="font-serif text-[15px]">{t(`role.${r}.name`)}</span>
                  <span className={`text-[11px] ${wolf ? 'text-danger' : 'text-good'}`}>{wolf ? t('team.wolves') : t('team.village')}</span>
                </span>
                <span className="block text-[13px] text-dim leading-relaxed">{t(`role.${r}.desc`)}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 text-xs text-faint">{t('how.tip')}</p>
    </Modal>
  );
}
