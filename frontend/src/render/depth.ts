import type { Entity, Point } from '../../../shared/battle';
import { arenas } from '../../../shared/maps';
import { actorFrame } from '../../../models/runtime/stage';
import { basic, circle, configure, label, options, paintPath, path, rect, type RenderOptions } from './brush';
import { foreground } from './occlusion';
import { azimuth, depthOf, groundScale, projectHeight, rotateGround, upright } from './projection';

// A vertical column goes straight up on screen, even when the map is rotated.
const east = Math.sin(azimuth);
const south = Math.cos(azimuth);

// The footprint never moves. Only the roof is lifted towards the top of the screen.
export function wallLift(wall: Entity) {
  if (wall.hp <= 0) return 0;
  switch (wall.type) {
    case 'building': return projectHeight(37);
    case 'ice': return projectHeight(26);
    case 'barricade': return projectHeight(23);
    case 'car': return projectHeight(12);
    default: return projectHeight(17);
  }
}

export function behindWall(actor: Point, wall: Entity) {
  if (wall.hp <= 0) return false;
  const left = wall.x - wall.w / 2, top = wall.y - wall.h / 2;
  if (actor.y >= top + wall.h || (actor.y > top && actor.x >= left && actor.x <= left + wall.w)) return false;
  // Trace the visible sprite's feet toward the camera across the raised slab.
  // Allow for the roof lip and the width of the sprite near either back edge.
  const start = Math.max(0, (top - actor.y) / south);
  const end = Math.min(wallLift(wall) + 22, (top + wall.h - actor.y) / south);
  return start < end && actor.x + end * east > left - 26 && actor.x + start * east < left + wall.w + 26;
}

// A long rotated wall can straddle the depth of a fighter behind its far end.
// Draw it after all the covered bodies, even when the near corner sorts earlier.
export function wallLayers(walls: readonly Entity[], visible: readonly Point[]) {
  return walls.map(wall => {
    const covered = visible.filter(actor => behindWall(actor, wall));
    let depth = depthOf(wall) + (wall.h * south - wall.w * east) / 2;
    for (const actor of covered) depth = Math.max(depth, depthOf(actor));
    return { wall, depth, covered };
  }).sort((a, b) => a.depth - b.depth);
}

function facade(c: CanvasRenderingContext2D, wall: Entity, lift: number, map: number) {
  const w = wall.w;
  const tint = arenas[map].color;
  const ice = wall.type === 'ice';
  const wood = wall.type === 'box';
  const face = c.createLinearGradient(0, 0, 0, lift);
  face.addColorStop(0, ice ? '#277ca8' : wood ? '#6d3528' : '#12162c');
  face.addColorStop(.34, ice ? '#67d5ec' : wood ? '#ba6b39' : '#485570');
  face.addColorStop(1, ice ? '#296798' : wood ? '#66352e' : '#1a2034');
  rect(c, 0, 0, w, lift, face);
  if (ice) {
    for (let x = 0; x < w; x += 32) {
      const end = Math.min(w, x + 32);
      path(c, [x, 0, end, 0, (x + end) / 2, lift], '#ddffff58');
      path(c, [x, 0, (x + end) / 2, lift, x, lift], '#254e9677');
    }
  } else if (wood) {
    for (let x = 3; x < w; x += 12) rect(c, x, 2, 2, lift - 3, '#502a29a0');
    for (const x of [1, w - 7]) rect(c, x, 1, 6, lift - 2, '#f0974d');
    rect(c, 1, lift - 5, w - 2, 3, '#d7803d');
  } else if (wall.type === 'car') {
    for (const x of [4, w - 14]) rect(c, x, 0, 10, lift, '#0c0e21');
    rect(c, 0, 1, w, 4, '#8295aa');
  } else {
    const building = wall.type === 'building';
    if (building) rect(c, 0, 0, w, lift, arenas[map].floor + '86');
    const count = Math.max(1, Math.round(w / 36));
    const span = w / count;
    for (let i = 0; i < count; i++) {
      const x = span * i + 4;
      rect(c, x, 4, span - 8, lift - 10, '#101728a8');
      rect(c, x, 4, 2, lift - 10, '#05092180');
      rect(c, x, lift - 6, span - 8, 1, '#ffffff38');
      if (building) {
        rect(c, x + 4, 8, span - 16, 4, tint + 'bf');
        rect(c, x + 4, 14, span - 16, 6, tint + '37');
      } else {
        for (const end of [x + 2, x + span - 13]) rect(c, end, 7, 3, 3, '#9fadc4');
      }
    }
  }
  rect(c, 0, lift - 2, w, 2, '#080c22ad');
  rect(c, 0, 0, 2, lift - 2, '#ffffff57');
  rect(c, w - 3, 0, 3, lift - 2, '#060b2060');
  if (wall.flash) rect(c, 0, 0, w, lift, '#ffffff70');
}

