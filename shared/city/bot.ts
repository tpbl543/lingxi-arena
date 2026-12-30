import { focusTarget, objectiveTier, screenTarget } from '../objective-ai.ts';
import { closest, distance, type Battle, type Fighter, type Point } from '../battle.ts';
import { basicRange } from '../powers.ts';
import { hypot } from '../simulation/math.ts';
import { face, L, lanes, mid, midX, north, onBridge, R, west } from './arena.ts';
import {
  carryingCity,
  cityPlaced,
  citySeats,
  cityTarget,
  cityUse,
  cityRules,
  holdFor,
  scoreWait,
  type CityTower,
} from './objectives.ts';
import { escortStep, waypoint } from './route.ts';

// The bank clearance graph uses coordinates relative to the port. Only live
// blocks are passed to it, so broken crates immediately open shorter routes.
const local = (p: Point) => ({ x: p.x - west, y: p.y - north });
function obstacles(b: Battle) {
  return b.blocks.filter((o) => o.hp > 0).map((o) => ({ ...local(o), w: o.w, h: o.h, kind: o.type }));
}

function steer(b: Battle, f: Fighter, target: Point & { lane?: number }, heavy: boolean, lane?: number) {
  const city = b.city!;
  const track = city.players[f.id].lane;
  const bank = Number(f.x > midX);
  if (onBridge(f.x)) {
    f.route = null;
    // A crossing has no junction. Leave by the nearer bank and re-enter
    // through the correct mouth when chasing a tower on the opposite track.
    if (onBridge(target.x) && target.lane != null && target.lane !== track && city.mode !== 2)
      return { x: bank ? 1 : -1, y: 0 };
    const dx = target.x - f.x;
    let y = Math.abs(dx) < 80 ? Math.sign(target.y - f.y) : 0;
    if (city.mode === 2 && Math.abs(f.x - midX) < (R - L) / 6) {
      const exit = target.lane ?? Number(target.y > mid);
      if (exit !== track) y = exit ? 1 : -1;
    }
    return { x: Math.sign(dx), y };
  }
  let goal = target;
  if (onBridge(target.x) || Number(target.x > midX) !== bank) {
    const entrance =
      onBridge(target.x) && target.lane != null
        ? bank && city.mode === 1
          ? 1 - target.lane
          : target.lane
        : (lane ?? Number(f.y > mid));
    goal = { x: bank ? R : L, y: lanes[entrance] };
    if (distance(f, goal) < 36) return { x: bank ? -1 : 1, y: 0 };
  }
  // Fighter.route already belongs to the deterministic checkpoint. Never retain
  // a live tower as its goal, or moving that tower would also move the cache key.
  if (!f.route || b.time >= f.route.until || distance(f, f.route) < 8 || distance(f.route.goal, goal) > 90) {
    const next = waypoint(bank, local(f), local(goal), heavy, obstacles(b));
    f.route = {
      x: next.x + west,
      y: next.y + north,
      goal: { x: goal.x, y: goal.y },
      until: b.time + 0.32,
    };
  }
  return { x: f.route.x - f.x, y: f.route.y - f.y };
}

function move(f: Fighter, dir: Point) {
  const length = hypot(dir.x, dir.y);
  if (!length) return;
  f.mx = dir.x / length;
  f.my = dir.y / length;
}

function aim(b: Battle, f: Fighter, anchor: Point, screen = false) {
  const enemy = closest(
    f,
    b.city!.towers.filter((t) => t.team !== f.team && t.hp > 0 && !t.back && !t.down && b.clearLine(f, t)),
    basicRange(f.p),
  );
  if (enemy && (cityPlaced(enemy) || enemy.hp <= 32)) return enemy;
  const victim = focusTarget(
    b,
    f,
    anchor,
    (v) => b.city!.towers.some((t) => t.carrier === v.id) || b.city!.players[v.id]?.hold > 0,
  );
  if (victim) {
    if (screen) screenTarget(b, f, victim, anchor);
    return victim;
  }
  if (enemy) {
    const carrier = b.fighters[enemy.carrier];
    if (
      carrier &&
      !carrier.dead &&
      !carrier.ghost &&
      carrier.hp < enemy.hp &&
      b.visible(carrier, f) &&
      distance(f, carrier) <= basicRange(f.p) &&
      b.clearLine(f, carrier)
    )
      return carrier;
  }
  return enemy ?? undefined;
}

const post = (t: CityTower) => ({ x: face(t.team, west + 515), y: lanes[t.id % 2] });
const defending = (order: number) => order === 3 || order === 4;
function keepHome(t: CityTower, order: number) {
  return defending(order) && !t.stolen && t.id % 2 === 1;
}
function output(b: Battle, f: Fighter, t: CityTower) {
  const city = b.city!,
    seats = citySeats(t);
  if (t.stolen || objectiveTier(b) < 3 || !onBridge(f.x) || city.mode !== 2) return closest(f, seats)!;
  // At a merging bridge, prefer the exit with fewer visible defenders.
  const cost = (p: Point) => distance(f, p) + b.targets(f).filter((e) => distance(e, p) < 600).length * 640;
  return cost(seats[0]) <= cost(seats[1]) ? seats[0] : seats[1];
}

