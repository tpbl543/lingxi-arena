import { focusTarget, objectiveTier, screenTarget } from '../objective-ai.ts';
import { closest, distance, type Battle, type Entity, type Fighter, type Point } from '../battle.ts';
import { basicRange } from '../powers.ts';
import { trace } from '../ballistics.ts';
import { inTeamView } from '../combat-movement.ts';
import { hypot } from '../simulation/math.ts';
import { face, L, lanes, mid, midX, north, onBridge, R, rail, west } from './arena.ts';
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
import { bridgeStep, entrance, escortStep, waypoint } from './route.ts';
import { blocks, clear, moveRadius } from './map.ts';

// The bank clearance graph uses coordinates relative to the port. Only live
// blocks are passed to it, so broken crates immediately open shorter routes.
const local = (p: Point) => ({ x: p.x - west, y: p.y - north });
function obstacles(b: Battle, x?: number) {
  return b.blocks.filter((o) => o.hp > 0 && (x == null || Math.abs(o.x - x) < o.w / 2 + 200))
    .map((o) => ({ ...local(o), w: o.w, h: o.h }));
}

type Destination = Point & { lane?: number };
const mouth = (bank: number, lane: number) => ({ x: bank ? R : L, y: lanes[lane] });
const bankLane = (bank: number, mode: number, track: number) => bank && mode === 1 ? 1 - track : track;

// Crossing bridges overlap on screen but have no junction. The merging bridge
// lets a runner change tracks only on the shared middle third.
function approach(bank: number, mode: number, from: Point, to: Destination) {
  if (onBridge(to.x) && to.lane != null) {
    if (mode === 2 && face(bank, to.x) > midX - (R - L) / 6) return Number(from.y > mid);
    return bankLane(bank, mode, to.lane);
  }
  if (mode === 2) return Number(from.y > mid);
  const cost = (lane: number) =>
    distance(from, mouth(bank, lane)) + distance(to, mouth(1 - bank, bankLane(1, mode, lane)));
  return Number(cost(1) < cost(0));
}

function travel(b: Battle, f: Fighter, t: CityTower) {
  const city = b.city!, track = city.players[f.id].lane, bank = Number(f.x > midX);
  if (onBridge(f.x) && onBridge(t.x)) {
    if (track === t.lane) return Math.abs(f.x - t.x);
    const near = Math.min(f.x + t.x - 2 * L, 2 * R - f.x - t.x);
    if (city.mode !== 2) return near + lanes[1] - lanes[0];
    return Math.max(Math.abs(f.x - t.x), 2 * (R - L) / 3 - near);
  }
  if (onBridge(f.x)) {
    const end = Number(t.x > midX);
    const lane = city.mode === 2 && face(end, f.x) > midX - (R - L) / 6 ? Number(t.y > mid) : bankLane(end, city.mode, track);
    const exit = mouth(end, lane);
    return Math.abs(exit.x - f.x) + distance(exit, t);
  }
  if (!onBridge(t.x) && Number(t.x > midX) === bank) return distance(f, t);
  const lane = approach(bank, city.mode, f, t);
  const start = mouth(bank, lane);
  if (onBridge(t.x)) return distance(f, start) + Math.abs(start.x - t.x);
  const exit = city.mode === 2 ? Number(t.y > mid) : bankLane(1, city.mode, lane);
  return distance(f, start) + R - L + distance(t, mouth(1 - bank, exit));
}

function nearestTrack(mode: number, p: Point) {
  return Number(Math.abs(p.y - rail(mode, 1, p.x)) < Math.abs(p.y - rail(mode, 0, p.x)));
}

// Summons use the same bridge and canal clearance but have no player seat.
export function cityWaypoint(b: Battle, f: Fighter, goal: Point): Point {
  const target = onBridge(goal.x) ? { ...goal, lane: nearestTrack(b.city!.mode, goal) } : goal;
  const step = steer(b, f, target, false);
  return { x: f.x + step.x, y: f.y + step.y };
}

