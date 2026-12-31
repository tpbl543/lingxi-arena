import type { Entity, Point } from '../../../shared/battle';
import { arenas } from '../../../shared/maps';
import { basic, configure, INK, options, path, rect, type RenderOptions } from './brush';
import { fracture, rubble, timber } from './materials';
import { vehicle } from './vehicle';
import { foreground } from './occlusion';
import { groundSkew, projectHeight } from './projection';

type Brush = CanvasRenderingContext2D;

// The footprint never moves. Only the roof is lifted towards the top of the screen.
export function wallLift(wall: Entity) {
  if (wall.hp <= 0) return 0;
  switch (wall.type) {
    case 'building': return projectHeight(47);
    case 'ice': return projectHeight(26);
    case 'barricade': return projectHeight(28);
    case 'car': return projectHeight(wall.postKind === 'train' ? 58 : 35);
    default: return projectHeight(32);
  }
}

export function behindWall(actor: Point, wall: Entity) {
  if (wall.hp <= 0) return false;
  const left = wall.x - wall.w / 2, top = wall.y - wall.h / 2;
  if (actor.y >= top + wall.h || (actor.y > top && actor.x >= left)) return false;
  // In world space a vertical screen ray crosses the slab toward the right.
  // Include a margin for the roof lip and sprite width, then clip to real pixels.
  const start = Math.max(0, top - actor.y);
  const end = Math.min(wallLift(wall) + 22, top + wall.h - actor.y);
  return start < end && actor.x + end * groundSkew > left - 26 && actor.x + start * groundSkew < left + wall.w + 26;
}

// Both ends of the near edge have the same depth.
export function wallLayers(walls: readonly Entity[], visible: readonly Point[]) {
  return walls.map(wall => ({
    wall,
    depth: wall.y + wall.h / 2,
    covered: visible.filter(actor => behindWall(actor, wall)),
  })).sort((a, b) => a.depth - b.depth);
}

function facade(c: Brush, wall: Entity, lift: number, map: number) {
  const w = wall.w;
  const tint = arenas[map].color;
  const ice = wall.type === 'ice';
  if (wall.type === 'box') return timber(c, w, lift, false);
  const face = c.createLinearGradient(0, 0, 0, lift);
  face.addColorStop(0, ice ? '#277ca8' : '#12162c');
  face.addColorStop(.34, ice ? '#67d5ec' : '#485570');
  face.addColorStop(1, ice ? '#296798' : '#1a2034');
  rect(c, 0, 0, w, lift, face);
  if (ice) {
    for (let x = 0; x < w; x += 32) {
      const end = Math.min(w, x + 32);
      path(c, [x, 0, end, 0, (x + end) / 2, lift], '#ddffff58');
      path(c, [x, 0, (x + end) / 2, lift, x, lift], '#254e9677');
    }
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
        rect(c, x + 3, 7, span - 14, lift - 18, tint + '52');
        rect(c, x + 3, 7, span - 14, 3, tint + 'b0');
        rect(c, x + span * .52 - 5, 7, 1.5, lift - 18, '#121d34');
        rect(c, x + 3, lift - 10, span - 14, 1.5, '#050a1abf');
      } else {
        for (const end of [x + 2, x + span - 13]) rect(c, end, 7, 3, 3, '#9fadc4');
      }
    }
  }
  rect(c, 0, lift - 2, w, 2, '#080c22ad');
  rect(c, 0, 0, 2, lift - 2, '#ffffff57');
  rect(c, w - 3, 0, 3, lift - 2, '#060b2060');
}

// The receding face is narrow, so only the large panels and edge lighting survive.
function side(c: Brush, wall: Entity, lift: number, map: number) {
  const ice = wall.type === 'ice', wood = wall.type === 'box';
  const h = wall.h;
  rect(c, 0, 0, h, lift, ice ? '#24709b' : wood ? '#67352c' : '#191f36');
  rect(c, 0, 2, h, lift * .32, ice ? '#a2fcff99' : wood ? '#ff97563d' : arenas[map].color + '24');
  const panels = Math.max(1, Math.round(h / (wood ? 22 : 48)));
  for (let i = 0; i < panels; i++)
    rect(c, i * h / panels, 1, 4, lift - 2, '#050a2070');
  rect(c, 0, lift - 3, h, 3, '#06091d88');
  rect(c, 0, 0, 4, lift, '#ffffff42');
}

export function blockDamage(c: Brush, b: Entity, raised = false) {
  const { w, h } = b;
  if (b.hp < b.max) {
    rect(c, w / 2 - 18, h - 6, 36, 4, INK);
    rect(c, w / 2 - 18, h - 6, (36 * b.hp) / b.max, 3, '#ffb565');
    if (b.hp < b.max * 0.55) {
      if (raised) fracture(c, w, h, b.type === 'car');
      else path(c, [w * 0.54, 0, w * 0.49, 12, w * 0.6, 21, w * 0.45, 28], null, INK, 3);
    }
  }
}

