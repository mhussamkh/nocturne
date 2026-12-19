import { AnimatePresence, motion } from 'motion/react';
import { Check, Crosshair, FlaskConical, Ghost, Hourglass, Moon, Scale, Skull, Sparkles, Sun } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { ROLES } from '../../../shared/roles';
import type { PlayerView } from '../../../shared/types';
import { useAction } from '../../lib/actions';
import { useGame } from '../../store/game';
import { RoleIcon } from '../icons/Icons';
import { Button } from '../ui/primitives';

const DREAMS = [
  'You dream of lanterns going out, one by one.',
  'Somewhere a door creaks. You pull the blanket tighter.',
  "The wind carries a sound that isn't quite the wind.",
  'Footsteps on wet cobblestones, then nothing at all.',
  'A dog barks twice in the dark, and then falls silent.',
  'You count your breaths and wait for the bells of morning.',
];

function Shell({ icon, title, children, tone = 'gold' }: { icon: ReactNode; title: string; children?: ReactNode; tone?: 'gold' | 'blood' | 'ghost' }) {
  const c = tone === 'blood' ? 'text-danger border-danger/40' : tone === 'ghost' ? 'text-[#9fb0c8] border-[#9fb0c8]/30' : 'text-accent border-accent/40';
  return (
    <motion.div layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass rounded-2xl p-4 sm:p-5">
      <div className="flex items-start gap-3.5">
        <span className={`grid place-items-center size-11 shrink-0 rounded-full border ${c}`}>{icon}</span>
        <div className="flex-1 min-w-0">
          <h3 className="font-serif text-[15px] leading-tight tracking-wide">{title}</h3>
          <div className="mt-1 text-[13.5px] text-dim leading-relaxed">{children}</div>
        </div>
      </div>
    </motion.div>
  );
}

