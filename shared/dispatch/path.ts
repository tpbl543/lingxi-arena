import type { Point } from '../battle.ts';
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
function snap(p: Point) {
  const x = local(p),
    y = p.y,
    l = floor(p),
    grid = invalid[l];
  const i = Math.round(x / step) + Math.round(y / step) * n;
  if (!grid[i]) return i;
  let best = Infinity,
    id = 0;
  for (let r = -3; r <= 3; r++)
    for (let c = -3; c <= 3; c++) {
      const j = i + r * n + c;
      if (grid[j] !== 0) continue;
      const q = point(j, l),
        cost = (p.x - q.x) ** 2 + (p.y - q.y) ** 2;
      if (cost < best) {
        best = cost;
        id = j;
      }
    }
  return id;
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
      if (grid[k] || prev[k]) continue;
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
export function path(from: Point, to: Point): Point[] {
  if (floor(from) !== floor(to)) return [];
  const l = floor(from),
    end = snap(to),
    prev = tree(l, end),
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
