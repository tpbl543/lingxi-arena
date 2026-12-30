// The immutable batch or challenge specifies the amount. Only a committed
// receipt (alias r) counts, including for challenges with a reserved slot.
export const receiptSources = `
  LEFT JOIN reward_batches b ON b.source=r.source
  LEFT JOIN reward_events e ON e.id=CASE WHEN r.source LIKE 'event/%' THEN substr(r.source,7) END`;
export const receiptCrystals = `coalesce(json_extract(b.payload,'$.prize.crystals'),
  json_extract(e.config,'$.prize.crystals'),0)`;
