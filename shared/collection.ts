// Read and mutate only the signed-in player's collection through /profile.
export const fragmentTrial = { skin: 2, cost: 5, days: 3 } as const;

export type CollectionCommand =
  | { op: 'sign' | 'makeup' }
  | { op: 'claim'; event: number }
  | { op: 'buy'; power: number; skin: number; currency: 'coins' | 'diamonds' }
  | { op: 'equip'; power: number; skin: number; trait: number }
  | { op: 'trial'; power: number; skin: number; ticket: string }
  | { op: 'fragments'; power: number; request: string };

export type Loadout = { skin: number; trait: number; expires?: number };
export type CollectionPage = import('./rewards').RewardAmounts & {
  now: number;
  dailyCoins: number;
  signed: boolean;
  events: import('./rewards').EventProgress[];
  nextEvent?: number;
  festivalPending: boolean;
  unreadNotifications?: number;
  streak: number;
  canMakeup: boolean;
  milestones: number[];
  owned: { power: number; skin: number }[];
  trials: { power: number; skin: number; expires: number }[];
  tickets: { ticket: string; skin: number; power: number | null; days: number }[];
  loadouts: Record<number, Loadout>;
};
export type EarningDetail = {
  base: number;
  win: number;
  medal: number;
  delivery: number;
  first: number;
  signPercent: number;
  skinPercent: number;
  carryIn: number;
  carryOut: number;
  capped: number;
  dailyCoins: number;
};

export const dailyGold = [5, 8, 10, 12, 15, 20, 30] as const;
export const streakSteps = [
  [3, 3],
  [7, 5],
  [15, 8],
  [30, 10],
  [60, 15],
  [100, 20],
] as const;
export function streakBonus(streak: number) {
  return streakSteps.filter(([days]) => days <= streak).at(-1)?.[1] ?? 0;
}
export const signMilestones = [
  [7, '灵犀碎片 ×1', 0, 1],
  [14, '钻石 ×1', 1, 0],
  [21, '灵犀碎片 ×2', 0, 2],
  [30, '钻石 ×3、连续签到头像框', 3, 0],
  [60, '钻石 ×5、史诗体验卡 3 天', 5, 0],
  [100, '纪念头像「百日同行」', 0, 0],
  [180, '钻石 ×15、称号「风雨投递」', 15, 0],
  [365, '动态称号「一年的回信」', 0, 0],
  [730, '邮戳「两年同行」', 0, 0],
] as const;
