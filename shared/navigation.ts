import type { Battle, Fighter, Point } from './battle.ts';
import { trace } from './ballistics.ts';
import { cityWaypoint } from './city/bot.ts';
import { hypot } from './simulation/math.ts';
import { arenaLeft, walkEdge, walkRadius, worldSize } from './world.ts';

// Personal steering data is part of fighter state, including digests and checkpoints.
// Only store copies of points, never a reference to a moving objective or a terrain cache.
export type Route = Point & {
  goal: Point;
  until: number;
  via?: Point;
  next?: Point;
  pace?: number;
};

const epsilon = 1e-7;
const pos = (p: Point) => ({ x: p.x, y: p.y });
const distance = (a: Point, z: Point) => hypot(a.x - z.x, a.y - z.y);
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

// Walking permits tangency, including leaving a wall after being pushed against it.
// Use the same swept rectangle as a shot, with the walker's radius instead.
export function canWalk(b: Battle, from: Point, to: Point) {
  const left = arenaLeft(from.x);
  if (!(to.x >= left + walkEdge && to.x <= left + worldSize - walkEdge && to.y >= walkEdge && to.y <= worldSize - walkEdge))
    return false;
  const d = distance(from, to);
  const hit = trace(b.blocks, from, (to.x - from.x) / (d || 1), (to.y - from.y) / (d || 1), d, walkRadius - epsilon);
  return !hit.wall || (d > epsilon && hit.distance >= d - epsilon);
}

type Rect = { left: number; right: number; top: number; bottom: number };
type Cell = Rect & { neighbors: Cell[] };
function build(walls: Rect[], origin: number) {
  const left = origin + walkEdge, right = origin + worldSize - walkEdge;
  const ordered = walls.filter(w => w.right > left && w.left < right).sort((a, z) => a.top - z.top);
  const cuts = new Set([left, right]);
  for (const w of ordered) {
    if (w.left > left) cuts.add(w.left);
    if (w.right < right) cuts.add(w.right);
  }
  const xs = [...cuts].sort((a, z) => a - z);
  const cells: Cell[] = [];
  let prev: Cell[] = [];
  // Cut at the actual padded wall edges. A 35-wide opening has one walkable
  // unit, which would disappear in a uniform grid regardless of its centre.
  for (let i = 1; i < xs.length; i++) {
    const x = xs[i - 1], end = xs[i], strip: Cell[] = [];
    let y = walkEdge;
    const gap = (bottom: number) => {
      if (y >= bottom) return;
      const same = prev.find(c => c.top === y && c.bottom === bottom);
      if (same) {
        same.right = end;
        strip.push(same);
        return;
      }
      const cell: Cell = { left: x, right: end, top: y, bottom, neighbors: [] };
      for (const c of prev) if (c.bottom > y && c.top < bottom) {
        c.neighbors.push(cell);
        cell.neighbors.push(c);
      }
      strip.push(cell);
      cells.push(cell);
    };
    for (const w of ordered) {
      if (w.left >= end || w.right <= x) continue;
      gap(Math.min(w.top, worldSize - walkEdge));
      y = Math.max(y, w.bottom);
      if (y >= worldSize - walkEdge) break;
    }
    gap(worldSize - walkEdge);
    prev = strip;
  }
  return cells;
}

// Rebuild only when solid geometry changes, including death or replacement of
// an ice wall with another in the same step. Cache hits never affect a decision.
type Terrain = { walls: Rect[]; floors: Map<number, Cell[]> };
const cache = new WeakMap<Battle, Terrain>();
function terrain(b: Battle, origin: number) {
  let data = cache.get(b);
  let n = 0;
  const walls = data?.walls ?? [];
  for (const w of b.blocks) {
    if (!(w.hp > 0)) continue;
    const o = walls[n], dx = w.w / 2 + walkRadius, dy = w.h / 2 + walkRadius;
    if (!o || o.left !== w.x - dx || o.right !== w.x + dx || o.top !== w.y - dy || o.bottom !== w.y + dy) {
      walls[n] = { left: w.x - dx, right: w.x + dx, top: w.y - dy, bottom: w.y + dy };
      data = undefined;
    }
    n++;
  }
  if (!data || n !== walls.length) {
    walls.length = n;
    cache.set(b, data = { walls, floors: new Map() });
  }
  let cells = data.floors.get(origin);
  if (!cells) data.floors.set(origin, cells = build(walls, origin));
  return cells;
}

