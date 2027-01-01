import type { Point } from '../battle.ts';
import { hypot } from '../simulation/math.ts';
import { worldSize } from '../world.ts';
import { terrain, offset, local, floor, pos } from './map.ts';

// Static street graph. Only derived data is cached, never a fighter or a combat decision.
const step = 36,
  n = worldSize / step;
const dirs = [1, -1, n, -n, 1 + n, 1 - n, n - 1, -1 - n];
const invalid = [new Uint8Array(n * n), new Uint8Array(n * n)];
for (const box of terrain()) {
  const l = floor(box),
    x = local(box);
  for (let y = 0; y < n; y++)
    for (let i = 0; i < n; i++)
      if (
        !i ||
        !y ||
        i === n - 1 ||
        y === n - 1 ||
        (Math.abs(i * step - x) < box.w / 2 + 21 && Math.abs(y * step - box.y) < box.h / 2 + 21)
      )
        invalid[l][y * n + i] = 1;
}
const point = (i: number, l: number) => ({ x: (i % n) * step + l * offset, y: Math.floor(i / n) * step });
// An enemy signal can project deep inside solid terrain on the other floor.
// Search expanding rings, never seed the flood fill with a border or invalid index.
function snap(p: Point) {
  const x = local(p),
    y = p.y,
    l = floor(p),
    grid = invalid[l];
  if (!Number.isFinite(x) || !Number.isFinite(y)) return -1;
  const col = Math.max(1, Math.min(n - 2, Math.round(x / step)));
  const row = Math.max(1, Math.min(n - 2, Math.round(y / step)));
  const center = row * n + col;
  if (!grid[center]) return center;
  let best = Infinity,
    id = -1;
  for (let r = 1; r < n; r++) {
    for (let j = Math.max(1, row - r); j <= Math.min(n - 2, row + r); j++) {
      for (let i = Math.max(1, col - r); i <= Math.min(n - 2, col + r); i++) {
        if (Math.abs(j - row) !== r && Math.abs(i - col) !== r) continue;
        const k = j * n + i;
        if (grid[k]) continue;
        const cost = (x - i * step) ** 2 + (y - j * step) ** 2;
        if (cost < best) {
          best = cost;
          id = k;
        }
      }
    }
    if (id >= 0 && best <= ((r + 0.5) * step) ** 2) break;
  }
  return id;
}
export function navigable(p: Point) {
  const id = snap(p);
  return id < 0 ? undefined : point(id, floor(p));
}
const cache = new Map<number, Int32Array>();
function tree(l: number, id: number) {
  const key = l * n * n + id,
    hit = cache.get(key);
  if (hit) return hit;
  const grid = invalid[l],
    prev = new Int32Array(n * n),
    queue = new Int32Array(n * n);
  let end = 1;
  queue[0] = id;
  prev[id] = id;
  for (let j = 0; j < end; j++) {
    const i = queue[j];
    for (const d of dirs) {
      const k = i + d;
      if (grid[k] !== 0 || prev[k]) continue;
      const m = d > 1 ? n : d < -1 ? -n : 0;
      if (m && (grid[i + m] || grid[k - m])) continue;
      queue[end++] = k;
      prev[k] = i;
    }
  }
  if (cache.size >= 80) cache.delete(cache.keys().next().value!);
  cache.set(key, prev);
  return prev;
}

// Estimate the walk between two points without allocating a second polyline. Portals and
// offices make good roots for the existing cached trees. Keep the actual return trail intact.
export function streetDistance(from: Point, to: Point) {
  const direct = hypot(from.x - to.x, from.y - to.y);
  const l = floor(from), end = snap(to);
  let i = snap(from);
  if (l !== floor(to) || end < 0 || i < 0) return Infinity;
  const prev = tree(l, end);
  if (!prev[i]) return direct;
  let length = 0;
  while (i !== end) {
    const d = Math.abs(prev[i] - i);
    length += d === 1 || d === n ? step : step * Math.SQRT2;
    i = prev[i];
  }
  return Math.max(direct, length);
}

export function path(from: Point, to: Point): Point[] {
  if (floor(from) !== floor(to)) return [];
  const l = floor(from),
    end = snap(to);
  if (end < 0) return [];
  const prev = tree(l, end),
    out: Point[] = [];
  let i = snap(from);
  if (!prev[i]) return [];
  let d = 0;
  while (i !== end) {
    const delta = prev[i] - i;
    if (d !== delta) out.push(point(i, l));
    d = delta;
    i = prev[i];
  }
  out.push(point(end, l), pos(to));
  return out;
}
