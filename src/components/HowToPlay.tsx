import { Moon, Sun, Scale, Trophy } from 'lucide-react';
import { ROLES, ROLE_ORDER } from '../../shared/roles';
import { useUI } from '../store/ui';
import { RoleIcon } from './icons/Icons';
import { Modal } from './ui/primitives';

const CYCLE = [
  { icon: Moon, title: 'Night', text: 'Everyone sleeps. Wolves choose a victim; the Seer, Doctor and Witch use their gifts in secret.' },
  { icon: Sun, title: 'Dawn & day', text: 'The town learns who fell. Talk, accuse, defend. Trust no one completely.' },
  { icon: Scale, title: 'The vote', text: 'Tap a player to vote. The most votes goes to the gallows, unless the village chooses to skip.' },
  { icon: Trophy, title: 'Victory', text: 'The village wins when every wolf is gone. Wolves win when they equal or outnumber the rest.' },
];

export function HowToPlay() {
  const open = useUI((s) => s.howTo);
  const setOpen = useUI((s) => s.setHowTo);
  return (
    <Modal open={open} onClose={() => setOpen(false)} title="How to play" wide>
      <p className="font-display text-[19px] leading-snug text-dim italic mb-5">
        A village hides wolves among its own. Each night someone is taken; each day the survivors must decide who to condemn.
      </p>
      <ol className="grid sm:grid-cols-2 gap-3 mb-6">
        {CYCLE.map(({ icon: Icon, title, text }, i) => (
          <li key={title} className="panel p-4 flex gap-3">
            <span className="grid place-items-center size-9 shrink-0 rounded-full border border-accent/40 text-accent">
              <Icon size={16} />
            </span>
            <span>
              <span className="block text-sm font-medium"><span className="text-faint mr-1.5 font-mono">{i + 1}</span>{title}</span>
              <span className="block text-[13px] text-dim leading-relaxed">{text}</span>
            </span>
          </li>
        ))}
      </ol>
      <h3 className="eyebrow mb-3">The roles</h3>
      <ul className="grid sm:grid-cols-2 gap-3">
        {ROLE_ORDER.map((r) => {
          const info = ROLES[r];
          const wolf = info.team === 'wolves';
          return (
            <li key={r} className="panel p-4 flex gap-3.5">
              <span className={wolf ? 'text-danger' : 'text-accent'}>
                <RoleIcon role={r} size={40} />
              </span>
              <span>
                <span className="flex items-baseline gap-2">
                  <span className="font-serif text-[15px]">{info.name}</span>
                  <span className={`text-[11px] ${wolf ? 'text-danger' : 'text-good'}`}>{wolf ? 'Wolves' : 'Village'}</span>
                </span>
                <span className="block text-[13px] text-dim leading-relaxed">{info.description}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 text-xs text-faint">
        Tip: on your phone, hold your role card to peek and let go to hide it. Dead players become ghosts: they see every role and talk only to other ghosts.
      </p>
    </Modal>
  );
}
