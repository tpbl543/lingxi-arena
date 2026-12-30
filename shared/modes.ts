import type { Mode } from './protocol.ts';

export const modeNames: Record<Mode, string> = {
  solo: '个人乱斗',
  bomb: '爆破',
  tower: '推塔',
  spy: '卧底',
  freight: '亡命快递',
  duel: '单挑',
  gift: '金币争夺战',
  dispatch: '死亡退件',
  city: '迁城之战',
};

export const roundMode = (mode: Mode) => mode === 'bomb' || mode === 'dispatch';
export const hasShop = (mode: Mode) => mode === 'tower' || roundMode(mode) || mode === 'freight';
export const canSwapTeam = (mode: Mode) => mode === 'tower' || roundMode(mode) || mode === 'gift' || mode === 'city';

export const competitiveModes = ['dispatch', 'city', 'freight', 'tower', 'bomb', 'duel'] as const satisfies readonly Mode[];
const casualOnly = ['solo', 'gift', 'spy'] as const satisfies readonly Mode[];
export const allModes = [...competitiveModes, ...casualOnly] as const;
export const casualModes = [...casualOnly, ...competitiveModes.filter(mode => mode !== 'duel' && mode !== 'dispatch')] as const;
export type RankedMode = typeof competitiveModes[number];
export const rankedMode = (mode: unknown): mode is RankedMode => competitiveModes.some(m => m === mode);

export function allowsQueue(mode: Mode, casual: boolean) {
  return casual ? casualModes.some(m => m === mode) : rankedMode(mode);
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