function steer(b: Battle, f: Fighter, target: Destination, heavy: boolean, lane?: number) {
  const city = b.city!;
  const track = city.players[f.id]?.lane ?? f.cityLane ?? nearestTrack(city.mode, f);
  const bank = Number(f.x > midX);
  if (onBridge(f.x)) {
    f.route = null;
    return bridgeStep(local(f), track, { ...local(target), lane: target.lane }, city.mode, heavy, obstacles(b, f.x));
  }
  let goal = target;
  if (onBridge(target.x) || Number(target.x > midX) !== bank) {
    const enter = lane ?? approach(bank, city.mode, f, target);
    goal = mouth(bank, enter);
    if (b.blocks.some((o) => o.type === 'ice' && o.hp > 0 && Math.abs(o.x - goal.x) < o.w / 2 + moveRadius(heavy))) {
      const p = entrance(bank, enter, heavy, obstacles(b));
      goal = { x: p.x + west, y: p.y + north };
    }
    if (distance(f, goal) < 6) return { x: bank ? -1 : 1, y: 0 };
  }
  // Fighter.route already belongs to the deterministic checkpoint. Never retain
  // a live tower as its goal, or moving that tower would also move the cache key.
  if (!f.route || b.time >= f.route.until || distance(f.route.goal, goal) > 90 ||
      (distance(f, f.route) < 8 && distance(f, f.route) > 0) ||
      !b.clearLine(f, f.route, moveRadius(heavy) - 1e-7)) {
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
    if (screen && !onBridge(f.x)) {
      const { mx, my, sprint } = f;
      if (screenTarget(b, f, victim, anchor)) {
        // A clear shot over the canal does not make a walkable sidestep.
        const to = { x: f.x + f.mx * 74, y: f.y + f.my * 74 };
        if (onBridge(to.x) || !clear(local(f), local(to), blocks(false), moveRadius(false)))
          Object.assign(f, { mx, my, sprint });
      }
    }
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
  if (enemy) return enemy;
  // A vertical ice wall can span the full usable width of a sloping bridge.
  // If the path is blocked, use ordinary attacks while trying to pass it.
  if (objectiveTier(b) >= 2 && !f.blind && !f.interact) {
    for (const wall of b.blocks) {
      if (wall.type !== 'ice' || !wall.hp) continue;
      const d = distance(f, wall);
      if (!d || d > basicRange(f.p) + Math.max(wall.w, wall.h)) continue;
      const dx = (wall.x - f.x) / d, dy = (wall.y - f.y) / d;
      const city = b.city!;
      const across = onBridge(f.x) && Math.abs(wall.x - f.x) < 165 &&
        Math.abs(wall.y - rail(city.mode, city.players[f.id].lane, wall.x)) < wall.h / 2 + moveRadius(true);
      if (across ? f.mx * (wall.x - f.x) < -40 : (d > 120 || dx * f.mx + dy * f.my <= 0)) continue;
      if (trace(b.blocks, f, dx, dy, basicRange(f.p)).wall === wall) return wall;
    }
  }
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
  const visible = b.targets(f).filter((v) => inTeamView(b, f, v));
  const cost = (p: Point) => distance(f, p) + visible.filter((e) => distance(e, p) < 600).length * 640;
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
  const tasks = new Map<number, CityTower>(), escorts = new Map<number, CityTower>();
  const live = city.towers.filter((t) => !t.back);
  const ours = live.filter((t) => t.team === team);
  const enemy = live.filter((t) => t.team !== team);
  const danger = enemy.filter((t) => !t.down && (t.stolen || face(team, t.x) < midX + 140));
  const critical = (t: CityTower) =>
    cityPlaced(t) ||
    (tier === 4 && (b.score[1 - team] >= cityRules.goal - 2 || b.timer < 26) && face(team, t.x) < L);
  const urgent = danger.filter(critical).sort((a, z) => scoreWait(a) - a.scoreTime - scoreWait(z) + z.scoreTime);
  // A teammate already holding the interaction owns that job, including when
  // the remaining shutdown window is shorter than a fresh capture would need.
  const claimed = new Set<number>();
  if (tier >= 2) for (const a of b.fighters) {
    const seat = city.players[a.id];
    if (a.team !== team || a.dead || a.stun || !seat.hold || claimed.has(seat.focus)) continue;
    const t = enemy.find((t) => t.id === seat.focus && (t.down || t.stolen));
    if (!t) continue;
    claimed.add(t.id);
    const index = available.indexOf(a);
    if (index >= 0) tasks.set(available.splice(index, 1)[0].id, t);
  }
  const holding = enemy.filter((t) => claimed.has(t.id));
  function assign(t: CityTower, job: 'defend' | 'home' | 'steal' | 'escort' | 'assist' = 'defend') {
    if (job !== 'assist' && claimed.has(t.id)) return;
    let picked = -1, best = Infinity;
    for (const [i, a] of available.entries()) {
      const d = tier >= 2 ? travel(b, a, t) : distance(a, t);
      if (job === 'assist' && d > 440) continue;
      if (job === 'steal' && d > cityRules.reach + (t.down - holdFor(t, a)) * b.walkSpeed(a) * 0.85) continue;
      const cost = d - (job === 'home' && a.id >> 1 === t.id % 2 ? 450 : 0) -
        (city.players[a.id].focus === t.id && city.players[a.id].hold > 0 ? 3000 : 0);
      if (cost < best) {
        picked = i;
        best = cost;
      }
    }
    if (picked >= 0) {
      (job === 'escort' || job === 'assist' ? escorts : tasks).set(available.splice(picked, 1)[0].id, t);
      claimed.add(t.id);
    }
  }
  if (tier >= 2) {
    for (const t of urgent) assign(t);
    for (const t of danger) if (t.stolen || face(team, t.x) < L) assign(t);
  }
  for (const t of ours) if (t.stolen && t.carrier < 0 && !cityPlaced(t)) assign(t);
  const steal = enemy.filter((t) => t.down >= 3 && !t.lock);
  if (tier >= 2) for (const t of steal)
    if (tier >= 3 || available.some((a) => distance(a, t) <= cityRules.reach)) assign(t, 'steal');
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
    assign(t, 'home');
  }
  if (tier < 3) for (const t of steal) assign(t, 'steal');
  const pushing = ours.filter((t) => t.carrier >= 0 || cityPlaced(t));
  if (tier >= 2) {
    for (const t of danger) if (order !== 4 || face(team, t.x) <= L) assign(t);
    // A nearby helper can shield a capture or take over if it is interrupted.
    if (!urgent.length) for (const t of holding) assign(t, 'assist');
    // Cover both pushes before doubling up on the nearest carrier.
    if (order !== 4 && !urgent.length) {
      for (const t of pushing) if (b.fighters[t.carrier]?.human) assign(t, 'escort');
      for (const t of pushing) assign(t, 'escort');
    }
  }
  return { mine: tasks.get(f.id), escort: escorts.get(f.id) ?? closest(f, pushing), enemy, danger, urgent };
}

