import { blocks, clear, cover, dist, face, inside, L, type Point } from './map';
// Precompute both clearance graphs on the west bank. Reflect east-bank queries.
// Breakable crates are treated as intact in the graph, but open direct paths immediately.
function network(heavy: boolean) {
  const radius = heavy ? 34 : 19;
  const obstacles = [...blocks(heavy), ...cover].filter((b) => b.x < L);
  const nodes: Point[] = [];
  for (const b of obstacles)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const p = { x: b.x + i * (b.w / 2 + radius + 6), y: b.y + j * (b.h / 2 + radius + 6) };
        if (p.x >= 36 && p.x <= L - 5 && p.y >= 40 && p.y <= 1840 && !obstacles.some((o) => inside(p, o, radius + 2)))
          nodes.push(p);
      }
  const lengths = nodes.map((a) => nodes.map((b) => (clear(a, b, obstacles, radius + 1) ? dist(a, b) : Infinity)));
  for (let k = 0; k < nodes.length; k++)
    for (const row of lengths)
      if (isFinite(row[k])) for (let j = 0; j < nodes.length; j++) row[j] = Math.min(row[j], row[k] + lengths[k][j]);
  return { radius, nodes, lengths };
}
const graphs = [network(false), network(true)];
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