// The receding face is narrow, so only the large panels and edge lighting survive.
function side(c: CanvasRenderingContext2D, wall: Entity, lift: number, map: number) {
  const ice = wall.type === 'ice', wood = wall.type === 'box';
  const h = wall.h;
  rect(c, 0, 0, h, lift, ice ? '#24709b' : wood ? '#67352c' : '#191f36');
  rect(c, 0, 2, h, lift * .32, ice ? '#a2fcff99' : wood ? '#ff97563d' : arenas[map].color + '24');
  const panels = Math.max(1, Math.round(h / (wood ? 22 : 48)));
  for (let i = 0; i < panels; i++)
    rect(c, i * h / panels, 1, 4, lift - 2, '#050a2070');
  rect(c, 0, lift - 3, h, 3, '#06091d88');
  rect(c, 0, 0, 4, lift, '#ffffff42');
  if (wall.flash) rect(c, 0, 0, h, lift, '#ffffff70');
}

// Supply only the actors that passed the current viewer's visibility filter.
export function raisedBlock(
  c: CanvasRenderingContext2D, wall: Entity, covered: readonly Point[], roof: (target: CanvasRenderingContext2D) => void, map = 0,
) {
  const lift = wallLift(wall);
  if (!lift || basic(c)) return roof(c);
  const { w, h } = wall;
  const left = wall.x - w / 2;
  const bottom = wall.y + h / 2;
  const roofX = -lift * east, roofY = -lift * south;
  // Sun from the upper left, a short cast shadow and a stronger contact shadow.
  c.save();
  c.translate(left, bottom);
  const dx = lift * .5, dy = lift * .38;
  path(c, [0, 0, w, 0, w, -h, w + dx, dy - h, w + dx, dy, dx, dy], '#060c2459');
  rect(c, 1, -2, w + 3, 6, '#04071864');
  rect(c, w, -h, 4, h, '#04071864');
  c.restore();
  // Keep the cast shadow outside the mask. Only the solid structure covers a body.
  const bounds = { x: left + roofX - 20, y: bottom - h + roofY - 20, w: w - roofX + 40, h: h - roofY + 40 };
  foreground(c, bounds, covered, c => {
    c.save();
    c.translate(roofX, roofY);
    // With a level baseline the side is edge-on. A singular transform can
    // otherwise leave a stray seam on the right of a box.
    if (east !== 0) {
      c.save();
      c.transform(0, -1, east, south, left + w, bottom);
      side(c, wall, lift, map);
      c.restore();
    }
    c.save();
    c.transform(1, 0, east, south, left, bottom);
    facade(c, wall, lift, map);
    c.restore();
    roof(c);
    // Existing roof details, damage and health remain attached to the raised surface.
    path(c, [left, bottom - h, left, bottom - 4, left + 4, bottom, left + w, bottom], null, '#ffffff40', 1.5);
    c.restore();
  });
}

// Match the projected model's headroom. Both the blades and the model undo
// ground foreshortening, while the root positions stay on the original disc.
const grassHeight = Math.ceil(-actorFrame.y * 1.12);
const rows = 7;
const rowY = (r: number, i: number) => (i * 2 + 1 - rows) * r / rows;

function reeds(c: CanvasRenderingContext2D, radius: number, row: number, near?: number) {
  const y = rowY(radius, row);
  const reach = Math.sqrt(radius * radius - y * y) - 5;
  const count = Math.ceil(reach / 7);
  const shades = ['#2a8767', '#328960', '#25836a', '#42a571', '#369873'];
  for (let i = 0; i < count; i++) {
    const seed = i * 13 + row * 31;
    const root = ((2 * i + 1) / count - 1) * reach + 3 * Math.cos(seed);
    if (near !== undefined && Math.abs(root - near) > 66) continue;
    // Tall, lightly bowed centre blades interleaved with shorter leaves at the roots.
    const h = grassHeight * (.94 + .06 * Math.sin(seed * .73));
    for (const side of [0, -1, 1]) {
      const x = root + side * 3;
      const height = side ? h * (.55 + .29 * Math.cos(seed + side)) : h;
      const tip = x + (side ? 13 * side : 0) + 11 * Math.sin(seed + side);
      const bend = x + (tip - x) * .15;
      const top = y - height;
      c.beginPath();
      c.moveTo(x - 6, y);
      c.quadraticCurveTo(bend - 9, y - height * .76, tip, top);
      c.quadraticCurveTo(bend + 9, y - height * .68, x + 6, y);
      c.closePath();
      paintPath(c, shades[(seed + side + 1) % shades.length], '#0c543f68');
      c.beginPath();
      c.moveTo(x, y);
      c.quadraticCurveTo(bend - 1, y - height * .67, tip, top);
      c.quadraticCurveTo(bend - 8, y - height * .73, x, y);
      paintPath(c, side ? '#9af19950' : '#caffac7a');
    }
  }
}

