import type { Settlement } from './cloud';

export const journeySeconds = 45;

// A completed 1v1 can end before the general participation timer. Check the
// account-oriented result, not the seat order or the local player's rank.
export function completedDuel(
  duel: Settlement['duel'],
  rows: Settlement['rows'],
  details: ReadonlyMap<number, Settlement['details'][number][1]>,
) {
  if (!duel || !duel.result || rows.length !== 2 || details.size !== 2) return false;
  const winner = duel.result === 1 ? duel.a : duel.b;
  return rows.every(([id, row]) => {
    const d = details.get(id);
    const won = id === winner;
    return row.mode === 'duel' && (id === duel.a || id === duel.b) && d && !d.disconnected &&
      d.win === won && row.won === +won && row.rank === (won ? 1 : 2) && (won || row.deaths > 0);
  });
}
