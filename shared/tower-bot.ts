import {
  angle,
  closest,
  distance,
  offset,
  towerRange,
  minionRange,
  type Battle,
  type Entity,
  type Fighter,
  type Point,
  type Tower,
} from './battle.ts';
import { viewHeight, viewWidth } from './maps.ts';
import { objectiveTier } from './objective-ai.ts';
import { basicDamage, basicRange } from './powers.ts';
import { cos, sin } from './simulation/math.ts';

type Alarm = { tower: Tower; threats: Fighter[]; wave: Entity[]; urgency: number; need: number };
const inSight = (a: Fighter, v: Point) =>
  Math.abs(a.x - v.x) <= viewWidth / 2 && Math.abs(a.y - v.y) <= viewHeight / 2;
const recent = (b: Battle, u: Tower, id: number) => b.time - (b.structureHits.get(u)?.hits.get(id) ?? -10) < 2.4;

// 塔受击只报告建筑位置。只有队友能看见攻击者时，才能向队友报告目标。
export function guardOrder(b: Battle, f: Fighter) {
  const tier = objectiveTier(b);
  const team = b.fighters.filter((a) => a.team === f.team && !a.dead);
  const available = team.filter((a) => !a.human && !a.retreat && a.hp > a.max * 0.2);
  if (!available.includes(f)) return;
  const alarms: Alarm[] = [];
  const enemies = b.enemies(f);
  for (const tower of b.towers) {
    if (tower.team !== f.team || !tower.hp || b.locked(tower)) continue;
    const threats = enemies.filter(
      (v) =>
        distance(v, tower) <= Math.max(395 + tier * 27, basicRange(v.p) + 35) &&
        team.some((a) => inSight(a, v) && b.visible(v, a) && b.targetable(v, a)),
    );
    const wave = b.minions.filter(
      (m) =>
        m.hp &&
        m.team !== f.team &&
        distance(m, tower) < 285 &&
        (distance(m, tower) < minionRange || team.some((a) => inSight(a, m))),
    );
    let hits = 0;
    for (const time of b.structureHits.get(tower)!.hits.values()) if (b.time - time < 2.4) hits++;
    if (!hits && !threats.length && !wave.length) continue;
    const count = Math.max(hits, threats.length);
    const critical = tower.hp < tower.max * 0.35;
    const humans = team.filter((a) => a.human && a.hp > a.max * 0.3 && distance(a, tower) < 330).length;
    const need =
      (tower.core
        ? team.length
        : Math.min(tier >= 3 ? 3 : 2, Math.max(1, count) + Number(count > 0 && (critical || wave.length >= 2)))) -
      humans;
    if (need > 0)
      alarms.push({
        tower,
        threats,
        wave,
        need,
        urgency:
          (tower.core ? 100 : 0) + hits * 6 + count * 3 + wave.length + (critical ? 4 : 0) - tower.hp / tower.max,
      });
  }
  alarms.sort((a, c) => c.urgency - a.urgency);
  // 先保证每路有人接，再给受压最重的一路加人。核心失守会立即输掉对局。
  for (let round = 0; round < 3; round++)
    for (const alarm of alarms) {
      if (round >= alarm.need || !available.length) continue;
      const u = alarm.tower;
      if (u.core) return alarm;
      const score = (a: Fighter) =>
        distance(a, u) +
        (1 - a.hp / a.max) * 430 -
        (b.laneFor(a) === u.lane ? 105 : 0) -
        (tier >= 2 ? basicRange(a.p) * 0.45 : 0);
      available.sort((a, c) => score(a) - score(c) || a.id - c.id);
      if (available.shift() === f) return alarm;
    }
}

export function defend(b: Battle, f: Fighter, { tower: u, threats, wave }: Alarm): Point {
  f.farm = null;
  f.nextRotate = 0;
  if (u.lane != null) f.botLane = u.lane;
  const reach = basicRange(f.p);
  const tier = objectiveTier(b);
  const side = f.team ? -1 : 1;
  const guard = { x: u.x + side * (reach > towerRange ? -85 : 90), y: u.y + f.direction * 52 };
  if (distance(f, u) > 650) return guard;
  const score = (v: Fighter) =>
    distance(v, u) * 0.3 +
    distance(f, v) * 0.4 +
    (v.hp / v.max) * 130 -
    (recent(b, u, v.id) ? 220 : 0) -
    (tier >= 2 && v.windup ? 85 : 0);
  const targets = threats.filter((v) => b.visible(v, f) && b.targetable(v, f)).sort((a, c) => score(a) - score(c));
  const canHit = (v: Entity) => distance(f, v) <= reach && b.clearLine(f, v);
  const hero = targets.find(canHit);
  const minion = closest(u, wave.filter(canHit));
  // 先斩杀拆塔者，或清掉吸引塔火力的前排兵。
  const clear =
    minion && (!hero || (distance(minion, u) < minionRange && hero.hp > hero.max * 0.3 && !recent(b, u, hero.id)));
  const target = clear ? minion : hero;
  if (target) {
    if (target === hero) f.focus = hero.id;
    b.botAttack(f, target);
  }
  const enemy = target ?? targets[0] ?? closest(u, wave);
  if (!enemy) return guard;
  const stand = reach - (tier >= 3 ? 31 : 48);
  const point = offset(enemy, angle(enemy, guard), stand);
  if (distance(point, u) > 435) return offset(u, angle(u, point), 435);
  return point;
}