// Assign the nearest free runner, giving the original lane owner a head start.
// Plans are derived from the current frame and do not outlive a death or change of orders.
function jobs(b: Battle, f: Fighter, order: number) {
  const city = b.city!,
    tier = objectiveTier(b),
    team = f.team;
  const available = b.fighters.filter(
    (a) => a.team === team && !a.human && !a.dead && !a.stun && !carryingCity(b, a),
  );
  const tasks = new Map<number, CityTower>();
  function assign(t: CityTower, home = false) {
    const cost = (a: Fighter) =>
      distance(a, t) -
      (home && a.id >> 1 === t.id % 2 ? 450 : 0) -
      (city.players[a.id].focus === t.id && city.players[a.id].hold > 0 ? 3000 : 0);
    let picked = -1;
    for (let i = 0; i < available.length; i++)
      if (picked < 0 || cost(available[i]) < cost(available[picked])) picked = i;
    if (picked >= 0) tasks.set(available.splice(picked, 1)[0].id, t);
  }
  const live = city.towers.filter((t) => !t.back);
  const ours = live.filter((t) => t.team === team);
  const enemy = live.filter((t) => t.team !== team);
  const danger = enemy.filter((t) => !t.down && (t.stolen || face(team, t.x) < midX + 140));
  const critical = (t: CityTower) =>
    cityPlaced(t) ||
    (tier === 4 && (b.score[1 - team] >= cityRules.goal - 2 || b.timer < 26) && face(team, t.x) < L);
  const urgent = danger.filter(critical).sort((a, z) => scoreWait(a) - a.scoreTime - scoreWait(z) + z.scoreTime);
  if (tier >= 2) for (const t of urgent) assign(t);
  for (const t of ours) if (t.stolen && t.carrier < 0 && !cityPlaced(t)) assign(t);
  const canCatch = (t: CityTower) =>
    available.some((a) => distance(a, t) < cityRules.reach + (t.down - holdFor(t, a)) * b.walkSpeed(a) * 0.85);
  const steal = enemy.filter((t) => t.down > 3 && !t.lock && canCatch(t));
  if (tier >= 3) for (const t of steal) assign(t);
  for (const t of ours) {
    if (t.carrier >= 0 || t.down || cityPlaced(t) || t.stolen) continue;
    const home = post(t);
    if (keepHome(t, order) && distance(t, home) < cityRules.reach) continue;
    const player = b.fighters.find((a) => a.team === team && a.human && !a.dead && a.id >> 1 === t.id % 2);
    if (
      player &&
      !carryingCity(b, player) &&
      distance(player, t) < 360 &&
      b.time - b.roundStart < [8, 6, 4, 3, 2][tier]
    )
      continue;
    assign(t, true);
  }
  if (tier < 3) for (const t of steal) assign(t);
  if (tier >= 2) {
    for (const t of danger) if (!urgent.includes(t) && !(order === 4 && face(team, t.x) > L)) assign(t);
  }
  return { mine: tasks.get(f.id), enemy, ours, danger, urgent };
}

export function cityBot(b: Battle, f: Fighter, dt: number): Fighter | CityTower | undefined {
  const city = b.city!,
    role = f.id >> 1,
    order = city.orders[f.team],
    tier = objectiveTier(b);
  const carried = carryingCity(b, f);
  f.mx = f.my = 0;
  f.sprint = false;
  if (f.stun) {
    cityUse(b, f, false, dt);
    f.interact = false;
    return;
  }
  if (carried) {
    const returning = keepHome(carried, order) && !cityPlaced(carried);
    const destination = returning ? post(carried) : output(b, f, carried);
    const arrived = cityPlaced(carried) || (returning && distance(f, destination) < 70);
    cityUse(b, f, arrived, dt);
    f.interact = false;
    if (!arrived) {
      let lane = !returning && !carried.stolen && (order === 1 || order === 2) ? order - 1 : undefined;
      if (
        lane == null &&
        tier === 4 &&
        !onBridge(f.x) &&
        city.switchAt - b.time <= cityRules.warning &&
        city.next === 1
      ) {
        const exit = Number(destination.y > mid);
        if (Math.abs(f.y - mid) < 360) lane = 1 - exit;
      }
      move(f, steer(b, f, destination, true, lane));
    }
    return aim(b, f, carried);
  }
  const { mine, enemy, ours, danger, urgent } = jobs(b, f, order);
  const candidate = cityTarget(b, f);
  const seat = city.players[f.id];
  const take =
    candidate &&
    (candidate.team === f.team
      ? !cityPlaced(candidate) && candidate === mine
      : (candidate.stolen || candidate.down + seat.hold + 1e-8 >= holdFor(candidate, f)) &&
        (candidate === mine ||
          seat.hold > 0 ||
          !b.fighters.some(
            (v) =>
              v !== f &&
              v.team === f.team &&
              !v.dead &&
              city.players[v.id].focus === candidate.id &&
              city.players[v.id].hold > 0,
          )));
  cityUse(b, f, !!take, dt);
  f.interact = seat.hold > 0;
  if (f.interact) return;
  if (take) {
    f.route = null;
    return aim(b, f, candidate);
  }
  const guard = { x: face(f.team, L - 160), y: lanes[role % 2] };
  const pushing = ours.filter((t) => t.carrier >= 0 || cityPlaced(t));
  const escort = closest(f, pushing);
  const raid = order === 4 && closest(f, enemy);
  const late = tier === 4 && b.timer <= 32;
  const cover = urgent[0] ?? (late && b.score[f.team] > b.score[1 - f.team] ? closest(f, danger) : undefined);
  const target =
    mine ??
    cover ??
    (raid || ((order === 3 || tier < 2) && closest(f, danger)) || escort || closest(f, danger) || guard);
  if (target === escort && distance(f, escort) <= 190) {
    const step = escortStep(local(f), local(escort), f.team, role % 2 === 0, obstacles(b));
    if (step) {
      f.route = null;
      move(f, step);
      return aim(b, f, escort, true);
    }
  }
  if (distance(f, target) > 32) {
    move(f, steer(b, f, target, false));
    f.sprint = distance(f, target) > 340 && f.energy > (tier >= 3 ? 35 : 60);
  }
  return aim(b, f, target, !mine && !onBridge(f.x));
}
