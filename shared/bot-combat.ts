import type { Battle, Fighter, Point } from './battle.ts';
import { POWERS } from './powers.ts';
import type { Mode } from './protocol.ts';
import { trySiegeSkill, useCombatSkills } from './bot-skills.ts';
export { tryRecoverSkill, trySiegeSkill, useCombatSkills } from './bot-skills.ts';

// 保持存档编号。单挑和乱斗共用走位参数，其余模式侧重战斗效率。
const profiles = [
  { pace: 0.72, reaction: 0.31, avoid: 0.10, pause: 0.85, offense: 0.10 }, // 新手
  { pace: 0.80, reaction: 0.24, avoid: 0.32, pause: 0.65, offense: 0.60 }, // 普通
  { pace: 0.86, reaction: 0.19, avoid: 0.44, pause: 0.52, offense: 0.85 }, // 困难
  { pace: 0.92, reaction: 0.15, avoid: 0.56, pause: 0.42, offense: 1 }, // 极限
  { pace: 0.65, reaction: 0.40, avoid: 0, pause: 1, offense: 0 }, // 入门
];

export function combatProfile(mode: Mode, level: number) {
  const arena = mode === 'solo' || mode === 'duel';
  const profile = profiles[level];
  return { ...profile, arena, offense: arena ? 0 : profile.offense };
}

// 卧底与快递自行选择交战对象。显式传 null 表示运输车，不另寻玩家替代。
export function tryCombatSkill(b: Battle, f: Fighter, aim: Point, foe?: Fighter | null) {
  if (b.strategy && foe !== undefined) {
    if (foe) return useCombatSkills(b, f, foe);
    const truck = b.freight?.truck;
    return !!truck && f.team !== 2 && trySiegeSkill(b, f, truck);
  }
  const first = Math.floor(b.rng.next('bot') * 3);
  for (let k = 0; k < 3; k++) {
    const i = (first + k) % 3;
    if (f.cd[i] || f.energy < POWERS[f.p].skills[i][2] * (f.awake ? 0.65 : 1)) continue;
    if (b.cast(f, i, aim)) return true;
  }
  return false;
}
