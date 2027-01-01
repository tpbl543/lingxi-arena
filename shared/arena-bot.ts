import { angle, clamp, distance, offset, type Battle, type Fighter, type Point } from './battle.ts';
import { basicReach, boltRadius, melee } from './ballistics.ts';
import { fieldRisk, inCombatView } from './combat-movement.ts';
import { CENTER } from './maps.ts';
import { canWalk } from './navigation.ts';
import { basicRange } from './powers.ts';
import { cos, sin } from './simulation/math.ts';
import { sprintScale } from './world.ts';

// 按能实际吃到的收益选补给，给缩圈和敌人先手留余量。单挑没有地面补给。
function supply(b: Battle, f: Fighter, foes: Fighter[]) {
  if (b.mode !== 'solo') return;
  let best: Point | undefined, cost = Infinity;
  for (const item of b.items) {
    const hp = item.kind === 'hp';
    if (hp ? f.hp > f.max - 20 : f.energy > 55) continue;
    const d = distance(f, item);
    if (d > b.ai.loot || !inCombatView(b, f, item) || distance(item, CENTER) + 20 + d * 0.1 > b.radius) continue;
    if (fieldRisk(b, f, item) || foes.some(v => distance(v, item) < d + 24 && b.clearLine(v, item))) continue;
    const detour = !canWalk(b, f, item);
    if (detour && foes.length) continue;
    const score = d + (detour ? 70 : 0) - (hp ? f.max - f.hp : 0);
    if (score < cost) {
      cost = score;
      best = item;
    }
  }
  return best;
}

// 拉近、侧移和后撤之间平滑过渡。短手切入普攻范围，长手尽量把对手留在射程外沿。
function orbit(f: Fighter, foe: Fighter, retreat: boolean) {
  const range = basicRange(f.p);
  const stand = range * (melee(f.p) ? 0.62 : range > basicReach(foe.p) ? 0.86 : 0.78);
  const ideal = retreat ? Math.max(stand, Math.min(380, basicReach(foe.p) + 85)) : stand;
  const close = clamp((distance(f, foe) - ideal) / 75, -1, 1);
  return angle(f, foe) + f.direction * (Math.PI / 2 - close * 1.28);
}

const turns = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];