function Sleep() {
  const [i, setI] = useState(() => Math.floor(Math.random() * DREAMS.length));
  useEffect(() => {
    const id = setInterval(() => setI((x) => (x + 1) % DREAMS.length), 7000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="glass rounded-2xl p-6 text-center overflow-hidden relative">
      <div className="relative mx-auto size-20 mb-3 animate-breathe text-accent">
        <Moon size={52} strokeWidth={1.2} className="absolute inset-0 m-auto" />
        {[0, 1, 2].map((k) => (
          <motion.span key={k} className="absolute font-serif text-accent/70" style={{ left: 54 + k * 8, top: 14 - k * 9, fontSize: 11 + k * 3 }}
            animate={{ opacity: [0, 1, 0], y: [4, -6, -12] }} transition={{ duration: 3, repeat: Infinity, delay: k * 0.8 }}>z</motion.span>
        ))}
      </div>
      <h3 className="font-serif tracking-wide">You sleep</h3>
      <AnimatePresence mode="wait">
        <motion.p key={i} className="font-display italic text-[17px] text-dim mt-1.5 min-h-[2.6em]"
          initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.8 }}>
          {DREAMS[i]}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

export function ActionPanel({ view }: { view: PlayerView }) {
  const send = useGame((s) => s.send);
  const { pending, setPending, poisonMode, setPoisonMode } = useAction();
  const [witchSave, setWitchSave] = useState(false);
  const me = view.me;
  const name = (id: string | null | undefined) => view.players.find((p) => p.id === id)?.name ?? '—';
  const aliveCount = view.players.filter((p) => p.alive).length;
  useEffect(() => setWitchSave(false), [view.round, view.phase]);

  if (view.phase === 'reveal') return <Shell icon={<Sparkles size={18} />} title="The cards are dealt">Study your role in secret. Night falls when everyone is ready.</Shell>;
  if (view.phase === 'dawn') return <Shell icon={<Sun size={18} />} title="Dawn breaks">The village gathers to count its living.</Shell>;
  if (view.phase === 'verdict') return <Shell icon={<Scale size={18} />} title="The verdict">The village has spoken.</Shell>;

  if (view.phase === 'hunter') {
    const h = view.hunter;
    if (h?.id === view.you && !h.done) {
      return (
        <Shell icon={<Crosshair size={18} />} title="Your final shot" tone="blood">
          With your last breath, tap the player you will take with you.
          <div className="flex flex-wrap gap-2 mt-3">
            <Button variant="danger" disabled={!pending} onClick={() => send({ type: 'hunterShot', target: pending })}>
              <Crosshair size={15} /> {pending ? `Shoot ${name(pending)}` : 'Choose a target'}
            </Button>
            <Button variant="subtle" onClick={() => send({ type: 'hunterShot', target: null })}>Lower the rifle</Button>
          </div>
        </Shell>
      );
    }
    return <Shell icon={<Crosshair size={18} />} title="The Hunter takes aim" tone="blood">{name(h?.id)} raises a rifle with a final breath…</Shell>;
  }

  if (!me.alive && view.phase !== 'gameover') {
    return (
      <Shell icon={<Ghost size={18} />} title="You walk beyond the veil" tone="ghost">
        You see every role now. Watch the living, and whisper only with other ghosts.
      </Shell>
    );
  }

  if (view.phase === 'night') {
    const n = me.night;
    if (!n || !me.role) return <Sleep />;
    switch (me.role) {
      case 'werewolf': {
        const entries = Object.entries(n.wolfVotes ?? {});
        return (
          <Shell icon={<RoleIcon role="werewolf" size={24} />} title="Choose your prey" tone="blood">
            Tap a villager. The night ends early once the whole pack agrees.
            {entries.length > 0 && (
              <ul className="mt-2.5 flex flex-wrap gap-1.5">
                {entries.map(([w, t]) => (
                  <li key={w} className="text-[12px] px-2.5 h-7 rounded-full border border-danger/40 grid place-items-center">
                    <span><span className="text-ink">{w === view.you ? 'You' : name(w)}</span> → {name(t)}</span>
                  </li>
                ))}
              </ul>
            )}
            {!me.allies.length && <p className="mt-2 text-xs text-faint">You hunt alone tonight.</p>}
          </Shell>
        );
      }
      case 'seer': {
        const res = me.seerResults.find((r) => r.round === view.round);
        if (n.done && res) {
          return (
            <Shell icon={<RoleIcon role="seer" size={24} />} title="The vision clears">
              <span className="text-ink">{name(res.target)}</span> is{' '}
              <span className={res.evil ? 'text-danger font-medium' : 'text-good font-medium'}>{res.evil ? 'Evil, a Werewolf' : 'Good, of the Village'}</span>.
            </Shell>
          );
        }
        return (
          <Shell icon={<RoleIcon role="seer" size={24} />} title="Look into a soul">
            Tap one living player to learn their nature.
            <div className="mt-3"><Button variant="primary" disabled={!pending} onClick={() => pending && send({ type: 'seer', target: pending }).then(() => setPending(null))}>
              <Check size={15} /> {pending ? `Inspect ${name(pending)}` : 'Choose someone'}
            </Button></div>
          </Shell>
        );
      }
      case 'doctor':
        if (n.done) return <Shell icon={<RoleIcon role="doctor" size={24} />} title="You keep watch">You sit by {name(n.doctorTarget)}'s door until morning.</Shell>;
        return (
          <Shell icon={<RoleIcon role="doctor" size={24} />} title="Whom will you protect?">
            Tap a player to shield them from the wolves tonight.{n.doctorBlocked && <> You cannot guard {name(n.doctorBlocked)} twice in a row.</>}
            <div className="mt-3"><Button variant="primary" disabled={!pending} onClick={() => pending && send({ type: 'doctor', target: pending }).then(() => setPending(null))}>
              <Check size={15} /> {pending ? `Protect ${name(pending)}` : 'Choose someone'}
            </Button></div>
          </Shell>
        );
      case 'witch': {
        const pot = n.witchPotions ?? { save: false, poison: false };
        if (n.done) {
          const c = n.witchChoice;
          const parts = [c?.save && 'You uncork the elixir', c?.poison && `poison is meant for ${name(c.poison)}`].filter(Boolean);
          return <Shell icon={<RoleIcon role="witch" size={24} />} title="Your choice is sealed">{parts.length ? `${parts.join(', and ')}.` : 'Your vials stay stoppered tonight.'}</Shell>;
        }
        return (
          <Shell icon={<RoleIcon role="witch" size={24} />} title="The cauldron simmers">
            {n.wolfTarget ? <>The wolves have marked <span className="text-danger">{name(n.wolfTarget)}</span>.</> : 'The wolves have not chosen yet.'}
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <Button variant={witchSave ? 'primary' : 'ghost'} disabled={!pot.save || !n.wolfTarget} aria-pressed={witchSave} onClick={() => setWitchSave(!witchSave)}>
                <FlaskConical size={15} /> {pot.save ? (witchSave ? 'Elixir ready' : 'Use the elixir') : 'Elixir spent'}
              </Button>
              <Button variant={poisonMode ? 'danger' : 'ghost'} disabled={!pot.poison} aria-pressed={poisonMode} onClick={() => setPoisonMode(!poisonMode)}>
                <Skull size={15} /> {!pot.poison ? 'Poison spent' : poisonMode ? (pending ? `Poison ${name(pending)}` : 'Tap a victim') : 'Use the poison'}
              </Button>
            </div>
            <div className="mt-2 flex gap-2">
              <Button variant="primary" className="flex-1" disabled={poisonMode && !pending}
                onClick={() => send({ type: 'witch', save: witchSave, poison: poisonMode ? pending : null }).then(() => setPoisonMode(false))}>
                <Check size={15} /> {witchSave || (poisonMode && pending) ? 'Seal your choice' : 'Do nothing tonight'}
              </Button>
            </div>
          </Shell>
        );
      }
      default:
        return <Sleep />;
    }
  }

  if (view.phase === 'day') {
    const ready = view.dayReady.includes(view.you);
    return (
      <Shell icon={<Sun size={18} />} title="Discuss and decide">
        Talk it through. Tap a card to point an accusing finger; tap again to withdraw it.
        <div className="mt-3 flex items-center gap-3">
          <Button variant={ready ? 'primary' : 'ghost'} aria-pressed={ready} onClick={() => send({ type: 'dayReady', ready: !ready })}>
            <Hourglass size={15} /> {ready ? 'Ready to vote' : 'Call the vote'}
          </Button>
          <span className="text-xs text-faint tabular">{view.dayReady.length}/{aliveCount} ready</span>
        </div>
      </Shell>
    );
  }

  if (view.phase === 'vote' || view.phase === 'runoff') {
    const skip = view.yourVote === 'skip';
    return (
      <Shell icon={<Scale size={18} />} title={view.phase === 'runoff' ? `Runoff: ${view.runoff?.map(name).join(' or ')}` : 'Cast your vote'} tone="blood">
        {view.yourVote && !skip ? <>You vote to condemn <span className="text-ink">{name(view.yourVote)}</span>. Tap another card to change it.</> : 'Tap a player to vote for their elimination.'}
        <div className="mt-3 flex items-center gap-3">
          <Button variant={skip ? 'primary' : 'ghost'} aria-pressed={skip} onClick={() => send({ type: 'vote', target: 'skip' })}>
            {skip ? 'Skipping' : 'Skip vote'}
          </Button>
          <span className="text-xs text-faint tabular">{view.votedCount}/{aliveCount} voted{view.settings.anonymousVoting && ' · anonymous'}</span>
        </div>
      </Shell>
    );
  }

  if (me.role) return <Shell icon={<RoleIcon role={me.role} size={24} />} title={ROLES[me.role].name}>{ROLES[me.role].tagline}</Shell>;
  return null;
}
