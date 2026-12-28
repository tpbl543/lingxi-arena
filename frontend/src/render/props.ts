import type { Entity, Tower } from '../../../shared/battle';
import { basic, circle, glow, INK, path, rect, WHITE } from './brush';
import { groundScale, projectHeight, upright } from './projection';

type Brush = CanvasRenderingContext2D;

// Footprints stay on the ground. The icon faces the camera, so a round coin
// doesn't flatten with the map and its emblem is still legible on small screens.
function lift(c: Brush, x: number, y: number, radius: number, height: number) {
  c.save();
  c.translate(x, y);
  upright(c);
  c.save();
  c.translate(4, 3);
  c.scale(1, 0.56);
  circle(c, 0, 0, radius, '#05092548');
  circle(c, 0, 0, radius * 0.7, '#05092568');
  c.restore();
  c.translate(0, -projectHeight(height));
  c.scale(1, 1 / groundScale);
}

export function drawPickups(
  c: Brush,
  items: readonly Entity[],
  time: number,
  inView: (x: number, y: number, radius: number) => boolean,
  depth: boolean,
) {
  const raised = depth && !basic(c);
  for (const { x, y, kind } of items) {
    if (!inView(x, y, 54)) continue;
    const health = kind === 'hp';
    const color = health ? '#5cffad' : '#70ddff';
    const bob = Math.sin(time * 3 + x) * 3;
    glow(c, x, raised ? y : y + bob, 33, color + '8a');
    if (raised) {
      lift(c, x, y, 16, 22 - bob);
      circle(c, 0, 3, 15, health ? '#17654b' : '#244b8b', INK, 2);
    } else {
      c.save();
      c.translate(x, y + bob);
    }
    circle(c, 0, 0, 14, INK, color, 2);
    if (raised) {
      path(c, [-12, -3, -8, -10, 1, -13, 11, -6, 1, -5, -8, 3], '#bddfff38');
      path(c, [-12, -6, -7, -12, 0, -14], null, WHITE, 1.5);
    }
    if (health) {
      rect(c, -8, -3, 16, 6, color);
      rect(c, -3, -8, 6, 16, color);
    } else path(c, [4, -11, -7, 2, 0, 2, -3, 11, 7, -3, 1, -3], color);
    c.restore();
  }
}

// A shared raised lid and front face for cases and parcels. Call inside lift().
function caseBody(c: Brush, width: number, height: number, fill: string, edge: string) {
  const w = width / 2, h = height / 2;
  path(c, [-w, -h, -w + 4, -h - 6, w - 4, -h - 6, w, -h, w, h, -w, h], fill, INK, 2.5);
  path(c, [-w, -h, -w + 4, -h - 6, w - 4, -h - 6, w, -h], '#ffffff59');
  rect(c, -w, -h, width, 2, edge);
  rect(c, -w, h - 3, width, 3, '#0a103457');
  rect(c, w - 4, -h, 4, height, '#0a10344d');
}

export function raisedPack(c: Brush, x: number, y: number, time: number) {
  lift(c, x, y, 24, 19 + Math.sin(time * 3 + x) * 3);
  rect(c, -9, -24, 18, 10, '#6affb7');
  rect(c, -6, -21, 12, 6, INK);
  caseBody(c, 40, 26, '#138558', '#6affb7');
  rect(c, -10, -3, 20, 6, WHITE);
  rect(c, -3, -10, 6, 20, WHITE);
  c.restore();
}

export function raisedBomb(c: Brush, x: number, y: number, planted: boolean, time: number) {
  lift(c, x, y, 17, planted ? 10 : 15 + 2 * Math.sin(time * 3));
  caseBody(c, 30, 17, '#ffcf58', '#fff1aa');
  for (const dx of [-10, 8]) rect(c, dx, -9, 3, 17, '#803a2b');
  path(c, [0, -6, 6, 0, 0, 6, -6, 0], INK);
  if (planted) {
    const pulse = Math.sin(time * 9) > 0;
    circle(c, 0, -12, 3, pulse ? '#ff405e' : '#ad2b4b', INK);
    if (pulse) glow(c, 0, -12, 12, '#ff486fbf');
  }
  c.restore();
}