// 只在原有思考时机判断。路径、上次横移侧和移动意图沿用战局里的字段。
export function arenaMove(b: Battle, f: Fighter, foe: Fighter | null) {
  const d = foe ? distance(f, foe) : Infinity;
  const center = distance(f, CENTER);
  const urgent = b.radius > 0 && center >= b.radius - Math.min(34, b.radius * 0.4);
  const foes = foe ? b.targets(f).filter(v => inCombatView(b, f, v)) : [];
  const others = foes.filter(v => v !== foe && distance(f, v) < basicReach(v.p) + 190);
  const exposed = foe && b.clearLine(f, foe, melee(f.p) ? 0 : boltRadius);
  const crowded = others.some(v => b.clearLine(f, v));
  const hurt = foe && f.hp < f.max * 0.35 && f.hp / f.max < foe.hp / foe.max;
  // 单挑无处吃血，只在能等到恢复或刚受击时短暂避战，避免一直绕墙拖到缩圈。
  const retreat = crowded || !!(hurt && (b.mode === 'solo' || f.regenTime || b.time - (f.lastHurt ?? -10) < 2));
  const loot = !urgent && supply(b, f, foes);
  f.shooting = d <= basicRange(f.p) && (exposed || !retreat);
  f.stuck = (f.mx || f.my) && !f.root && !f.stun && distance(f, f.last) < 4 ? f.stuck + 1 : 0;
  f.last = { x: f.x, y: f.y };
  if (f.stuck >= 2) f.route = null;

  const chase = !retreat && (!exposed || d > basicRange(f.p) + 32);
  const goal = loot || (urgent || !foe ? CENTER : chase ? foe : null);
  const step = goal && b.waypoint(f, goal);
  const dodge = b.evade(f, step || CENTER);
  if (!goal || dodge) f.route = null;
  // 闪避有时已经把角色送到了安全点，不能再掉头走回弹道。
  const target = dodge && distance(f, dodge) > 12 ? dodge : step;
  const risk = fieldRisk(b, f, f);
  const gap = target ? distance(f, target) : Infinity;
  if (gap < 1e-7 && !risk) {
    f.mx = f.my = 0;
    f.sprint = false;
    return;
  }
  const heading = target && gap ? angle(f, target) : foe ? orbit(f, foe, retreat) : f.angle;
  const combat = !urgent && !loot && d <= 460;
  const pace = combat ? b.combatAI.pace : 0.6 + 0.4 * b.ai.rate;
  f.sprint = !f.over && !dodge && (urgent
    ? center > 80 && f.energy > 22
    : !loot && !retreat && d > 550 && center > 450 && f.energy > (f.sprint ? 65 : 90));
  const stride = Math.max(1, b.walkSpeed(f) * pace * (f.think + 1 / 60) * (f.sprint ? sprintScale : 1));
  const travel = risk ? stride : Math.min(stride, gap);

  // 比较到下次思考时的落脚点。危险区内按离边缘的距离选出口，贴墙时允许换到另一侧。
  let best = heading, cost = Infinity, length = travel;
  const waiting = target && !risk && !urgent && !dodge && !crowded;
  // 狭窄处没有安全的整步时先试短步，避免被墙逼进火场又立即折返。
  for (const stepLength of [travel, travel * 0.4]) {
    for (const turn of turns) {
      const delta = turn * f.direction * Math.PI / 6;
      // 安全的狭道内若只剩原路返回，先等封路技能过去，保留攻击与闪避。
      if (waiting && Math.abs(turn) > 3) continue;
      const a = heading + delta;
      const p = offset(f, a, stepLength);
      if (!canWalk(b, f, p)) continue;
      const danger = fieldRisk(b, f, p);
      if (danger && !risk && !urgent) continue;
      let score = 1 - cos(delta);
      // 提前顺着圈边走弧线，避免跨过同一条阈值时在追人和回圈之间反复掉头。
      if (b.radius && !urgent) {
        const edge = distance(p, CENTER) - b.radius + Math.min(145, b.radius * 0.5);
        if (edge > 0) score += edge * edge / (stepLength * 105);
      }
      if (f.mx * cos(a) + f.my * sin(a) < -0.25) {
        if (waiting && b.time < (f.nextTurn ?? 0)) continue;
        score += !urgent && !dodge && b.time < (f.nextTurn ?? 0) ? 1.35 : 0.1;
      }
      score += (danger - risk) * (urgent ? 2 : 12);
      if (!urgent && !dodge && !loot) {
        if (foe && !b.clearLine(foe, p, boltRadius))
          score += retreat ? -1.4 : exposed && d < basicRange(f.p) ? 0.8 : 0;
        for (const v of others) {
          const exposure = basicReach(v.p) + 130 - distance(p, v);
          if (exposure > 0 && b.clearLine(v, p, boltRadius)) score += exposure / 80;
        }
      }
      if (score < cost) {
        best = a;
        cost = score;
        length = stepLength;
        if (!score && !retreat && !risk) break;
      }
    }
    if (cost < Infinity) break;
  }
  if (cost === Infinity) {
    f.mx = f.my = 0;
    f.sprint = false;
    return;
  }
  if (!target && foe && sin(best - angle(f, foe)) * f.direction < -0.5) f.direction *= -1;
  const turning = f.mx * cos(best) + f.my * sin(best) < -0.25;
  if (turning) f.nextTurn = b.time + 0.65;
  // 拐角由 walk 内的 followRoute 按实际步长过渡，只有直线终点需要提前收步。
  const stop = target && f.route === target && best === heading && length === travel ? 1 : length / stride;
  const speed = pace * (combat && turning ? 0.72 : 1) * stop;
  f.mx = cos(best) * speed;
  f.my = sin(best) * speed;
}