// A bounded cache of just the static geometry. Never store damage, highlights,
// occupants or shadows in the solid which is used for silhouette clipping.
type Tiles = { map: number; pixels: number; entries: Map<string, HTMLCanvasElement> };
const tiles = new WeakMap<RenderOptions, Tiles>();

export function releaseWalls(policy: RenderOptions) {
  const cache = tiles.get(policy);
  if (!cache) return;
  for (const tile of cache.entries.values()) tile.width = 0;
  tiles.delete(policy);
}

function solid(c: Brush, wall: Entity, map: number, bounds: { x: number; y: number; w: number; h: number },
  paint: (target: Brush) => void) {
  const doc = c.canvas?.ownerDocument;
  if (!doc || wall.type === 'ice') return paint(c);
  const policy = options(c);
  let cache = tiles.get(policy);
  if (!cache || cache.map !== map) {
    if (cache) releaseWalls(policy);
    cache = { map, pixels: 0, entries: new Map() };
    tiles.set(policy, cache);
  }
  const colored = wall.type === 'car' || (wall.type === 'building' && (map === 0 || map === 4));
  const key = [wall.type, wall.postKind, wall.w, wall.h, colored ? wall.style : 0].join('/');
  const { x, y, w, h } = bounds;
  let tile = cache.entries.get(key);
  const density = Math.min(2, 512 / Math.max(w, h));
  if (!tile) {
    const width = Math.ceil(w * density), height = Math.ceil(h * density);
    if (cache.pixels + width * height > 2_500_000) return paint(c);
    tile = doc.createElement('canvas');
    tile.width = width;
    tile.height = height;
    const target = tile.getContext('2d');
    if (!target || target.isContextLost?.()) return paint(c);
    configure(target, policy);
    target.lineJoin = 'round';
    target.setTransform(density, 0, 0, density, -x * density, -y * density);
    paint(target);
    cache.pixels += width * height;
    cache.entries.set(key, tile);
    tile.addEventListener('contextlost', () => {
      if (cache.entries.delete(key)) cache.pixels -= width * height;
    }, { once: true });
  }
  c.drawImage(tile, x, y, tile.width / density, tile.height / density);
}

// Sun from the upper left. Keep the penumbra and contact shadow on the
// ground so neither the hit flash nor an actor's outline can cover them.
export function wallFootprint(c: Brush, wall: Entity) {
  if (basic(c)) return;
  const { w, h } = wall;
  const lift = wallLift(wall);
  if (!lift) return rubble(c, wall.x, wall.y, w, h, wall.type === 'box');
  const car = wall.type === 'car';
  c.save();
  c.translate(wall.x - w / 2, wall.y + h / 2);
  const dx = lift * .65, dy = lift * .54;
  const cut = car ? Math.min(w, h) * .16 : 1;
  for (const spread of [5, 2, 0]) {
    const x = w + dx + spread, y = dy + spread;
    path(c, [0, -cut, cut, 0, w, 0, w, cut - h, x, dy + cut - h, x, y - cut, x - cut, y, dx + cut, y],
      spread ? '#03092125' : '#050d2345');
  }
  const contact = c.createLinearGradient(0, -3, 0, 8);
  contact.addColorStop(0, '#020617bb');
  contact.addColorStop(1, '#02061700');
  rect(c, cut, -3, w - cut, 11, contact);
  rect(c, w, -h + cut, 3, h - cut, '#04071855');
  c.restore();
}

// Supply only the actors that passed the current viewer's visibility filter.
export function raisedBlock(
  c: Brush, wall: Entity, covered: readonly Point[], roof: (target: Brush) => void, map = 0,
) {
  const lift = wallLift(wall);
  if (!lift || basic(c)) return roof(c);
  const { w, h } = wall;
  const left = wall.x - w / 2, bottom = wall.y + h / 2;
  const roofX = -lift * groundSkew;
  const car = wall.type === 'car';
  const bounds = { x: left + roofX - 8, y: bottom - h - lift - 14, w: w - roofX + 16, h: h + lift + 22 };
  function geometry(target: Brush) {
    target.save();
    if (car) {
      target.translate(left, bottom - h);
      vehicle(target, w, h, lift, wall.style, wall.postKind === 'train');
    } else {
      target.translate(roofX, -lift);
      target.save();
      target.transform(0, -1, groundSkew, 1, left + w, bottom);
      side(target, wall, lift, map);
      target.restore();
      target.save();
      target.transform(1, 0, groundSkew, 1, left, bottom);
      facade(target, wall, lift, map);
      target.restore();
      roof(target);
      path(target, [left, bottom-h, left+w, bottom-h, left+w, bottom], null, '#e4f1ff66', 1.25);
    }
    target.restore();
  }
  foreground(c, bounds, covered, target => solid(target, wall, map, bounds, geometry), !!wall.flash);
  if (wall.hp < wall.max) {
    c.save();
    c.translate(left + roofX, bottom - h - lift * (car ? .6 : 1));
    blockDamage(c, wall, true);
    c.restore();
  }
}
