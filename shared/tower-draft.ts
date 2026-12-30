import type { Config } from './protocol.ts';

type Draft = Pick<Config, 'mode' | 'seats'>;
const ranger = 13,
  summer = 22;
export const towerShooter = (p: number | null | undefined) => p === ranger || p === summer;
export const shooterWarning = '推塔中游侠和夏天不能同队。';

// 换边会一起翻转阵营，席位奇偶关系不变。更换自己的预选不冲突。
export function towerConflict({ mode, seats }: Draft, slot: number, p?: number | null) {
  return (
    mode === 'tower' &&
    towerShooter(p) &&
    seats.some((s, i) => i !== slot && i % 2 === slot % 2 && towerShooter(s?.p) && s?.p !== p)
  );
}

export function openSlot(config: Draft, p?: number | null) {
  const first = config.seats.indexOf(null);
  if (first < 0 || !towerConflict(config, first, p)) return first;
  const other = config.seats.findIndex((s, i) => !s && i % 2 !== first % 2);
  return other < 0 ? first : other;
}

// 先看齐所有真人席位，再预留两名射手。其余补位不再从射手中抽取。
export function towerDraft(
  power: number,
  seats: Config['seats'] | undefined,
  size: number,
  flip: boolean,
  pool?: readonly number[],
) {
  const picks = Array.from({ length: size }, (_, i) => (i ? seats?.[i]?.p : power));
  const first = picks.findIndex(towerShooter);
  const side = first < 0 ? Number(flip) : (first % 2) ^ Number(picks[first] === summer);
  for (const [parity, p] of [
    [side, ranger],
    [1 - side, summer],
  ]) {
    if (picks.includes(p) || (pool && !pool.includes(p))) continue;
    const slot = picks.findIndex((v, i) => v == null && i % 2 === parity);
    if (slot >= 0) picks[slot] = p;
  }
  return picks;
}
