import {
  angle,
  closest,
  distance,
  offset,
  towerFire,
  towerRange,
  minionRange,
  type Battle,
  type Entity,
  type Fighter,
  type Point,
  type Tower,
} from './battle.ts';
import { tryRecoverSkill, trySiegeSkill } from './bot-combat.ts';
import { fieldRisk, inCombatView } from './combat-movement.ts';
import { viewHeight, viewWidth } from './maps.ts';
import { canWalk } from './navigation.ts';
import { objectiveTier, teammateFocus } from './objective-ai.ts';
import { basicDamage, basicRange } from './powers.ts';
import { cos, sin } from './simulation/math.ts';

type Alarm = { tower: Tower; threats: Fighter[]; wave: Entity[]; urgency: number; need: number; rally: boolean };
const inSight = (a: Fighter, v: Point) =>
  Math.abs(a.x - v.x) <= viewWidth / 2 && Math.abs(a.y - v.y) <= viewHeight / 2;
const recent = (b: Battle, u: Tower, id: number) => b.time - (b.structureHits.get(u)?.hits.get(id) ?? -10) < 2.4;

// 塔受击只报告建筑位置。只有队友能看见攻击者时，才能向队友报告目标。
export function guardOrder(b: Battle, f: Fighter) {
  const tier = objectiveTier(b);
  const seen = (a: Fighter, p: Point) => tier >= 2 ? inCombatView(b, a, p) : inSight(a, p);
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
        team.some((a) => seen(a, v) && b.visible(v, a) && b.targetable(v, a)),
    );
    const wave = b.minions.filter(
      (m) =>
        m.hp &&
        m.team !== f.team &&
        (tier < 2
          ? distance(m, tower) < 285 && (distance(m, tower) < minionRange || team.some((a) => seen(a, m)))
          : (tower.core || m.lane == null || m.lane === tower.lane) &&
            distance(m, tower) < towerRange + 36 * tier && team.some((a) => seen(a, m) && !b.concealed(m, a))),
    );
    let hits = 0;
    for (const time of b.structureHits.get(tower)!.hits.values()) if (b.time - time < 2.4) hits++;
    if (!hits && !threats.length && !wave.length) continue;
    const count = Math.max(hits, threats.length);
    const critical = tower.hp < tower.max * 0.35;
    const humans = team.filter((a) => a.human && a.hp > a.max * 0.3 && distance(a, tower) < 330).length;
    // 单独一波兵只派人清线；核心有英雄压进或已经受击时才召回全队。
    const rally = tower.core && (tier < 2 || count > 0);
    const need =
      (rally
        ? team.length
        : Math.min(tier >= 3 ? 3 : 2, Math.max(1, count) + Number(count > 0 && (critical || wave.length >= 2)))) -
      humans;
    if (need > 0)
      alarms.push({
        tower,
        threats,
        wave,
        need,
        rally,
        urgency:
          (rally ? 100 : tower.core ? 8 : 0) + hits * 6 + count * 3 + wave.length + (critical ? 4 : 0) - tower.hp / tower.max,
      });
  }
  alarms.sort((a, c) => c.urgency - a.urgency);
  // 先保证每路有人接，再给受压最重的一路加人。核心失守会立即输掉对局。
  for (let round = 0; round < 3; round++)
    for (const alarm of alarms) {
      if (round >= alarm.need || !available.length) continue;
      const u = alarm.tower;
      if (alarm.rally) return alarm;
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
  const flank = tier < 2 ? f.direction : (f.id >> 1) % 2 ? 1 : -1;
  const guard = { x: u.x + side * (reach > towerRange ? -85 : 90), y: u.y + flank * 52 };
  if (distance(f, u) > 650) return tier < 2 ? guard : avoidTower(b, f, guard);
  const score = (v: Fighter) =>
    distance(v, u) * 0.3 +
    distance(f, v) * 0.4 +
    (v.hp / v.max) * 130 -
    (recent(b, u, v.id) ? 220 : 0) -
    (tier >= 2 && v.windup ? 85 : 0) -
    (tier >= 2 && teammateFocus(b, f, v, 500) ? 125 : 0);
  const targets = threats.filter((v) => b.visible(v, f) && b.targetable(v, f)).sort((a, c) => score(a) - score(c));
  const canHit = (v: Entity) =>
    distance(f, v) <= reach && (tier < 2 || inCombatView(b, f, v)) && b.clearLine(f, v);
  const hero = targets.find(canHit);
  const minion = closest(u, wave.filter(m => canHit(m) && (tier < 2 || !b.concealed(m, f))));
  // 先斩杀拆塔者，或清掉吸引塔火力的前排兵。
  const clear =
    minion && (!hero || (distance(minion, u) < (tier >= 2 ? towerRange : minionRange) &&
      hero.hp > hero.max * 0.3 && !recent(b, u, hero.id) &&
      (tier < 2 || (!hero.windup && !teammateFocus(b, f, hero, 500)))));
  const target = clear ? minion : hero;
  if (target) {
    if (target === hero) f.focus = hero.id;
    b.botAttack(f, target);
    if (tier >= 2 && !hero) trySiegeSkill(b, f, target);
  }
  const enemy = target ?? targets[0] ?? closest(u, wave);
  if (!enemy) return guard;
  const stand = reach - (tier >= 3 ? 31 : 48);
  if (tier >= 2 && !target && threats.length > 1 && !wave.length && distance(enemy, u) > reach + towerRange)
    return guard;
  const point = offset(enemy, angle(enemy, guard), stand);
  if (distance(point, u) > 435) return offset(u, angle(u, point), 435);
  return point;
}

