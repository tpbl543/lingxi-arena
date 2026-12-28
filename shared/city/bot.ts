import { closest, distance, type Battle, type Fighter, type Point } from '../battle.ts';
import { basicRange } from '../powers.ts';
import { hypot } from '../simulation/math.ts';
import { face, L, lanes, mid, midX, north, onBridge, R, west } from './arena.ts';
import {
  carryingCity, cityPlaced, citySeats, cityTarget, cityUse, type CityTower,
} from './objectives.ts';
import { escortStep, waypoint } from './route.ts';

// The bank clearance graph uses coordinates relative to the port. Only live
// blocks are passed to it, so broken crates immediately open shorter routes.
const local = (p: Point) => ({ x: p.x - west, y: p.y - north });
function obstacles(b: Battle) {
  return b.blocks.filter(o => o.hp > 0).map(o => ({ ...local(o), w: o.w, h: o.h, kind: o.type }));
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
    const entrance = onBridge(target.x) && target.lane != null
      ? (bank && city.mode === 1 ? 1 - target.lane : target.lane)
      : lane ?? Number(f.y > mid);
    goal = { x: bank ? R : L, y: lanes[entrance] };
    if (distance(f, goal) < 36) return { x: bank ? -1 : 1, y: 0 };
  }
  // Fighter.route already belongs to the deterministic checkpoint. Never retain
  // a live tower as its goal, or moving that tower would also move the cache key.
  if (!f.route || b.time >= f.route.until || distance(f, f.route) < 8 || distance(f.route.goal, goal) > 90) {
    const next = waypoint(bank, local(f), local(goal), heavy, obstacles(b));
    f.route = {
      x: next.x + west, y: next.y + north,
      goal: { x: goal.x, y: goal.y }, until: b.time + 0.32,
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

function aim(b: Battle, f: Fighter) {
  const enemy = closest(f, b.city!.towers.filter(t => t.team !== f.team && t.hp > 0 && !t.back && !t.down),
    basicRange(f.p));
  if (!enemy || !b.clearLine(f, enemy)) return;
  const carrier = b.fighters[enemy.carrier];
  if (carrier && !carrier.dead && !carrier.ghost && carrier.hp < enemy.hp && b.visible(carrier, f) &&
    distance(f, carrier) <= basicRange(f.p) && b.clearLine(f, carrier)) return carrier;
  return enemy;
}

// decide() retains the same ability, aim and projectile rules as other modes.
// This planner owns just the destination, F interaction and objective priority.
export function cityBot(b: Battle, f: Fighter, dt: number): Fighter | CityTower | undefined {
  const city = b.city!;
  const role = Math.floor(f.id / 2);
  const order = city.orders[f.team];
  const reserve = role === 1 && (order === 3 || order === 4);
  const raid = order === 4 && role > 0;
  const carried = carryingCity(b, f);
  const candidate = carried ? undefined : cityTarget(b, f);
  f.mx = f.my = 0;
  f.sprint = false;
  const drop = carried && reserve && !carried.stolen && !cityPlaced(carried);
  const take = candidate && (candidate.stolen || candidate.team !== f.team ||
    (!reserve && !cityPlaced(candidate) && (candidate.id % 2 === role ||
      (role >= 2 && (face(f.team, candidate.x) >= L ||
        b.fighters.some(a => a.team === f.team && a.dead && Math.floor(a.id / 2) === candidate.id % 2))))));
  cityUse(b, f, !f.stun && !!(drop || take), dt);
  f.interact = city.players[f.id].hold > 0;
  if (f.stun || f.interact) return;
  if (drop || take) {
    f.route = null;
    return aim(b, f);
  }
  if (carried) {
    if (!cityPlaced(carried)) {
      const lane = !carried.stolen && (order === 1 || order === 2) ? order - 1 : undefined;
      move(f, steer(b, f, closest(f, citySeats(carried))!, true, lane));
    }
    return aim(b, f);
  }

  const live = city.towers.filter(t => !t.back);
  const ours = live.filter(t => t.team === f.team);
  const theirs = live.filter(t => t.team !== f.team);
  const incoming = closest(f, theirs.filter(t => !t.down && (t.stolen || face(f.team, t.x) < midX + 140)));
  const disabled = closest(f, theirs.filter(t => t.down && !t.lock && t.down > 3));
  const relay = closest(f, ours.filter(t => t.stolen && t.carrier < 0 && !cityPlaced(t)));
  const mine = !reserve && ours.find(t => t.id % 2 === role && t.carrier < 0 && !t.down && !cityPlaced(t));
  const escort = ours.find(t => t.carrier >= 0 && t.id % 2 === (role === 4 ? 1 : 0)) ??
    ours.find(t => t.carrier >= 0);
  const guard = { x: face(f.team, L - 160), y: lanes[role % 2] };
  const attack = raid && closest(f, theirs);
  const target = relay ?? (mine || attack || incoming || disabled || escort || guard);
  if (target === escort && distance(f, escort) <= 190) {
    const step = escortStep(local(f), local(escort), f.team, role === 2, obstacles(b));
    if (step) {
      f.route = null;
      move(f, step);
      return aim(b, f);
    }
  }
  if (distance(f, target) > 32) {
    move(f, steer(b, f, target, false));
    f.sprint = distance(f, target) > 340 && f.energy > 60;
  }
  return aim(b, f);
}
