import { circle, INK, path, rect, WHITE } from './brush';
import type { Fighter } from '../../../shared/battle';

type Brush = CanvasRenderingContext2D;

// The caller determines what may be shown before choosing any visual representation.
export function marker(c: Brush, x: number, y: number, r: number, self: boolean, ally: boolean) {
  if (self || ally) {
    circle(c, x, y, r, INK, WHITE, 2);
    if (self) circle(c, x, y, r * 0.55, WHITE);
  } else {
    path(c, [x, y - r, x + r, y, x, y + r, x - r, y], INK, WHITE, 2);
  }
}

export function figure(c: Brush, f: Fighter, self: boolean, ally: boolean, marked: boolean, heading=f.angle) {
  c.save();
  c.rotate(heading);
  marker(c, 0, 0, 19, self, ally);
  path(c, [23, -5, 34, 0, 23, 5], WHITE);
  if (f.attack > 0.23) circle(c, 39, 0, 2, WHITE);
  c.restore();
  if (marked) path(c, [-6, -26, 0, -32, 6, -26], null, WHITE, 2);
  if (f.stun || f.root || f.over) path(c, [-6, 27, 6, 39, 0, 33, 6, 27, -6, 39], null, WHITE, 2);
  if (f.slow || f.invis || f.scan) path(c, [-6, 27, 0, 33, 6, 27], null, WHITE, 2);
}

export function meter(c: Brush, x: number, y: number, w: number, h: number, progress: number) {
  c.strokeStyle = '#fff';
  c.lineWidth = 1;
  c.strokeRect(x, y, w, h);
  rect(c, x + 2, y + 2, Math.max(0, Math.min(1, progress)) * (w - 4), h - 4, WHITE);
}
export function dial(c: Brush, x: number, y: number, r: number, progress: number) {
  c.beginPath();
  c.arc(x, y, r, -Math.PI / 2, Math.PI * (Math.min(1, Math.max(0, progress)) * 2 - 0.5));
  c.lineWidth = 2;
  c.strokeStyle = '#fff';
  c.stroke();
}

export function dots(c: Brush, x: number, y: number, count: number, active = count, spacing = 10) {
  for (let i = 0; i < count; i++)
    circle(c, x + (i - (count - 1) / 2) * spacing, y, 2.5, i < active ? WHITE : INK, i < active ? null : WHITE);
}

export function stipple(c: Brush, x: number, y: number, r: number, dense: boolean) {
  c.save();
  c.translate(x, y);
  if (dense) c.setLineDash([4, 6]);
  circle(c, 0, 0, r, null, WHITE, 1);
  const step = dense ? 10 : 18;
  c.fillStyle = '#fff';
  for (let j = -r + step; j < r; j += step) {
    const half = Math.sqrt(r * r - j * j);
    for (let i = -half + step / 2; i < half; i += step) c.fillRect(i, j, 2, 2);
  }
  c.restore();
}