export function raisedMail(c: Brush, x: number, y: number, color: string, time: number) {
  lift(c, x, y, 19, 18 + 2 * Math.sin(time * 3));
  caseBody(c, 34, 21, color, '#fff2bc');
  path(c, [-17, -10, 0, 3, 17, -10], '#fff3bb', '#854a2a', 2);
  circle(c, 0, 2, 3, '#da443f', '#88282a');
  c.restore();
}

export function raisedTreasure(c: Brush, x: number, y: number, value: number, holiday: boolean, time: number) {
  const high = value >= 5, phase = time * 2.5 + x;
  lift(c, x, y, 18, 22 + 2 * Math.sin(phase));
  if (holiday) {
    const ribbon = high ? '#fffbe5' : '#ffe399';
    caseBody(c, 28, 22, high ? '#ffb130' : '#e34165', high ? '#ffe399' : '#ff9da5');
    rect(c, -14, -4, 28, 4, ribbon);
    rect(c, -3, -16, 6, 27, ribbon);
    for (const side of [-1, 1]) circle(c, 5 * side, -18, 4, null, ribbon, 3);
  } else {
    const metal = high ? '#ffc94f' : '#b5d7ed', bronze = high ? '#a24a15' : '#4c647e';
    c.scale(0.84 + Math.sin(phase) * 0.13, 1);
    circle(c, 3, 2, 16, bronze, INK, 2);
    circle(c, 0, 0, 16, metal, '#fff4c2', 2);
    circle(c, 0, 0, 12, null, bronze, 1.5);
    path(c, [0, -9, 6, 0, 0, 9, -6, 0], bronze);
    path(c, [0, -9, 6, 0, 0, 3], '#fff7cd');
    path(c, [-13, -8, -7, -14, 0, -16], null, WHITE, 2);
  }
  c.restore();
}

// Each front facet has the same XY footprint at its base and its top.
function plinth(c: Brush, r: number, base: number, top: number, color: string) {
  const y = -projectHeight(base), v = -projectHeight(top), s = r * 0.44;
  path(c, [-r, y + s, -r, v + s, r, v + s, r, y + s, s, y + r, -s, y + r], color, INK, 2);
  path(c, [-s, v + r, s, v + r, s, y + r, -s, y + r], '#121c4c61');
  path(c, [s, v + r, r, v + s, r, y + s, s, y + r], '#090e34a3');
  path(c, [-r, v - s, -s, v - r, s, v - r, r, v - s, r, v + s, s, v + r, -s, v + r, -r, v + s], '#19304a', color, 2);
  path(c, [-r, v - s, -s, v - r, s, v - r], null, '#ffffffb5', 1.5);
}

export function raisedTower(c: Brush, tower: Pick<Tower, 'x' | 'y' | 'r' | 'core'>, tint: string, time: number) {
  c.save();
  c.translate(tower.x, tower.y);
  upright(c);
  const base = tower.r * 0.7;
  circle(c, 6, 4, base, '#050a255e');
  plinth(c, base, 0, 10, tint);
  if (tower.core) {
    circle(c, 0, -projectHeight(10), 23, INK, tint, 2);
    const y = -projectHeight(32 + 3 * Math.sin(time * 3));
    c.translate(0, y);
    path(c, [0, -29, 21, -5, 18, 8, 0, 29, -18, 8, -21, -5], tint, WHITE, 2);
    path(c, [-21, -5, 0, -29, -7, 1, -18, 8], '#ffffffae');
    path(c, [-18, 8, -7, 1, 7, 1, 0, 29], '#24356373');
    path(c, [0, 29, 7, 1, 21, -5, 18, 8], '#0a153a99');
    path(c, [0, -29, 7, 1, -7, 1], '#ffffff5c');
  } else {
    plinth(c, 16, 10, 30, tint);
    rect(c, -5, -24, 10, 29, INK);
    plinth(c, 23, 30, 39, tint);
    circle(c, 0, -projectHeight(39), 11, tint, INK, 2);
    circle(c, -3, -projectHeight(39) - 3, 4, WHITE);
  }
  c.restore();
}

export function flatTower(c: Brush, x: number, y: number, tint: string) {
  c.save();
  c.translate(x, y);
  path(c, [
    -19, 18, -13, -9, -24, -16, -24, -31, -13, -31, -13, -23,
    -5, -23, -5, -31, 5, -31, 5, -23, 13, -23, 13, -31, 24, -31,
    24, -16, 13, -9, 19, 18,
  ], tint);
  rect(c, -6, 0, 12, 18, INK);
  c.restore();
}
