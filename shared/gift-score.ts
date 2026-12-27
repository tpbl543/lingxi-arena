import type { Battle, Fighter } from './battle';

// One pickup is one coin, even when the coin is worth five points or scored in double time.
// A dropped coin counts again when picked up. Each pickup ends in exactly one of these buckets.
export type GiftScore = { delivered: number; dropped: number; carried: number; points: number };
export const pickedCoins = (s: GiftScore) => s.delivered + s.dropped + s.carried;

export function giftScore(game: Battle, f: Fighter): GiftScore {
  return {
    delivered: f.delivered ?? 0,
    dropped: game.giftDrops?.[f.id] ?? 0,
    carried: game.gifts!.counts[f.id],
    points: f.objectives,
  };
}

// Older queued results may have no breakdown. Never interpret a missing breakdown as zero.
export function validGiftScore(mode: string, score: GiftScore | undefined) {
  if (score === undefined) return true;
  if (mode !== 'gift' || !score || typeof score !== 'object' || Array.isArray(score)) return false;
  const { delivered, dropped, carried, points } = score;
  return [delivered, dropped, carried, points].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 100000000)
    && points >= delivered && points <= 10 * delivered;
}
