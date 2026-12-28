import { worldSize } from '../world.ts';
import { hypot } from '../simulation/math.ts';

// Ground pixels relative to the port's north-west corner. Track numbers refer to the west bank.
export type Point = { x: number; y: number };
export type TrackPoint = Point & { lane: number };
export const W = worldSize,
  H = worldSize,
  L = 1240,
  R = W - L,
  mid = H / 2,
  lanes = [H / 4, H * 3 / 4];
export const face = (team: number, x: number) => (team ? W - x : x);
export const portOrigin = (world: number) => ({ x: (world - W) / 2, y: (world - H) / 2 });
export const dist = (a: Point, b: Point) => hypot(a.x - b.x, a.y - b.y);
export const clamp = (x: number, l: number, r: number) => Math.max(l, Math.min(r, x));
export const bridgeNames = ['平行桥', '交叉桥', '汇聚桥'];
export const halfDeck = 185;
export const onBridge = (x: number) => x > L && x < R;
export function rail(mode: number, lane: number, x: number) {
  const f = clamp((x - L) / (R - L), 0, 1);
  if (mode === 1) return lanes[lane] + (mid - lanes[lane]) * 2 * f;
  if (mode === 2) return lanes[lane] + (mid - lanes[lane]) * Math.min(1, 3 * f, 3 - 3 * f);
  return lanes[lane];
}
export const gates = [0, 1].flatMap((team) => lanes.map((y) => ({ x: face(team, 180), y, team })));
export const prisons = [0, 1].map((team) => ({ x: face(team, 180), y: mid, team }));
export const canal = 705,
  canalWidth = 156,
  footWidth = 100;
export const bushes = [0, 1].flatMap((team) =>
  [
    [346, 235],
    [536, 643],
    [395, 1100],
    [260, 1660],
    [970, 193],
    [980, 705],
    [1142, 1025],
    [895, 1534],
    [1135, 1740],
  ].map(([x, y]) => ({ x: face(team, x), y: y * H / 1880, w: 182, h: 92 })),
);
// Water stops walking, never bullets. Both banks share one set of physical bounds.
export const water = [0, 1].flatMap((team) =>
  [
    [0, lanes[0] - halfDeck],
    [lanes[0] + halfDeck, mid - footWidth / 2],
    [mid + footWidth / 2, lanes[1] - halfDeck],
    [lanes[1] + halfDeck, H],
  ].map(([a, b]) => ({ x: face(team, canal), y: (a + b) / 2, w: canalWidth, h: b - a })),
);
export const footways = [0, 1].map((team) => ({ x: face(team, canal), y: mid, w: canalWidth, h: footWidth }));
export const cover = [0, 1].flatMap((team) =>
  [
    [140, 194, 96, 185],
    [309, 340, 120, 56],
    [520, 218, 68, 186],
    [319, 689, 78, 210],
    [425, 740, 134, 62],
    [144, 1194, 180, 60],
    [418, 1270, 190, 56],
    [510, 1645, 74, 214],
    [281, 1764, 194, 58],
    [904, 313, 178, 66],
    [1146, 279, 114, 72],
    [1130, 620, 172, 70],
    [923, 847, 80, 80],
    [1060, 847, 194, 80],
    [940, 1163, 198, 76],
    [1140, 1230, 105, 60],
    [1000, 1610, 64, 185],
    [1104, 1560, 157, 60],
  ]
    .map(([x, y, w, h]) => ({ x: face(team, x), y: y * H / 1880, w, h, kind: 'stone' }))
    .concat(
      [
        [172, 741, 105, 50],
        [533, 1115, 60, 156],
        [1112, 114, 137, 53],
        [377, 1518, 111, 52],
        [854, 1715, 80, 76],
      ].map(([x, y, w, h]) => ({ x: face(team, x), y: y * H / 1880, w, h, kind: 'low' })),
    )
    .concat(
      [
        [990, 389],
        [1070, 1478],
        [316, 554],
        [424, 643],
        [319, 835],
        [1010, 847],
        [910, 1243],
        [448, 1592],
        [1110, 1630],
      ].map(([x, y]) => ({ x: face(team, x), y: y * H / 1880, w: 78, h: 78, kind: 'crate' })),
    ),
);
export const blocks = (heavy: boolean) => (heavy ? [...water, ...footways] : water);
export const moveRadius = (heavy: boolean) => heavy ? 34 : 19;
export const edgeX = 32, edgeY = 38;
export const inside = (p: Point, b: Point & { w: number; h: number }, margin = 0) =>
  Math.abs(p.x - b.x) < b.w / 2 + margin && Math.abs(p.y - b.y) < b.h / 2 + margin;
export function clear(a: Point, b: Point, boxes: (Point & { w: number; h: number })[], margin = 0) {
  return !boxes.some((r) => {
    let start = 0,
      end = 1;
    for (const k of ['x', 'y'] as const) {
      const d = b[k] - a[k],
        h = (k === 'x' ? r.w : r.h) / 2 + margin,
        c = r[k] - a[k];
      if (!d) {
        if (Math.abs(c) >= h) return false;
        continue;
      }
      const m = (c - h) / d,
        n = (c + h) / d;
      start = Math.max(start, Math.min(m, n));
      end = Math.min(end, Math.max(m, n));
    }
    return end > start;
  });
}
export function move(p: TrackPoint, dx: number, dy: number, mode: number, boxes: typeof cover, heavy: boolean) {
  advance(p, dx, dy, mode, heavy, (p, r) => boxes.some((b) => inside(p, b, r)));
}

// Water constrains movement only. Battle provides the current destructible cover
// and temporary walls; the standalone preview supplies its own remaining boxes.
export function advance(p: TrackPoint, dx: number, dy: number, mode: number, heavy: boolean,
                        wall: (p: Point, radius: number) => boolean) {
  const radius = moveRadius(heavy);
  const blocked = (p: Point) =>
    wall(p, radius) || blocks(heavy).some((b) => inside(p, b, radius));

  let x = clamp(p.x + dx, edgeX, W - edgeX),
    y = clamp(p.y + dy, edgeY, H - edgeY);
  if (!onBridge(p.x) && onBridge(x)) {
    const lane = p.y < mid ? 0 : 1;
    if (Math.abs(lanes[lane] - p.y) > halfDeck - radius) x = p.x <= L ? L : R;
    else p.lane = x > midX && mode === 1 ? 1 - lane : lane;
  }
  if (onBridge(p.x) || onBridge(x)) {
    y += rail(mode, p.lane, x) - rail(mode, p.lane, p.x);
    // The central span of the Y junction lets the player pick either exit.
    if (mode === 2 && Math.abs(p.x - midX) < (R - L) / 6 && dy) p.lane = dy < 0 ? 0 : 1;
  }
  if (onBridge(x)) {
    const a = rail(mode, p.lane, x),
      limit = halfDeck - radius;
    y = clamp(y, a - limit, a + limit);
    if (wall({ x, y }, radius)) {
      if (!wall({ x: p.x, y: p.y + dy }, radius))
        p.y = clamp(p.y + dy, a - limit, a + limit);
      return;
    }
  } else {
    if (blocked({ x, y: p.y })) x = p.x;
    if (blocked({ x, y })) y = p.y;
  }
  p.x = x;
  p.y = y;
}
export const midX = W / 2;
