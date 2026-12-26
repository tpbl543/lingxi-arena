import { CAST } from './powers';
import { skinFor } from './skins';
import { modeNames } from './modes';
import type { Mode } from './protocol';

// A ticket becomes active only when the player uses it. A duplicate permanent
// item is kept as a commemorative badge on its receipt.
export type Prize = {
  coins: number;
  diamonds: number;
  fragments: number;
  power: number | null;
  skin: number;
  days: number;
};
export const emptyPrize = (): Prize => ({ coins: 0, diamonds: 0, fragments: 0, power: null, skin: 0, days: 0 });
export type Receipt = Prize & {
  id: number;
  created: number;
  reason: string;
  coinsAfter: number | null;
  diamondsAfter: number | null;
  badge: number;
};
export type Challenge = {
  title: string;
  starts: number;
  ends: number;
  deadline: number;
  mode: Mode | '';
  hero: number | null;
  games: number;
  wins: number;
  gifts: number;
  stock: number;
  prize: Prize;
};
export type EventProgress = Challenge & {
  id: number;
  paused: number;
  remaining: number;
  played: number;
  won: number;
  delivered: number;
  reserved: number;
  claimed: number | null;
};
export type MailPage = {
  now: number;
  messages: Receipt[];
  unread: number;
  more: boolean;
  events: EventProgress[];
};
export const heroName = (power: number) => CAST.find(c => c.p === power)?.alias ?? '';
export function describePrize(p: Prize, badge = false, copies = 1) {
  const skin = p.power == null ? '' : heroName(p.power) + '「' + skinFor(p.power, p.skin)?.name + '」';
  return [
    p.coins && (p.coins * copies) + ' 金币',
    p.diamonds && (p.diamonds * copies) + ' 钻石',
    p.fragments && (p.fragments * copies) + ' 灵犀碎片',
    skin && skin + (badge ? '纪念徽章' : p.days ? p.days + ' 天体验卡' : '永久皮肤') +
      (copies !== 1 ? ' × ' + copies : ''),
  ].filter(Boolean).join('、');
}
export function conditions(c: Challenge) {
  return [
    c.mode && modeNames[c.mode], c.hero != null && heroName(c.hero),
    c.games && '完成 ' + c.games + ' 场', c.wins && '赢得 ' + c.wins + ' 场',
    c.gifts && '送回 ' + c.gifts + ' 枚金币',
  ].filter(Boolean).join(' · ');
}
