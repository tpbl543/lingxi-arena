import { blocks, clear, cover, dist, edgeX, edgeY, face, H, inside, L, moveRadius, onBridge, W, type Point } from './map.ts';
// Precompute both clearance graphs on the west bank. Reflect east-bank queries.
// Breakable crates are treated as intact in the graph, but open direct paths immediately.
function network(heavy: boolean) {
  const radius = moveRadius(heavy);
  const obstacles = [...blocks(heavy), ...cover].filter((b) => b.x < L);
  const nodes: Point[] = [];
  for (const b of obstacles)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const p = { x: b.x + i * (b.w / 2 + radius + 6), y: b.y + j * (b.h / 2 + radius + 6) };
        if (p.x >= 36 && p.x <= L - 5 && p.y >= 40 && p.y <= H - 40 && !obstacles.some((o) => inside(p, o, radius + 2)))
          nodes.push(p);
      }
  const lengths = nodes.map((a) => nodes.map((b) => (clear(a, b, obstacles, radius + 1) ? dist(a, b) : Infinity)));
  for (let k = 0; k < nodes.length; k++)
    for (const row of lengths)
      if (isFinite(row[k])) for (let j = 0; j < nodes.length; j++) row[j] = Math.min(row[j], row[k] + lengths[k][j]);
  return { radius, nodes, lengths };
}
const graphs = [network(false), network(true)];

// In open space, escort from opposite flanks. A bridge's vertical input can
// select a different exit, so keep the ordinary route and a gap there.
export function escortStep(p: Point, target: Point, team: number, support: boolean, walls: typeof cover) {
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

export function waypoint(side: number, from: Point, to: Point, heavy: boolean, walls: typeof cover) {
  const { radius, nodes, lengths } = graphs[+heavy];
  const boxes = [...walls, ...blocks(heavy)];
  if (clear(from, to, boxes, radius)) return to;
  const flip = (p: Point) => ({ x: face(side, p.x), y: p.y });
  const p = flip(from),
    q = flip(to);
  const near = boxes.filter((b) => face(side, b.x) < L).map((b) => ({ ...b, x: face(side, b.x) }));
  const starts = nodes.map((n, i) => ({ n, i })).filter(({ n }) => dist(p, n) > 5 && clear(p, n, near, radius));
  let best = Infinity,
    result = to;
  for (let i = 0; i < nodes.length; i++) {
    const last = nodes[i];
    if (!clear(last, q, near, radius)) continue;
    for (const a of starts) {
      const cost = dist(p, a.n) + lengths[a.i][i] + dist(q, last);
      if (cost < best) {
        best = cost;
        result = flip(a.n);
      }
    }
  }
  return result;
}
