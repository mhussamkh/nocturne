import type { ChatChannel, GameState, Player } from './types';

/** A dead player sees through the veil, except a Hunter still holding their last shot. */
export function isGhost(s: GameState, p: Player) {
  return !p.alive && !(s.hunter && s.hunter.id === p.id && !s.hunter.done);
}

/** Which channels a player may write to right now. */
export function writableChannels(s: GameState, p: Player | undefined): ChatChannel[] {
  if (!p) return [];
  if (s.phase === 'lobby' || s.phase === 'gameover') return ['village'];
  if (!p.alive) return isGhost(s, p) ? ['ghost'] : [];
  const out: ChatChannel[] = [];
  if (s.phase !== 'night' && s.phase !== 'reveal') out.push('village');
  if (p.role === 'werewolf') out.push('wolves');
  return out;
}

/** Which channels a player may read. Ghosts and the game-over table see everything. */
export function readableChannels(s: GameState, p: Player | undefined): ChatChannel[] {
  if (!p) return ['village'];
  if (s.phase === 'lobby') return ['village'];
  if (s.phase === 'gameover' || isGhost(s, p)) return ['village', 'wolves', 'ghost'];
  if (!p.alive) return ['village'];
  return p.role === 'werewolf' ? ['village', 'wolves'] : ['village'];
}

/** Whether `viewer` is entitled to learn `target`'s role. */
export function canSeeRole(s: GameState, viewer: Player | undefined, target: Player): boolean {
  if (!target.role) return false;
  if (viewer?.id === target.id) return true;
  if (s.phase === 'gameover') return true;
  if (viewer && isGhost(s, viewer) && s.phase !== 'lobby') return true; // ghosts see all
  if (viewer?.role === 'werewolf' && target.role === 'werewolf') return true;
  if (!target.alive && s.settings.revealOnDeath) return true;
  return false;
}
