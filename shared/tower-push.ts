import {
  angle,
  clamp,
  closest,
  distance,
  laneHeight,
  lanes,
  offset,
  siegeTime,
  towerRange,
  type Battle,
  type Entity,
  type Fighter,
  type Point,
  type Tower,
} from './battle.ts';
import { trySiegeSkill } from './bot-combat.ts';
import { fieldRisk, inCombatView } from './combat-movement.ts';
import { canWalk } from './navigation.ts';
import { objectiveTier, teammateFocus } from './objective-ai.ts';
import { basicRange } from './powers.ts';
import { avoidTower, canFinish, coverTime, screened } from './tower-bot.ts';

const openingLane = (f: Fighter) => [1, 0, 2, 0, 2][Math.floor(f.id / 2)];
const leadingWave = (b: Battle, t: Tower, lane: number) =>
  closest(t, b.minions.filter(m => m.team !== t.team && m.hp && m.lane === lane));

// 每次轮转从同一组公开建筑、友军位置和己方兵线重算。只让一组人去主攻，其余人保留边线。
function pushOrder(b: Battle, f: Fighter, tier: number) {
  const opening = openingLane(f);
  if (tier < 2) return opening;
  if (b.time >= siegeTime) {
    const remaining = lanes.map(lane => b.towers.reduce(
      (hp, t) => hp + (t.team !== f.team && t.lane === lane ? t.hp : 0), 0,
    ));
    return remaining.indexOf(Math.min(...remaining));
  }
  const team = b.fighters.filter(a => a.team === f.team && !a.dead && (a.human || !a.retreat) && a.hp > a.max * 0.35);
  const shooter = team.find(a => basicRange(a.p) > towerRange);
  let call;
  for (const lane of lanes) {
    const t = b.front(1 - f.team, lane);
    if (!t) continue;
    const wave = leadingWave(b, t, lane);
    const players = team.filter(a => a.human && b.laneFor(a) === lane && distance(a, t) < 1050).length;
    const pressure = wave ? Math.max(0, 1 - distance(wave, t) / 1100) : 0;
    const marksman = shooter && !shooter.human && openingLane(shooter) === lane;
    const score = (t.core ? 20 : 0) + (players ? 9 : 0) + pressure * 6 +
      (marksman ? 2 : 0) + (1 - t.hp / t.max) * 3;
    if (!call || score > call.score) call = { lane, t, players, score };
  }
  if (!call || !call.score) return opening;
  const { t, lane, players } = call;
  if (t.core) return lane;
  const count = (b.size === 5 && (tier >= 3 || t.hp < t.max / 2) ? 3 : 2) - players;
  const cost = (a: Fighter) =>
    distance(a, t) - (openingLane(a) === lane ? 180 : 0) - (a === shooter ? 360 : 0) -
    (a.botLane === lane ? 110 : 0);
  const group = team.filter(a => !a.human).sort((a, c) => cost(a) - cost(c) || a.id - c.id);
  if (group.slice(0, Math.max(0, count)).includes(f)) return lane;
  return opening === lane ? lanes.filter(l => l !== lane)[(f.id >> 1) % 2] : opening;
}

// 进塔前预留靠近、出手和退出射程的时间，短手不会跟着一只残血兵深入。
function timeToSiege(b: Battle, f: Fighter, t: Tower, reach: number) {
  const speed = Math.max(1, b.walkSpeed(f));
  const enter = Math.max(0, distance(f, t) - reach) / speed;
  const leave = Math.max(0, towerRange + 14 - reach) / speed;
  return Math.max(enter, f.attack, f.nextShot - b.time) + b.ai.think + leave;
}

// 优先清掉正和己方兵线交手的小兵。
function waveTarget(b: Battle, f: Fighter, escort: Entity | null, reach: number, coordinated: boolean) {
  const units = b.minions.filter(m =>
    m.team !== f.team && m.hp && distance(f, m) < reach && (!coordinated || (inCombatView(b, f, m) && !b.concealed(m, f))) &&
    b.clearLine(f, m));
  if (coordinated && escort) {
    const front = closest(escort, units, 180);
    if (front) return front;
  }
  return closest(f, units);
}

