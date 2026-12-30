import { baseMoveSpeed } from '../powers.ts';
import type { Point, Entity } from '../battle.ts';
import { worldSize, lowerOrigin, arenaLeft } from '../world.ts';
type Pt = [number, number];
type Block = [number, number, number, number, string];
const W = 972,
  stations: Pt[] = [
    [120, 150],
    [180, 486],
    [120, 822],
    [852, 150],
    [792, 486],
    [852, 822],
  ];
const portals: Pt[][] = [
  [
    [276, 204],
    [696, 204],
    [276, 768],
    [696, 768],
    [336, 486],
    [636, 486],
  ],
  [
    [174, 324],
    [798, 324],
    [174, 648],
    [798, 648],
    [486, 126],
    [486, 846],
  ],
];
const spawns: Pt[] = [
  [48, 486],
  [924, 486],
];
const blocks: Block[][] = [[], []];
function add(l: number, x: number, y: number, w: number, h: number, kind: string, both = true) {
  const xx = [x];
  if (x * 2 + w !== W) xx.push(W - x - w);
  const yy = [y];
  if (both && y * 2 + h !== W) yy.push(W - y - h);
  for (const X of xx) for (const Y of yy) blocks[l].push([X, Y, w, h, kind]);
}
const zone =
  (l: number) =>
  (x: number, y: number, w: number, h: number, k: string, b = true) =>
    add(l, x, y, w, h, k, b);
const topB = zone(0),
  sub = zone(1);
// North market, freight yard and the central sorting court
topB(36, 35, 132, 47, 'roof');
topB(207, 38, 82, 85, 'roof', false);
topB(182, 898, 118, 34, 'train', false);
topB(348, 38, 79, 114, 'glass', false);
topB(348, 820, 79, 114, 'warehouse', false);
topB(464, 112, 44, 25, 'planter', false);
topB(464, 855, 44, 67, 'crate', false);
topB(300, 72, 14, 58, 'planter', false);
topB(252, 838, 53, 32, 'crate', false);
topB(385, 745, 29, 66, 'crate', false);
topB(30, 180, 36, 83, 'planter');
topB(97, 220, 102, 55, 'roof', false);
topB(118, 693, 91, 30, 'train', false);
topB(82, 731, 60, 27, 'crate', false);
topB(193, 149, 21, 42, 'crate');
topB(256, 260, 53, 24, 'crate');
topB(331, 202, 47, 66, 'planter', false);
topB(321, 696, 26, 106, 'crate', false);
topB(433, 216, 106, 56, 'clock', false);
topB(445, 716, 82, 30, 'train', false);
topB(462, 786, 48, 23, 'crate', false);
topB(35, 325, 77, 82, 'roof', false);
topB(58, 594, 97, 40, 'warehouse', false);
topB(34, 550, 31, 41, 'crate', false);
topB(163, 318, 42, 50, 'planter', false);
topB(252, 334, 103, 77, 'warehouse', false);
topB(223, 579, 90, 64, 'glass', false);
topB(344, 563, 23, 67, 'crate', false);
topB(392, 324, 38, 20, 'crate');
topB(467, 333, 38, 22, 'planter');
topB(113, 425, 22, 41, 'crate');
topB(175, 394, 32, 20, 'crate');
topB(236, 455, 28, 62, 'planter');
topB(381, 442, 24, 88, 'crate');
topB(450, 394, 72, 24, 'crate');
topB(462, 462, 48, 48, 'clock');
// Lower level: two train platforms, maintenance galleries and an express transfer
sub(39, 35, 145, 97, 'plant');
sub(246, 31, 111, 54, 'pipe');
sub(403, 39, 32, 79, 'crate');
sub(48, 186, 57, 99, 'pipe');
sub(157, 177, 81, 62, 'plant');
sub(285, 147, 58, 101, 'train');
sub(405, 186, 162, 34, 'pipe');
sub(384, 267, 39, 24, 'crate');
sub(478, 267, 16, 73, 'crate');
sub(39, 351, 63, 89, 'plant');
sub(120, 264, 19, 35, 'crate');
sub(151, 381, 46, 25, 'crate');
sub(243, 298, 34, 84, 'pipe');
sub(325, 350, 92, 36, 'train');
sub(226, 447, 79, 30, 'crate', false);
sub(226, 495, 79, 30, 'crate', false);
sub(36, 473, 61, 26, 'crate');
sub(148, 468, 37, 36, 'crate');
sub(374, 435, 43, 102, 'plant');
sub(467, 453, 38, 66, 'pipe');
function pairings(n: number) {
  let list: number[][] = [];
  const perm = (a: number[], r: number[]) => {
    if (!r.length) {
      const matched = (m: number[]) => a.every((v, i) => a[i ^ 1] === m[v]);
      if (matched([2, 3, 0, 1, 5, 4]) || matched([3, 2, 1, 0, 5, 4]) || (n === 4 && matched([1, 0, 3, 2])))
        list.push(a);
      return;
    }
    for (let i of r)
      perm(
        [...a, i],
        r.filter((j) => i !== j),
      );
  };
  perm(
    [],
    Array.from({ length: n }, (_, i) => i),
  );
  return list;
}
export const presets = [pairings(4), pairings(6)];
export const scale = worldSize / W;
// Separate coordinate spaces keep ordinary range, projectile and collision checks local to each floor.
export const offset = lowerOrigin;
export const floor = (p: Point) => (arenaLeft(p.x) ? 1 : 0);
export const local = (p: Point) => p.x - floor(p) * offset;
export const pos = (p: Point) => ({ x: p.x, y: p.y });
const expand = ([x, y]: Pt, l = 0) => ({ x: x * scale + l * offset, y: y * scale });
export const offices = stations.map((s, i) => ({ ...expand(s), label: 'ABCDEF'[i], team: i < 3 ? 0 : 1 }));
export const starts = spawns.map((p) => expand(p));
export const doors = portals.map((list, l) => list.map((p) => expand(p, l)));
export const gates = (links: number[]) => links.map((v, i) => [doors[0][i], doors[1][v]]);
export function terrain(): Entity[] {
  return blocks.flatMap((list, l) =>
    list.map(([x, y, w, h, kind], i) => ({
      ...expand([x + w / 2, y + h / 2], l),
      w: w * scale,
      h: h * scale,
      style: i % 5,
      postKind: kind,
      type: kind === 'crate' ? 'box' : kind === 'train' ? 'car' : kind === 'planter' ? 'barricade' : 'building',
      hp: 1e9,
      max: 1e9,
      flash: 0,
    })),
  );
}
export const rules = {
  gate: 94,
  pass: 240,
  pickup: 70,
  intercept: 100,
  use: 122,
  office: 145,
  post: 2,
  refuse: 2,
  defuse: 5,
  fuse: 30,
  returnFuse: 15,
  speed: baseMoveSpeed(0) * 0.75,
  transit: 1,
  cooldown: 2,
  protection: 0.6,
};
