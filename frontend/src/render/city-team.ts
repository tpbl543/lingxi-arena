import type { Battle, Fighter } from '../../../shared/battle';
import { TEAM_COLORS } from './brush';

// In city practice the hero palette and equipped name ink can differ from the side.
export function practiceCityColor(game: Battle, player: Fighter) {
  return game.city && !game.online ? TEAM_COLORS[player.team] : undefined;
}