export function pushLane(b: Battle, f: Fighter, foe: Fighter | null): Point {
  const sign = f.team ? -1 : 1;
  const tier = objectiveTier(b);
  const coordinated = tier >= 2;
  if (coordinated && foe && (!inCombatView(b, f, foe) || !b.visible(foe, f) || !b.targetable(foe, f))) foe = null;
  const rotate = b.time >= f.nextRotate;
  if (rotate) {
    f.nextRotate = b.time + (coordinated ? 2 : 3) + b.rng.next('bot') * 2;
    f.botLane = pushOrder(b, f, tier);
  }
  const lane = b.laneFor(f), target = b.front(1 - f.team, lane);
  if (!target) return f;
  const escort = leadingWave(b, target, lane);
  const committed = coordinated && (target.core || (escort && distance(escort, target) < 1100) ||
    b.fighters.some(a => a !== f && a.team === f.team && !a.dead && (a.human || !a.retreat) && distance(a, target) < 720));
  if (rotate && !committed) {
    const farm = closest(
      f,
      b.camps.filter((u) => u.hp && (u.buff || u.mark == null || u.mark === f.id) &&
        (!coordinated || (inCombatView(b, f, u) && !b.concealed(u, f) &&
          !b.fighters.some(a => a !== f && a.team === f.team && !a.dead && a.farm === u)))),
      720,
    );
    if (
      !foe &&
      farm &&
      b.time < 205 &&
      f.hp > f.max * 0.64 &&
      (f.id >= 6 || (f.id >= 2 && farm.buff))
    )
      f.farm = farm;
  }
  if (f.farm && (!f.farm.hp || foe || f.hp < f.max * 0.39 || b.time > siegeTime ||
      committed || (coordinated && (!inCombatView(b, f, f.farm) || b.concealed(f.farm, f))))) f.farm = null;
  if (f.farm) {
    if (distance(f, f.farm) <= basicRange(f.p) && b.clearLine(f, f.farm)) b.botAttack(f, f.farm);
    if (distance(f, f.farm) < (f.p === 21 ? 90 : 150) && b.clearLine(f, f.farm)) return f;
    return coordinated ? avoidTower(b, f, f.farm) : f.farm;
  }
  const reach = basicRange(f.p);
  const ranged = reach > towerRange;
  const rush = canFinish(f, target);
  const stand = reach - (ranged ? 48 - 5 * b.strategy : 38);
  const canPush = ranged || rush || (coordinated
    ? coverTime(b, target) >= timeToSiege(b, f, target, reach)
    : screened(b, target));
  const d = distance(f, target);
  const unit = waveTarget(b, f, escort, reach, coordinated);
  const ally = coordinated && closest(f, b.fighters.filter(a =>
    a.team === f.team && a !== f && !a.dead && distance(a, target) < 920), 480);
  const focus = coordinated && foe && distance(f, foe) <= reach && b.clearLine(f, foe) &&
    (teammateFocus(b, f, foe, 540) || (ally && distance(ally, foe) < 260 && b.clearLine(ally, foe)));
  const exposed = focus || (foe && distance(f, foe) < Math.min(250, reach) && b.clearLine(f, foe));
  if (canPush && d <= reach && !b.locked(target) && b.clearLine(f, target) && (!exposed || rush)) {
    b.botAttack(f, target);
    if (f.p === 20 && d < 175 && f.energy >= 40 && !f.fury) b.cast(f, 2, target);
    if (coordinated) trySiegeSkill(b, f, target);
  } else if (foe && focus) {
    f.focus = foe.id;
    b.botAttack(f, foe);
  } else if (unit && !exposed) {
    b.botAttack(f, unit);
    if (coordinated) trySiegeSkill(b, f, unit);
  } else if (coordinated && !foe && !b.locked(target)) trySiegeSkill(b, f, target);
  if (ranged && d <= reach && b.clearLine(f, target)) return offset(target, angle(target, f), stand);
  if (foe && reach < 245 && distance(foe, target) > towerRange + reach && distance(f, foe) < 275) {
    const approach = offset(foe, angle(foe, f), stand);
    return coordinated ? avoidTower(b, f, approach) : approach;
  }
  if (!canPush && d < towerRange + 38) return offset(target, angle(target, f), towerRange + 77);
  if (target.core && (!coordinated ? canPush : Math.abs(target.x - f.x) < 645))
    return offset(target, angle(target, f), canPush ? stand : towerRange + 60);
  let x = target.x - sign * (canPush ? stand : towerRange + 60);
  if (!canPush && escort && sign * (x - escort.x) > 0 && (sign * (escort.x - f.x) > 0 ||
      (coordinated && distance(escort, target) < 720 && !ally)))
    x = escort.x - sign * 40;
  const next = f.x + clamp(x - f.x, -215, 215);
  const goal = { x: next, y: laneHeight(b.map, lane, next) };
  if (!coordinated) return goal;
  if (ally && distance(f, ally) < 275) {
    const wing = { x: next, y: goal.y + (f.id < ally.id ? -68 : 68) };
    if (canWalk(b, f, wing) && !fieldRisk(b, f, wing) && b.clearLine(wing, target, 6)) goal.y = wing.y;
  }
  return avoidTower(b, f, goal, canPush ? target : undefined);
}
