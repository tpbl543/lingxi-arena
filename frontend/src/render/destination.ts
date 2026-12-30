import type { Point } from '../../../shared/battle.ts';
import { circle, INK, mono, path } from './brush.ts';

// A small, open marker on the ground. Keep its silhouette in the basic pass.
export function drawDestination(c: CanvasRenderingContext2D, { x, y }: Point, now: number) {
  const gap = 11 + 2 * Math.sin(now / 155);
  c.save();
  c.translate(x, y);
  const mark = (color: string, width: number) => {
    circle(c, 0, 0, 5, null, color, width);
    for (let i = 0; i < 4; i++) {
      path(c, [gap + 5, -5, gap, 0, gap + 5, 5], null, color, width);
      c.rotate(Math.PI / 2);
    }
  };
  if (!mono(c)) mark(INK, 4);
  mark('#72ffbf', 2);
  c.restore();
}
