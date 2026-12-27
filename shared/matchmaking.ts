import { tierIndex, tiers } from './career.ts';

export const rangeStepMs = 5000;
export const fillAfterMs = (tiers.length - 1) * rangeStepMs;
export const searchRadius = (elapsed: number) =>
  Math.max(0, Math.min(tiers.length - 1, Math.floor(elapsed / rangeStepMs)));

// LEVELS is indexed by the game's original IDs, not the menu's display order.
// Bronze / silver & gold / platinum through master / king. Never use extreme.
const competitiveLevels = [4, 0, 0, 1, 1, 1, 2] as const;
export function competitiveLevel(points: number[]) {
  const ranks = points.map(tierIndex).sort((a, b) => a - b);
  if (!ranks.length) throw Error('Missing competitive players');
  const mid = Math.floor(ranks.length / 2);
  const median = ranks.length % 2 ? ranks[mid] : Math.floor((ranks[mid - 1] + ranks[mid]) / 2);
  return competitiveLevels[median];
}