// A single strip atlas per render policy and map radius. No viewer or occupant
// state is baked in. Rasterize in screen proportions to avoid wasting pixels.
const foliage = new WeakMap<RenderOptions, Map<number, HTMLCanvasElement>>();
const density = 1.5;
const strip = Math.ceil(grassHeight * groundScale * density) + 4;
function grassAtlas(c: CanvasRenderingContext2D, radius: number) {
  const policy = options(c);
  let cache = foliage.get(policy);
  if (!cache) foliage.set(policy, cache = new Map());
  const cached = cache.get(radius);
  if (cached) return cached;
  const canvas = c.canvas?.ownerDocument?.createElement('canvas');
  if (!canvas) return;
  canvas.width = Math.ceil((radius + 24) * density) * 2;
  canvas.height = rows * strip;
  const target = canvas.getContext('2d');
  if (!target || target.isContextLost?.()) return;
  configure(target, policy);
  for (let i = 0; i < rows; i++) {
    const bottom = (i + 1) * strip - 2;
    target.setTransform(density, 0, 0, density * groundScale, canvas.width / 2, bottom - rowY(radius, i) * density * groundScale);
    reeds(target, radius, i);
  }
  canvas.addEventListener('contextlost', () => cache.delete(radius));
  cache.set(radius, canvas);
  return canvas;
}

function grass(c: CanvasRenderingContext2D, patch: Entity, actor?: Point) {
  const { x, y, r } = patch;
  const atlas = grassAtlas(c, r);
  c.save();
  c.translate(x, y);
  upright(c);
  if (!actor) {
    circle(c, 5, 6, r, '#060c2459');
    circle(c, 0, 0, r, '#14483fc9');
  }
  const alpha = c.globalAlpha;
  for (let i = 0; i < rows; i++) {
    const root = rowY(r, i);
    if (actor) {
      // Blend the nearest row in as the feet pass its roots. Only redraw a
      // local strip so one player entering the grass never fades a whole patch.
      const depth = root - actor.y;
      const weight = Math.min(1, .5 + depth * rows / (2 * r));
      if (weight <= 0 || depth > grassHeight + 12) continue;
      c.globalAlpha = alpha * weight;
    }
    if (!atlas) {
      reeds(c, r, i, actor?.x);
      continue;
    }
    const mid = atlas.width / 2;
    const start = actor ? Math.max(0, mid + (actor.x - 66) * density) : 0;
    const end = actor ? Math.min(atlas.width, mid + (actor.x + 66) * density) : atlas.width;
    if (start < end) c.drawImage(atlas, start, i * strip, end - start, strip,
      (start - mid) / density, root - (strip - 2) / (density * groundScale),
      (end - start) / density, strip / (density * groundScale));
  }
  if (!actor) {
    circle(c, 0, 0, r, null, '#a1f5bd9a', 2);
    label(c, '隐蔽', 0, r - 16, 13, '#bcffdf', 'center', 3);
  }
  c.restore();
}

export function raisedGrass(
  c: CanvasRenderingContext2D, brush: readonly Entity[], inView?: (x: number, y: number, r: number) => boolean,
) {
  if (basic(c)) return;
  for (const patch of brush)
    if (!inView || inView(patch.x, patch.y, patch.r + grassHeight)) grass(c, patch);
}

// The caller has already filtered hidden actors. Nothing here queries battle state.
export function nearGrass(actor: Point, patch: Entity) {
  return Math.hypot(actor.x - patch.x, actor.y - patch.y) <= patch.r + 20;
}
export function grassEdge(c: CanvasRenderingContext2D, brush: readonly Entity[], actor: Point) {
  if (basic(c)) return;
  for (const patch of brush) {
    if (!nearGrass(actor, patch)) continue;
    const local = rotateGround(actor.x - patch.x, actor.y - patch.y);
    const reach = grassHeight + 40;
    foreground(c, { x: actor.x - 112, y: actor.y - reach, w: 224, h: reach * 2 }, [actor],
      target => grass(target, patch, local));
  }
}
