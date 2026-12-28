import { validGiftScore } from './gift-score';
import { cityRank, validCityScore } from './city-score';
import { isMode } from './modes';
import { supportsMap } from './maps';
import { POWERS } from './powers';
import type { Score } from './accounts';

export type DirectScore = Omit<Score,'won'|'online'> & {
  auto: boolean;
  slot: number;
  ranks: number[];
};

export function validDirect(r: DirectScore | undefined): r is DirectScore {
  const bounded = (v: number, max: number) => Number.isSafeInteger(v) && v >= 0 && v <= max;
  return !!r && typeof r.auto === 'boolean' && typeof r.uuid === 'string' &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(r.uuid) &&
    isMode(r.mode) && validGiftScore(r.mode, r.gift) && r.mode!=='spy' && supportsMap(r.mode,r.arena) && bounded(r.power,POWERS.length-1) &&
    bounded(r.played,8640000000000000) && Array.isArray(r.ranks) &&
    r.ranks.length >= 2 && r.ranks.length <= 10 && r.ranks.every(n=>bounded(n,10)) &&
    bounded(r.slot,r.ranks.length-1) && r.rank === r.ranks[r.slot] &&
    validCityScore(r.mode, r.city) &&
    (!r.city || ([6, 10].includes(r.ranks.length) && cityRank(r.city) === r.rank &&
      r.ranks.every((rank, slot) => rank === (!r.rank ? 0 : (slot + r.slot) % 2 ? 3 - r.rank : r.rank)))) &&
    (r.rank > 0 || r.mode === 'duel' || r.mode === 'city') && bounded(r.mvp,1) && bounded(r.silver ?? 0,1) &&
    [r.kills,r.deaths,r.assists,r.damage,r.siege ?? 0,r.towers ?? 0].every(n=>bounded(n,100000000));
}
