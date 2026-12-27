import { coords } from '../atlas';
import type { Cut, View } from './mesh';
export function octant(a: number) {
  return ((Math.round((4 * a) / Math.PI) % 8) + 8) % 8;
}
export function sheetId(id: number, tier: number) {
  return tier === 4 ? 25 + Math.ceil(id / 4) : id;
}
function cut(image: HTMLImageElement, cell: number[]): Cut {
  const [x, y, w, h, xmin, ymin, xmax, foot] = cell;
  return { image, x, y, w, h, center: (xmin + xmax) / 2, foot, height: foot - ymin + 1 };
}
export function skinView(
  id: number,
  tier: number,
  heading: number,
  pose: number,
  turn: HTMLImageElement,
  sprite: HTMLImageElement,
  courier: number[][],
): View {
  const sector = octant(heading);
  const row = [-1, 2, 3, 2, -1, 1, 0, 1][sector];
  const special = id === 0 && tier === 4;
  function profile(index: number) {
    if (special) {
      const [x, y, w, h, center, foot] = courier[index];
      return { image: sprite, x, y, w, h, center, foot, height: 426 };
    }
    const cells = coords[sheetId(id, tier)],
      base = (tier === 4 ? (id - 1) % 4 : tier) * 4;
    const c = cut(sprite, cells[base + index]);
    const standing = cells[base];
    c.height = Math.max(standing[7] - standing[5], sprite.naturalHeight * 0.216, c.height - 7);
    c.center += index === 3 ? -c.w * 0.04 : index === 2 ? -c.w * 0.045 : 0;
    return c;
  }
  const facing = (r: number) => cut(turn, coords[32 + id][r * 5 + tier]);
  return {
    face: row < 0 ? profile(pose) : facing(row),
    orthogonal: row < 0 ? facing(3) : row === 1 ? facing(2) : row === 2 ? facing(1) : profile(special ? 5 : 0),
    heading: (sector * Math.PI) / 4,
    mirror: sector >= 3 && sector <= 5,
    seated: id === 3,
    side: row < 0,
  };
}
