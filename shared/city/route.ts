import {
  blocks, clamp, clear, dist, edgeX, edgeY, face, H, halfDeck, inside, L,
  lanes, midX, moveRadius, onBridge, R, rail, W, type Point,
} from './map.ts';

type Box = Point & { w: number; h: number };

// Cache only geometry derived from live walls. Reflect the east bank so both
// sides can reuse the same corners until a crate breaks or an ice wall appears.
function network(radius: number, obstacles: Box[]) {
  const nodes: Point[] = [];
  for (const b of obstacles)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const p = { x: b.x + i * (b.w / 2 + radius + 6), y: b.y + j * (b.h / 2 + radius + 6) };
        if (p.x >= edgeX && p.x <= L && p.y >= edgeY && p.y <= H - edgeY && !obstacles.some((o) => inside(p, o, radius + 2)))
          nodes.push(p);
      }
  // Only test edges visited by the search. A wall changing during combat
  // shouldn't trigger an all-pairs rebuild in the middle of a simulation step.
  const edges = nodes.map(() => new Float64Array(nodes.length));
  return { nodes, edges };
}
const graphs = new Map<string, ReturnType<typeof network>>();

export function waypoint(side: number, from: Point, to: Point, heavy: boolean, walls: Box[]) {
  const radius = moveRadius(heavy);
  const boxes = [...walls, ...blocks(heavy)];
  if (clear(from, to, boxes, radius)) return to;
  const flip = (p: Point) => ({ x: face(side, p.x), y: p.y });
  const p = flip(from), q = flip(to);
  const near = boxes.filter((b) => face(side, b.x) - b.w / 2 - radius < L).map((b) => ({ ...b, x: face(side, b.x) }));
  const key = radius + ':' + near.map((o) => [o.x, o.y, o.w, o.h].join(',')).join('/');
  let graph = graphs.get(key);
  if (!graph) {
    graph = network(radius, near);
    if (graphs.size >= 8) graphs.delete(graphs.keys().next().value!);
    graphs.set(key, graph);
  }
  const { nodes, edges } = graph;
  let fallback = from, gap = dist(p, q);
  const steps = nodes.map((n) => {
    const cost = clear(p, n, near, radius) ? dist(p, n) : Infinity;
    return { cost, left: dist(n, q), first: n, done: false };
  });
  for (;;) {
    let i = -1, best = Infinity;
    for (const [j, s] of steps.entries()) {
      if (!s.done && s.cost + s.left < best) {
        i = j;
        best = s.cost + s.left;
      }
    }
    if (i < 0) return fallback;
    const here = nodes[i], current = steps[i];
    current.done = true;
    // A skill can cover the destination itself. Approach the nearest reachable
    // corner instead of repeatedly walking straight into the obstruction.
    if (current.left < gap) {
      fallback = flip(current.first);
      gap = current.left;
    }
    if (clear(here, q, near, radius)) return flip(current.first);
    for (let j = 0; j < nodes.length; j++) {
      const s = steps[j];
      if (s.done || s.cost <= current.cost) continue;
      const d = edges[i][j] || dist(here, nodes[j]);
      if (current.cost + d >= s.cost) continue;
      if (!edges[i][j]) {
        // Always test the same orientation, including after a cold restore.
        const a = nodes[Math.min(i, j)], z = nodes[Math.max(i, j)];
        edges[i][j] = edges[j][i] = clear(a, z, near, radius + 1) ? d : Infinity;
      }
      if (edges[i][j] === Infinity) continue;
      s.cost = current.cost + d;
      s.first = current.first;
    }
  }
}

// The centre of a bridge mouth can be walled off while the edges are open.
export function entrance(bank: number, lane: number, heavy: boolean, walls: Box[]) {
  const x = bank ? R : L, y = lanes[lane];
  const radius = moveRadius(heavy);
  const offsets = [0];
  for (const w of walls) {
    if (Math.abs(x - w.x) >= w.w / 2 + radius) continue;
    for (const sign of [-1, 1]) {
      const dy = w.y + sign * (w.h / 2 + radius + 6) - y;
      if (Math.abs(dy) < halfDeck - radius) offsets.push(dy);
    }
  }
  offsets.sort((a, b) => Math.abs(a) - Math.abs(b));
  const dy = offsets.find((delta) => !walls.some((w) => inside({ x, y: y + delta }, w, radius)));
  return { x, y: y + (dy ?? 0) };
}

// Keep an offset from the moving rail, rather than aiming through water at
// the far end of a diagonal span. Vertical input changes tracks at the fork.
export function bridgeStep(
  p: Point, track: number, target: Point & { lane?: number }, mode: number, heavy: boolean, walls: Box[],
) {
  const exit = onBridge(target.x) ? target.lane : Number(target.y > H / 2);
  const fork = (R - L) / 6;
  let dx = target.x - p.x;
  const atFork = mode === 2 && Math.abs(p.x - midX) < fork;
  if (exit != null && exit !== track && onBridge(target.x) && !atFork) {
    const bank = p.x > midX ? R : L;
    dx = (mode === 2 ? midX : bank) - p.x;
  }
  const x = Math.sign(dx);
  const radius = moveRadius(heavy), limit = halfDeck - radius;
  const offset = p.y - rail(mode, track, p.x);
  let ahead = 150, shift = 0;
  for (const wall of walls) {
    const width = wall.w / 2 + radius, height = wall.h / 2 + radius + 6;
    const start = x * (wall.x - p.x) - width, end = start + 2 * width;
    if (end <= 0 || start >= ahead || start > Math.abs(dx)) continue;
    const a = rail(mode, track, p.x + x * Math.max(start, 0));
    const z = rail(mode, track, p.x + x * end);
    const top = wall.y - height - Math.max(a, z), bottom = wall.y + height - Math.min(a, z);
    if (offset <= top || offset >= bottom) continue;
    const side = bottom > limit || (top >= -limit && offset - top <= bottom - offset) ? top : bottom;
    shift = clamp(side, -limit, limit) - offset;
    ahead = start;
  }
  if (shift) return { x, y: Math.sign(shift) };
  if (atFork && exit != null && exit !== track) return { x, y: exit ? 1 : -1 };
  const align = Math.abs(dx) < 80 && (!onBridge(target.x) || exit === track);
  return { x, y: align ? Math.sign(target.y - p.y) : 0 };
}

// In open space, escort from opposite flanks. A bridge's vertical input can
// select a different exit, so keep the ordinary route and a gap there.
export function escortStep(p: Point, target: Point, team: number, support: boolean, walls: Box[]) {
  const gap = dist(p, target);
  if (gap > 190) return;
  if (!onBridge(p.x) && !onBridge(target.x)) {
    const radius = moveRadius(false);
    const boxes = [...blocks(false), ...walls];
    const side = support ? 1 : -1, forward = team ? -1 : 1;
    for (const [dx, dy] of [[56, 84], [0, 92], [-60, 80], [98, 28]]) {
      const flank = { x: target.x + dx * forward, y: target.y + dy * side };
      if (flank.x < edgeX || flank.x > W - edgeX || flank.y < edgeY || flank.y > H - edgeY || onBridge(flank.x)) continue;
      if (!clear(target, flank, boxes, radius) || !clear(p, flank, boxes, radius)) continue;
      if (dist(p, flank) < 12) return { x: 0, y: 0 };
      return { x: flank.x - p.x, y: flank.y - p.y };
    }
  }
  if (gap < (support ? 162 : 102)) return { x: 0, y: 0 };
}
