import type { Mode } from './protocol.ts';

export const modeNames: Record<Mode, string> = {
  solo: '个人乱斗',
  bomb: '爆破',
  tower: '推塔',
  spy: '卧底',
  freight: '亡命快递',
  duel: '单挑',
  gift: '金币争夺战',
  city: '迁城之战',
};

export const hasShop = (mode: Mode) => mode === 'tower' || mode === 'bomb' || mode === 'freight';
export const canSwapTeam = (mode: Mode) => mode === 'tower' || mode === 'bomb' || mode === 'gift' || mode === 'city';

export function allowsQueue(mode: Mode, casual: boolean) {
  if (mode === 'gift') return !casual;
  return casual ? mode !== 'duel' : mode !== 'spy';
}

export function isMode(value: unknown): value is Mode {
  return typeof value === 'string' && Object.hasOwn(modeNames, value);
}

export function validSize(mode: Mode, size: number) {
  if (mode === 'gift') return size === 4;
  if (mode === 'duel') return size === 2;
  if (mode === 'spy') return Number.isInteger(size) && size >= 5 && size <= 10;
  if (mode === 'freight') return size === 5;
  return size === 3 || size === 5;
}