export const canFinish = (f: Fighter, t: Tower) => t.hp <= basicDamage(f.p) * 1.5 && f.hp > f.max * 0.42;
export const screened = (b: Battle, t: Tower) =>
  b.minions.some((m) => m.hp && m.team !== t.team && distance(t, m) < towerRange);

// 只计算已进塔的友军兵。每只兵耗掉最后一次塔击后，英雄还有一轮装填时间离场。
export function coverTime(b: Battle, t: Tower) {
  let shots = 0;
  for (const m of b.minions)
    if (m.hp && m.team !== t.team && distance(t, m) < towerRange)
      shots += Math.ceil(m.hp / towerFire.damage);
  return shots ? Math.max(0, t.reload) + shots * towerFire.interval : 0;
}

// 转线时先绕过当前方向的危险塔，不能因为目标位置安全就沿直线横穿射程。
export function avoidTower(b: Battle, f: Fighter, goal: Point, attack?: Tower) {
  const d = distance(f, goal);
  const next = d > 140 ? offset(f, angle(f, goal), 140) : goal;
  // 已经处在射程内的情况交给前置撤离判断，避免拦住紧急回防。
  const danger = b.towers.find((u) =>
    u.hp && u.team !== f.team && u !== attack && distance(u, next) < towerRange + 18 &&
    distance(u, f) >= towerRange && !screened(b, u));
  if (!danger) return goal;
  const toward = angle(danger, f);
  const left = offset(danger, toward - 0.42, towerRange + 68);
  const right = offset(danger, toward + 0.42, towerRange + 68);
  const cost = (p: Point) => distance(p, goal) + (canWalk(b, f, p) ? 0 : 360) + fieldRisk(b, f, p) * 300;
  return cost(left) <= cost(right) ? left : right;
}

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
      (tier < 2
        ? !screened(b, u)
        : coverTime(b, u) <= Math.max(0, towerRange + 14 - distance(f, u)) / Math.max(1, b.walkSpeed(f))) &&
      (b.locked(u) || !canFinish(f, u)),
  );
  if (!tower && !injured && !f.retreat && hp > 0.24 + tier * 0.03) return false;
  const foes = b
    .targets(f)
    .filter((v) => (tier >= 2 ? inCombatView(b, f, v) : inSight(f, v)) &&
      distance(f, v) <= Math.max(335, basicRange(v.p) + 60) && b.clearLine(f, v));
  const support = b.fighters.filter(
    (a) => a.team === f.team && a !== f && !a.dead && !a.retreat && distance(a, f) < 340 &&
      (tier < 2 || (a.hp > a.max * 0.3 && !a.stun && b.clearLine(a, f))),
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
  if (tier >= 2 && f.retreat && !safe && !tower && !foes.length) tryRecoverSkill(b, f);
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
          (tier >= 2 ? !fieldRisk(b, f, p) : !b.fields.some((z) => z.f.team !== f.team && distance(z, p) < z.r + 20))
          ? [p]
          : [];
      }),
      690,
    );
  // 深入塔后时，沿径向后退可能误入第二座塔。横穿兵线绕到侧翼，再折返己方。
  const sign = f.team ? 1 : -1;
  const bypass =
    (f.retreat || (tier >= 2 && !!tower)) &&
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
  else if (tier >= 2 && peel && !f.retreat) {
    // 被集火先向身后的友军或己方防御塔拉开，避免从交战位置斜穿敌阵回核心。
    const backup = closest(f, [...b.fighters, ...b.towers].filter((a) =>
      a.team === f.team && a !== f && a.hp &&
      (!('id' in a) || (!a.dead && !a.retreat && a.hp > a.max * 0.4)) &&
      (a.x - f.x) * sign > 65 && foes.every(v => distance(v, a) > distance(v, f) + 30)), 750);
    if (backup) goal = backup;
  }
  if (tier >= 2 && !tower && !bypass) goal = avoidTower(b, f, goal);
  const chase = closest(
    f,
    foes.filter((v) => distance(f, v) <= basicRange(f.p)),
  );
  if (chase && tier >= 1) b.botAttack(f, chase);
  else if (tower && tier >= 2 && !b.locked(tower) && distance(f, tower) <= basicRange(f.p) && b.clearLine(f, tower))
    b.botAttack(f, tower);
  if (distance(f, goal) < 29 || (safe && !tower)) {
    f.mx = f.my = 0;
    f.sprint = false;
    return true;
  }
  const step = b.waypoint(f, goal);
  if (tier >= 2 && distance(f, step) < 1e-7) {
    f.mx = f.my = 0;
    f.sprint = false;
    return true;
  }
  const heading = angle(f, step);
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
  if (tier >= 2 && (!inCombatView(b, f, v) || !b.visible(v, f) || !b.targetable(v, f))) return goal;
  const desired = reach - 60 + 8 * tier;
  if (d > desired - 35 && reach <= towerRange) return goal;
  const a = angle(v, f);
  for (const turn of [0, 0.55, -0.55, 1, -1]) {
    const p = offset(v, a + f.direction * turn, desired);
    if (
      b.clearLine(f, p, 18) &&
      b.clearLine(p, v) &&
      !b.towers.some((t) => t.hp && t.team !== f.team && distance(p, t) < towerRange + 18 && !screened(b, t)) &&
      (tier >= 2 ? !fieldRisk(b, f, p) : !b.fields.some((z) => z.f.team !== f.team && distance(z, p) < z.r + 20))
    )
      return tier >= 2 ? avoidTower(b, f, p) : p;
  }
  return goal;
}