export const canFinish = (f: Fighter, t: Tower) => t.hp <= basicDamage(f.p) * 1.5 && f.hp > f.max * 0.42;
export const screened = (b: Battle, t: Tower) =>
  b.minions.some((m) => m.hp && m.team !== t.team && distance(t, m) < towerRange);

// 短暂拉开与回家补给分开处理。危险时先于进攻技能决策，避免撤退前再突进。
export function withdraw(b: Battle, f: Fighter) {
  const hp = f.hp / f.max;
  const hurt = b.time - (f.lastHurt ?? -10);
  const plan = b.time >= f.nextPlan || hurt < 0.04;
  if (!plan && !f.retreat) return false;
  const tier = objectiveTier(b);
  const injured = hurt < 0.75 + tier * 0.12;
  const tower = b.towers.find(
    (u) =>
      u.team !== f.team &&
      u.hp &&
      distance(f, u) < towerRange + 12 &&
      !screened(b, u) &&
      (b.locked(u) || !canFinish(f, u)),
  );
  if (!tower && !injured && !f.retreat && hp > 0.24 + tier * 0.03) return false;
  const foes = b
    .targets(f)
    .filter((v) => inSight(f, v) && distance(f, v) <= Math.max(335, basicRange(v.p) + 60) && b.clearLine(f, v));
  const support = b.fighters.filter(
    (a) => a.team === f.team && a !== f && !a.dead && !a.retreat && distance(a, f) < 340,
  ).length;
  const pressured = foes.length > support + 1;
  const home = b.core(f.team);
  const safe = distance(f, home) < 135;
  if (f.retreat && (hp >= 0.85 || (!safe && hp >= 0.62 && !injured && !foes.length))) {
    f.retreat = false;
    f.nextPlan = 0;
  }
  if (hp <= 0.24 + tier * 0.03 || (injured && hp < 0.36 + tier * 0.035 + (pressured ? 0.18 : 0))) f.retreat = true;
  const peel = injured && pressured && !safe && hp < 0.72 + tier * 0.06;
  if (!f.retreat && !tower && !peel) return false;
  f.farm = null;
  f.think = 0;
  f.nextPlan = 0;
  f.nextRotate = 0;
  f.shooting = false;
  f.interact = false;
  if (f.stun) return true;
  const pack =
    f.retreat &&
    !safe &&
    closest(
      f,
      b.towers.flatMap((u) => {
        const p = u.pack;
        return u.team === f.team &&
          u.hp &&
          p &&
          !p.cooldown &&
          distance(p, home) < distance(f, home) + 40 &&
          !foes.some((v) => distance(v, p) < Math.min(315, distance(v, f))) &&
          !b.fields.some((z) => z.f.team !== f.team && distance(z, p) < z.r + 20)
          ? [p]
          : [];
      }),
      690,
    );
  // 深入塔后时，沿径向后退可能误入第二座塔。横穿兵线绕到侧翼，再折返己方。
  const sign = f.team ? 1 : -1;
  const bypass =
    f.retreat &&
    b.towers.find(
      (u) =>
        u.team !== f.team &&
        u.hp &&
        (u.x - f.x) * sign > 0 &&
        (u.x - f.x) * sign < towerRange + 120 &&
        Math.abs(u.y - f.y) < towerRange + 55 &&
        !screened(b, u),
    );
  let goal: Point = pack || home;
  if (bypass) {
    const side = Math.sign(f.y - bypass.y) || f.direction;
    goal = { x: f.x + sign * 58, y: bypass.y + side * (towerRange + 105) };
  } else if (tower) goal = offset(tower, angle(tower, f), towerRange + 130);
  const chase = closest(
    f,
    foes.filter((v) => distance(f, v) <= basicRange(f.p)),
  );
  if (chase && tier >= 1) b.botAttack(f, chase);
  if (distance(f, goal) < 29 || (safe && !tower)) {
    f.mx = f.my = 0;
    f.sprint = false;
    return true;
  }
  const heading = angle(f, b.waypoint(f, goal));
  f.mx = cos(heading);
  f.my = sin(heading);
  f.sprint = f.energy > 15;
  if (
    tier >= 2 &&
    injured &&
    !f.dash &&
    !safe &&
    (tower || pressured || hp < 0.3) &&
    distance(f, goal) > 125 &&
    b.clearLine(f, offset(f, heading, 120), 18)
  )
    b.dodge(f, heading);
  return true;
}

// 把射程优势转成站位距离。向侧后方找开阔射线，不为追人走进无兵掩护的敌塔。
export function kite(b: Battle, f: Fighter, v: Fighter, goal: Point) {
  const reach = basicRange(f.p);
  const d = distance(f, v);
  if (reach < 245 || d > reach || !b.clearLine(f, v)) return goal;
  const tier = objectiveTier(b);
  const desired = reach - 60 + 8 * tier;
  if (d > desired - 35 && reach <= towerRange) return goal;
  const a = angle(v, f);
  for (const turn of [0, 0.55, -0.55, 1, -1]) {
    const p = offset(v, a + f.direction * turn, desired);
    if (
      b.clearLine(f, p, 18) &&
      b.clearLine(p, v) &&
      !b.towers.some((t) => t.hp && t.team !== f.team && distance(p, t) < towerRange + 18 && !screened(b, t)) &&
      !b.fields.some((z) => z.f.team !== f.team && distance(z, p) < z.r + 20)
    )
      return p;
  }
  return goal;
}
