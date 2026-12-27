import type { GiftScore } from '../../../shared/gift-score';

export const giftColumns = 'gift_delivered,gift_dropped,gift_carried,gift_points';
export function giftBindings(score?: GiftScore) {
  return [score?.delivered ?? null, score?.dropped ?? null, score?.carried ?? null, score?.points ?? null];
}

// The old participation receipt contains the uncapped delivery count, never the pickup count.
// Read it only for older verified gift matches, via the (player,uuid) key.
export const selectGift = `m.gift_points,m.gift_dropped,m.gift_carried,
  CASE WHEN m.mode='gift' AND m.verified=1 AND m.gift_points IS NULL
    THEN (SELECT j.gifts FROM journeys j WHERE j.player=m.player AND j.uuid=m.uuid)
    ELSE m.gift_delivered END AS gift_delivered`;

export type GiftColumns = {
  gift_delivered: number | null;
  gift_dropped: number | null;
  gift_carried: number | null;
  gift_points: number | null;
};
export function withGift<T extends GiftColumns>(row: T) {
  const { gift_delivered: delivered, gift_dropped: dropped, gift_carried: carried, gift_points: points, ...rest } = row;
  const info: { gift?: GiftScore; legacyDelivered?: number } = {};
  if (delivered !== null) {
    if (points !== null && dropped !== null && carried !== null) info.gift = { delivered, dropped, carried, points };
    else info.legacyDelivered = delivered;
  }
  return { ...rest, ...info };
}
