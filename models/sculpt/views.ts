import { coords, courierFrames } from '../shared/atlas';
import { sheetId } from '../shared/directions';
import type { Cut, View } from './mesh';

function cut(image: HTMLImageElement, cell: number[]): Cut {
  const [x, y, w, h, xmin, ymin, xmax, foot] = cell;
  return { image, x, y, w, h, center: (xmin + xmax) / 2, foot, height: foot - ymin + 1 };
}
// Bind the same material and body to every camera angle and animation.
export function skinView(
  id: number,
  tier: number,
  turn: HTMLImageElement,
  sprite: HTMLImageElement,
): View {
  const row = tier === 4 ? (id - 1) % 4 : tier;
  let profile: Cut;
  if (id === 0 && tier === 4) {
    const [x, y, w, h, center, foot] = courierFrames[5];
    profile = { image: sprite, x, y, w, h, center, foot, height: 426 };
  } else profile = cut(sprite, coords[sheetId(id, tier)][row * 4]);
  const facing = (r: number) => cut(turn, coords[32 + id][r * 5 + tier]);
  return { face: facing(3), rear: facing(0), orthogonal: profile, seated: id === 3 };
}
