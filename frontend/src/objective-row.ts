import type { Battle, Fighter } from '../../shared/battle';

// Both objective modes put the same five columns in their recap and standings.
// Player names are filled with textContent by showStandings.
export function objectiveRow(mode: 'gift' | 'city', game: Battle, values: readonly (string | number)[], player?: Fighter) {
  const name = player ? '<b></b>' : '<span>选手</span>';
  return '<div class="scoreRow objectiveRow ' + mode + 'Row' + (player === game.me ? ' mine' : '') + '">' + name +
    values.map(v => '<span>' + v + '</span>').join('') + '</div>';
}