export function cityBot(b: Battle, f: Fighter, dt: number): Entity | undefined {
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
  const { mine, enemy, escort, danger, urgent } = jobs(b, f, order);
  const candidate = cityTarget(b, f);
  const seat = city.players[f.id];
  const take =
    candidate &&
    (candidate.team === f.team
      ? !cityPlaced(candidate) && candidate === mine
      : (candidate.stolen || candidate.down + seat.hold + 1e-8 >= holdFor(candidate, f)) &&
        (candidate === mine ||
          (tier < 2 && !b.fighters.some(
            (v) =>
              v !== f &&
              v.team === f.team &&
              !v.dead &&
              city.players[v.id].focus === candidate.id &&
              city.players[v.id].hold > 0,
          ))));
  cityUse(b, f, !!take, dt);
  f.interact = seat.hold > 0;
  if (f.interact) {
    // Stay inside the interaction radius despite knockback or a moving
    // carrier. Keep following the tower's public position without releasing F.
    if (tier >= 2 && candidate && distance(f, candidate) > cityRules.reach / 3)
      move(f, steer(b, f, candidate, false));
    return;
  }
  if (take) {
    f.route = null;
    return aim(b, f, candidate);
  }
  const guard = { x: face(f.team, L - 160), y: lanes[role % 2] };
  const raid = order === 4 && closest(f, enemy);
  const late = tier === 4 && b.timer <= 32;
  const cover = urgent[0] ?? (late && b.score[f.team] > b.score[1 - f.team] ? closest(f, danger) : undefined);
  const target =
    mine ??
    cover ??
    (raid || ((order === 3 || tier < 2) && closest(f, danger)) || escort || closest(f, danger) || guard);
  if (target === escort && distance(f, escort) <= 190 && travel(b, f, escort) <= 190) {
    const step = escortStep(local(f), local(escort), f.team, role % 2 === 0, obstacles(b));
    if (step) {
      f.route = null;
      move(f, step);
      return aim(b, f, escort, true);
    }
  }
  const remaining = 'id' in target ? travel(b, f, target) : distance(f, target);
  // An empty-handed runner can stand closer to a wall or canal than a carrier.
  // Walk the last few pixels into safe pickup space instead of stopping short.
  const pickup = mine && (mine.team === f.team || mine.down || mine.stolen);
  if (Math.max(remaining, distance(f, target)) > (pickup ? 3 : 32)) {
    move(f, steer(b, f, target, false));
    f.sprint = remaining > 340 && f.energy > (tier >= 3 ? 35 : 60);
  }
  return aim(b, f, target, !mine && !onBridge(f.x));
}
