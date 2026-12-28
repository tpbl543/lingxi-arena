import { bushes, midX, type Point } from '../../../../shared/city/map';
import { crateHealth, type Match } from '../../../../shared/city/match';
import { behindWall, raisedBlock } from '../depth';
import { circle, INK, paintPath, path, rect, TEAM_COLORS } from '../brush';
import { foreground } from '../occlusion';
import { bodyHeight, groundScale, groundSkew, upright } from '../projection';

type C = CanvasRenderingContext2D;
type Block = Match['walls'][number];
type Patch = (typeof bushes)[number];
export type Layer = { y: number; render: () => void };
type OnScreen = (p: Point, margin: number) => boolean;

function roof(c: C, wall: Block) {
  const { w, h, kind, hp } = wall;
  c.save();
  c.translate(wall.x - w / 2, wall.y - h / 2);
  rect(c, -2, -2, w + 4, h + 4, '#10172d');
  if (kind === 'crate') {
    rect(c, 0, 0, w, h, '#7a4336');
    rect(c, 0, -4, w, h - 2, '#ffc567');
    rect(c, 4, 0, w - 8, h - 10, '#a45c37');
    for (let i = 1; i < 5; i++) rect(c, w * i / 5, 0, 2, h - 10, '#80402e');
    path(c, [3, 0, w - 3, h - 8], null, '#f79349', 7);
    path(c, [3, h - 8, w - 3, 0], null, '#ffdc81', 7);
    rect(c, w / 2 - 7, h / 2 - 11, 14, 14, '#412f43');
    rect(c, w / 2 - 3, h / 2 - 7, 6, 6, '#ffbd60');
    if (hp < crateHealth) {
      rect(c, w / 2 - 18, h - 6, 36, 5, INK);
      rect(c, w / 2 - 18, h - 6, 36 * hp / crateHealth, 3, '#ffc165');
      if (hp < crateHealth / 2) path(c, [w * .56, 0, w * .46, 13, w * .57, 21, w * .48, 34], null, INK, 3);
    }
  } else {
    const tall = kind === 'stone', tint = TEAM_COLORS[Number(wall.x > midX)];
    rect(c, 0, 0, w, h, '#252e44');
    rect(c, 0, -5, w, h - 2, tall ? '#758cad' : '#8895a6');
    rect(c, 4, -1, w - 8, h - 10, tall ? '#394f72' : '#475366');
    if (tall) {
      for (let x = 9; x < w - 12; x += 17) {
        rect(c, x, 1, 8, h - 14, '#1a2947');
        rect(c, x + 1, 1, 2, h - 14, '#5d7899');
      }
      for (const y of [3, h - 20]) {
        rect(c, 0, y, w, 8, '#192743');
        rect(c, 4, y + 1, w - 8, 2, tint + 'c8');
        for (const x of [9, w - 9]) circle(c, x, y + 5, 2, '#91b4c7', '#0d1937');
      }
      if (w >= 130) {
        const x = w / 2, y = h / 2 - 5;
        rect(c, x - 19, y - 12, 38, 24, '#1b2c45');
        path(c, [x - 12, y + 5, x, y - 5, x + 12, y + 5], null, tint, 3);
      }
    } else {
      for (let y = 12; y < h - 27; y += 18) {
        rect(c, 8, y, w - 16, 7, '#303949');
        rect(c, 8, y + 7, w - 16, 2, '#788499');
      }
      for (const y of [-1, h - 20]) {
        rect(c, 3, y, w - 6, 10, INK);
        for (let x = 6; x < w - 18; x += 18)
          path(c, [x, y + 10, x + 7, y, x + 15, y, x + 8, y + 10], '#ffce53');
      }
    }
  }
  c.restore();
}

const bladeHeight = Math.ceil((bodyHeight + 24) / groundScale);
const rows = 6;
const strips = new Map<number, HTMLCanvasElement[]>();
function reedStrip(c: C, width: number, row: number) {
  const atlas = strips.get(width) ?? [];
  if (atlas[row]) return atlas[row];
  const tile = c.canvas.ownerDocument.createElement('canvas');
  const scale = 1.5;
  tile.width = Math.ceil((width + 34) * scale);
  tile.height = Math.ceil((bladeHeight + 4) * scale * groundScale);
  const b = tile.getContext('2d')!;
  b.setTransform(scale, 0, 0, scale * groundScale, tile.width / 2, tile.height - 1);
  for (let i = 0; i < Math.ceil(width / 13); i++) {
    const n = i * 13 + row * 31;
    const root = -width / 2 + 6 + i * 13 + Math.sin(n) * 3;
    const height = bladeHeight * (.88 + .11 * Math.sin(n * .71));
    for (const side of [0, -1, 1]) {
      const x = root + side * 3;
      const tip = x + 10 * side + Math.sin(n + side) * 10;
      const y = -height * (side ? .63 + .21 * Math.sin(n) : 1);
      b.beginPath();
      b.moveTo(x - 7, 0);
      b.quadraticCurveTo(x - 10, y * .66, tip, y);
      b.quadraticCurveTo(x + 10, y * .55, x + 7, 0);
      b.closePath();
      paintPath(b, ['#247860', '#318d66', '#248569', '#40a574', '#31936f'][(n + side + 1) % 5], '#0c543f88');
      b.beginPath();
      b.moveTo(x, 0);
      b.quadraticCurveTo(x - 1, y * .66, tip, y);
      b.quadraticCurveTo(x - 8, y * .66, x, 0);
      paintPath(b, side ? '#aeff9a46' : '#cffab574');
    }
  }
  atlas[row] = tile;
  strips.set(width, atlas);
  return tile;
}

// Unlike the circular patches in the main arena, these roots follow the exact
// rectangular hiding zones. Only the rows in front of a player occlude them.
function reeds(c: C, b: Patch, y: number, row: number, covered: Point[]) {
  const span = b.w + 34;
  const h = bladeHeight + 4;
  const bounds = { x: b.x - span / 2 - h * groundSkew, y: y - h, w: span + h * groundSkew, h: h + 2 };
  foreground(c, bounds, covered, target => {
    target.save();
    target.translate(b.x, y);
    upright(target);
    target.drawImage(reedStrip(target, b.w, row), -span / 2, -h, span, h);
    target.restore();
  });
}

export function coverLayers(c: C, s: Match, visible: Point[], onScreen: OnScreen, layers: Layer[]) {
  const covered = new Set<Point>();
  for (const b of s.walls) {
    if (!onScreen(b, Math.max(b.w, b.h))) continue;
    const wall = { ...b, type: b.kind === 'crate' ? 'box' : b.kind === 'low' ? 'barricade' : 'building' };
    const behind = visible.filter(p => behindWall(p, wall));
    for (const p of behind) covered.add(p);
    layers.push({
      y: b.y + b.h / 2,
      render: () => raisedBlock(c, wall, behind, target => roof(target, b)),
    });
  }
  for (const b of bushes) {
    if (!onScreen(b, b.w + bladeHeight)) continue;
    for (let i = 0; i < rows; i++) {
      const y = b.y + b.h * ((i + 1) / rows - .5);
      const behind = visible.filter(p => p.y < y && y - p.y < bladeHeight &&
        Math.abs(p.x - b.x + (y - p.y) * groundSkew) <= b.w / 2 + 32);
      for (const p of behind) covered.add(p);
      layers.push({ y, render: () => reeds(c, b, y, i, behind) });
    }
  }
  return covered;
}