type Visit = Point & { cell: Cell; cost: number; score: number; parent?: Visit };
const project = (p: Point, c: Cell) => ({ x: clamp(p.x, c.left, c.right), y: clamp(p.y, c.top, c.bottom) });

function plan(b: Battle, from: Point, goal: Point) {
  const cells = terrain(b, arenaLeft(from.x));
  let start: Cell | undefined, nearest = pos(from), gap = Infinity;
  for (const c of cells) {
    const p = project(from, c), d = distance(from, p);
    if (d >= gap) continue;
    start = c;
    nearest = p;
    gap = d;
    if (!d) break;
  }
  if (!start || gap > epsilon) return [nearest];
  // A* through the shared open intervals. If a wall covers the target or seals
  // an entire region, retain the closest reachable point on this side instead.
  const first: Visit = { ...nearest, cell: start, cost: 0, score: 0 };
  const open = [first], visited = new Map<Cell, Visit>([[start, first]]);
  let best = first, end = nearest, miss = Infinity;
  while (open.length) {
    let index = 0;
    for (let j = 1; j < open.length; j++) if (open[j].score < open[index].score) index = j;
    const current = open[index];
    open[index] = open[open.length - 1];
    open.pop();
    const c = current.cell;
    if (visited.get(c) !== current) continue;
    const target = project(goal, c), d = distance(target, goal);
    if (d < miss) {
      best = current;
      end = target;
      miss = d;
      if (d <= epsilon) break;
    }
    for (const next of c.neighbors) {
      const x = next.left === c.right ? c.right : c.left;
      const min = Math.max(c.top, next.top), max = Math.min(c.bottom, next.bottom);
      const pad = Math.min(5, (max - min) / 2);
      const t = clamp((x - current.x) / (goal.x - current.x || 1), 0, 1);
      const y = clamp(current.y + (goal.y - current.y) * t, min + pad, max - pad);
      const cost = current.cost + hypot(x - current.x, y - current.y);
      if ((visited.get(next)?.cost ?? Infinity) <= cost) continue;
      const score = cost + hypot(x - goal.x, y - goal.y);
      const visit = { x, y, cost, score, cell: next, parent: current };
      visited.set(next, visit);
      open.push(visit);
    }
  }
  let next = end;
  if (canWalk(b, from, end)) return [end];
  for (let v = best; v.parent; v = v.parent) {
    if (canWalk(b, from, v)) return [pos(v), next];
    next = pos(v);
  }
  return [nearest];
}

export function waypoint(b: Battle, f: Fighter, goal: Point): Point {
  if (arenaLeft(f.x) !== arenaLeft(goal.x) || !Number.isFinite(goal.x) || !Number.isFinite(goal.y)) return f;
  if (b.city && f.owner != null) return cityWaypoint(b, f, goal);
  if (canWalk(b, f, goal)) {
    f.route = null;
    return goal;
  }
  const r = f.route;
  if (r?.via && b.time < r.until && distance(r.goal, goal) < 100 && canWalk(b, f, r) &&
      (!r.next || (!canWalk(b, f, r.next) && canWalk(b, r, r.next)))) {
    r.via = pos(f);
    r.pace = undefined;
    return r;
  }
  const [turn, next] = plan(b, f, goal);
  f.route = { ...turn, next, via: pos(f), goal: pos(goal), until: b.time + 0.48 };
  return f.route;
}

// Some AI plans run every 6–16 ticks. Brake at a corner for just the last
// fraction of a step, then take the next visible segment at the original pace.
// A fresh command, skill, stop or knockback takes priority over following a turn.
export function followRoute(b: Battle, f: Fighter, stride: number) {
  const r = f.route;
  if (!r?.via || !(stride > 0) || b.time > r.until) return;
  const pace = hypot(f.mx, f.my);
  const dx = r.x - r.via.x, dy = r.y - r.via.y, len = hypot(dx, dy);
  if (!pace || !len || f.kx * f.kx + f.ky * f.ky > 0.01 || f.mx * dx + f.my * dy < pace * len - epsilon) return;
  const d = distance(f, r);
  if (d > stride * pace + epsilon) return;
  if (d <= epsilon) {
    if (!r.next || !canWalk(b, f, r.next)) {
      f.mx = f.my = 0;
      return;
    }
    r.via = pos(f);
    r.x = r.next.x;
    r.y = r.next.y;
    r.next = undefined;
  }
  r.pace ??= pace;
  const scale = Math.min(1 / stride, r.pace / (distance(f, r) || 1));
  f.mx = (r.x - f.x) * scale;
  f.my = (r.y - f.y) * scale;
}
