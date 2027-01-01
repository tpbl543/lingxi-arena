import { rankedMode, type RankedMode } from './modes';
import type { Mode } from './protocol';
import type { Battle, Fighter } from './battle.ts';

export const rankPoints = { win: 30, loss: -15, gold: 10, silver: 5 } as const;
// The caller verifies the competitive queue and each player's participation.
export function rankedRoster(mode: string, starters: number) {
  return rankedMode(mode) && starters > 0 && (mode !== 'duel' || starters === 2);
}
export function seasonDelta(
  detail: { rated: boolean; win: boolean; disconnected?: true },
  medals: { mvp: number; silver?: number },
) {
  if (!detail.rated || detail.disconnected) return 0;
  const base = detail.win ? rankPoints.win : rankPoints.loss;
  if (medals.mvp && detail.win) return base + rankPoints.gold;
  return base + (medals.silver ? rankPoints.silver : 0);
}

export const accountXP = { competitive: 10, casual: 3, step: 100 } as const;
export function growth(xp: number) {
  return { level: 1 + Math.floor(xp / accountXP.step), progress: xp % accountXP.step };
}
export const thresholds = [0, 10, 25, 45, 70, 100, 140, 190, 250, 320];
for (const [end, step] of [[20,88],[40,190],[60,400],[80,750],[90,1200],[100,2000]])
  while (thresholds.length < end) thresholds.push(thresholds.at(-1)! + step);
export const starXp = thresholds.at(-1)!;
export const milestones = [
  [1, '初识', '角色名片'], [3, '熟练', '专属头像框'], [5, '精通', '击败特效'],
  [7, '大师', '登场动画'], [10, '传说', '动态称号'],
  [20, '特使', '名片镶边'], [40, '信使', '专属表情'], [60, '领航', '头像框星纹'],
  [80, '先驱', '动态名片'], [90, '逐星', '星辉登场预览'], [100, '星辉', '永久星辉皮肤与满级徽章'],
] as const;
export const tiers = ['青铜', '白银', '黄金', '铂金', '钻石', '大师', '灵犀王者'];
export const tierStep = 100;
export const tierIndex = (points: number) => Math.max(0, Math.min(tiers.length - 1, Math.floor(points / tierStep)));
export const tier = (points: number) => tiers[tierIndex(points)];
export const levelOf = (xp: number) => thresholds.filter(t => xp >= t).length;
export const titleOf = (level: number) => milestones.filter(([l]) => level >= l).at(-1)![1];

export type Mastery = { power: number; games: number; wins: number; xp: number; feat: number };
export type Season = { mode?: RankedMode; season: string; points: number; peak: number; games: number };
export type Rival = { name: string; wins: number; losses: number; streak: number; mine?: number; theirs?: number;
  duel?: import('./protocol').DuelScore };
export type Career = {
  looks?: Record<string,import('./festival').Look>;
  income?: {coins:number;diamonds:number;points:number;details?:import('./collection').EarningDetail};
  invites?: { name: string; code: string }[];
  experience: number;
  receipt?: { uuid: string; mode: Mode; gain: number; festivalGifts?: number | null };
  current: Season; seasons: Season[]; heroes: Mastery[]; rivals: Rival[];
  friends: { name: string; points: number; ratings: Partial<Record<RankedMode,number>> }[];
  leaders: (Mastery & { name: string })[];
  last?: { uuid: string; power: number; rated: number; delta: number; played: number; xp: number; feat: number };
};

type Feat = readonly [name: string, description: string, earned: (f: Fighter, v: Fighter, skill: number | undefined, b: Battle) => boolean];
// 标号跟随能力，不依赖角色在选择页的排序、称呼或头像。
export const feats: readonly Feat[] = [
  ['星坠', '用引力核心击败敌人', (_,__,s) => s === 2],
  ['燎原', '用天火击败敌人', (_,__,s) => s === 5],
  ['雷鸣', '用连锁闪电或雷暴击败敌人', (_,__,s) => s === 6 || s === 8],
  ['荆棘王冠', '击败被定身的敌人或用荆棘丛完成击败', (_,v,s) => !!v.root || s === 11],
  ['无影', '用残影连斩击败敌人', (_,__,s) => s === 14],
  ['一击破阵', '用大招的冲锋或震波击败敌人', (_,__,s) => s === 17],
  ['奉还', '同一条命内，6 秒内用返还击败两人', (f,_,s,b) => {
    if (s !== 19 || f.dead) return false;
    const last = f.returnAt;
    f.returnAt = b.time;
    return last !== undefined && b.time - last <= 6;
  }],
  ['以彼之道', '用复制的大招击败原角色', (_,v,s) => s === v.p * 3 + 2],
  ['乘风', '用风弹或风场击败敌人', (_,__,s) => s === 24 || s === 26],
  ['冰封', '用冰系技能击败敌人', (_,__,s) => s !== undefined && s >= 27 && s <= 29],
  ['坚不可摧', '在格挡或反弹期间完成击败', f => !!(f.block || f.counter)],
  ['洞察', '在感知扫描期间完成击败', f => !!f.scan],
  ['生生不息', '在持续恢复期间完成击败', f => !!f.regenTime],
  ['火力网', '用炮台或大招击败敌人', (_,__,s) => s === 40 || s === 41],
  ['移形换影', '用换位或大招击败敌人', (_,__,s) => s === 42 || s === 44],
  ['无声猎手', '用突袭或烟雾区击败敌人', (_,__,s) => s === 45 || s === 47],
  ['时光回响', '用时间系爆发击败敌人', (_,__,s) => s === 49 || s === 50],
  ['暗夜', '击败被定身的敌人', (_,v) => !!v.root],
  ['念力囚笼', '用大招的念力场击败敌人', (_,__,s) => s === 56],
  ['天罗地网', '用拉拽或蛛网区域击败敌人', (_,__,s) => s === 57 || s === 59],
  ['势不可挡', '在狂暴期间完成击败', f => !!f.fury],
  ['寸劲', '用横扫或靠击完成击败', (_,__,s) => s === 64 || s === 65],
  ['穿云', '用穿透箭击败敌人', (_,__,s) => s === 68],
  ['真假难辨', '用分身挡下足以致命的弹道', () => false],
  ['百兽之王', '同时指挥三只召唤物时完成击败', (f,_,__,b) =>
    b.beasts.filter(v => v.owner === f.id && !v.dead && v.expires > b.time).length >= 3],
];

export function onDefeat(b: Battle, f: Fighter, victim: Fighter, skill?: number) {
  if (!f.feat && feats[f.p]?.[2](f, victim, skill, b)) f.feat = true;
}
