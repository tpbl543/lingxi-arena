import type { Battle, Fighter, Point } from './battle.ts';
import { CENTER, WORLD } from './maps.ts';
import { POWERS } from './powers.ts';
import type { Mode } from './protocol.ts';
import { hypot } from './simulation/math.ts';
import { walkRadius } from './world.ts';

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

// 每次决策重新检查当前可见目标，不保留跨步的敌人位置或换位计划。
export function stormSwap(b: Battle, f: Fighter, foe: Fighter | null | undefined) {
  if (f.p !== 14 || !b.combatAI.arena || b.strategy < 1 || !b.radius) return false;
  const x = f.x - CENTER.x, y = f.y - CENTER.y;
  const r = hypot(x, y), gap = b.radius - r;
  if (!r || gap > 150) return false;
  if (!foe || f.cd[0] || f.over || f.windup || f.stun || f.blind ||
      f.energy < POWERS[f.p].skills[0][2] || b.time < f.nextSkill || foe.beast || foe.ghost ||
      hypot(foe.x - CENTER.x, foe.y - CENTER.y) > b.radius - 55) {
    if (gap >= 0) return false;
    // 对手隐身、也出圈或无法施法，立即跑回去，不再尝试普通换位。
    const step = b.waypoint(f, CENTER);
    const length = hypot(step.x - f.x, step.y - f.y) || 1;
    f.mx = (step.x - f.x) / length;
    f.my = (step.y - f.y) / length;
    if (!foe) f.shooting = false;
    f.sprint = false;
    return true;
  }

  // 先留出对手回跑的距离，再用原 Q 的选敌和消耗规则换回。危险时提前脱身。
  const danger = f.hp < f.max * 0.4 || f.root || f.slow ||
    b.fields.some(z => z.f.team !== f.team && hypot(f.x - z.x, f.y - z.y) < z.r + 20);
  const depth = 55;
  const end = { x: CENTER.x + x / r * (b.radius + depth), y: CENTER.y + y / r * (b.radius + depth) };
  const canWalk = !danger && end.x >= 20 && end.x <= WORLD - 20 && end.y >= 20 && end.y <= WORLD - 20 &&
    hypot(end.x - foe.x, end.y - foe.y) < 530 && b.clearLine(f, end, walkRadius);
  if (gap <= -depth || !canWalk) {
    if (gap >= 0 || b.aimInfo(f, foe).target !== foe || !b.cast(f, 0, foe)) return false;
    f.mx = f.my = 0;
    f.shooting = f.sprint = false;
    f.nextSkill = b.time + 0.5 / b.ai.rate;
    return true;
  }
  f.mx = x / r;
  f.my = y / r;
  f.sprint = false;
  return true;
}

// 卧底与快递已自行选择合法目标。只在能量足够且技能可用时尝试，失败不浪费整轮出手机会。
export function tryCombatSkill(b: Battle, f: Fighter, aim: Point) {
  const first = Math.floor(b.rng.next('bot') * 3);
  for (let k = 0; k < 3; k++) {
    const i = (first + k) % 3;
    if (f.cd[i] || f.energy < POWERS[f.p].skills[i][2] * (f.awake ? 0.65 : 1)) continue;
    if (b.cast(f, i, aim)) return true;
  }
  return false;
}
