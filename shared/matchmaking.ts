import type { Mode } from './protocol.ts';
import { tierIndex, tiers } from './career.ts';
import { rankedMode } from './modes.ts';

export const rangeStepMs = 2000;
export const fillAfterMs = (tiers.length - 1) * rangeStepMs;
export const searchRadius = (elapsed: number) =>
  Math.max(0, Math.min(tiers.length - 1, Math.floor(elapsed / rangeStepMs)));

// LEVELS is indexed by the game's original IDs, not the menu's display order.
// The objective modes have a full five-tier tactics ladder.
const competitiveLevels = [4, 0, 0, 1, 1, 1, 2] as const;
const objectiveLevels = [4, 0, 1, 1, 2, 2, 3] as const;
// Casual-only modes have no ladder. 新手 is one step below 普通.
export const fixedMatchLevel = (mode: Mode) => rankedMode(mode) ? undefined : 0;
export function competitiveLevel(points: number[], mode?: Mode) {
  if (!points.length) throw Error('Missing players');
  const fixed = mode && fixedMatchLevel(mode);
  if (fixed !== undefined) return fixed;
  const ranks = points.map(tierIndex).sort((a, b) => a - b);
  const mid = Math.floor(ranks.length / 2);
  const median = ranks.length % 2 ? ranks[mid] : Math.floor((ranks[mid - 1] + ranks[mid]) / 2);
  return (mode === 'tower' || mode === 'city' || mode === 'dispatch' ? objectiveLevels : competitiveLevels)[median];
}
