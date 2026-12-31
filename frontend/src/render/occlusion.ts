import type { Point } from '../../../shared/battle';
import { actorFrame } from '../../../models/runtime/stage';
import { basic, configure, options } from './brush';
import { groundScale, skewGround, upright } from './projection';

// Only the body goes into this tile. Rings, nameplates and particles must never
// become part of the silhouette. Keep a few pixels clear around the pose.
const density = 1.5;
const size = Math.ceil(actorFrame.width * density) + 12;
const left = -size / (2 * density);
const top = actorFrame.y * groundScale - 6 / density;
const side = size / density;
const offsets = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [2, -2], [-2, 2], [-2, -2]];

function surface(c: CanvasRenderingContext2D, width = size, height = size) {
  const canvas = c.canvas.ownerDocument.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d');
}

type Layer = CanvasRenderingContext2D;
export type BodyMask = (target: Layer) => void;
let body: Layer | null;
let mask: Layer | null;
const outlines = new WeakMap<Point, Layer>();

function prepareTile(target: Layer, c: Layer) {
  configure(target, options(c));
  target.resetTransform();
  target.clearRect(0, 0, size, size);
  target.setTransform(density, 0, 0, density * groundScale, -left * density, -top * density);
}

// The mask uses the same projected roots as the main scene. Remove only the
// occluded part of this pose and keep its rim only where blades cover it.
function maskBody(tile: Layer, actor: Point, rim: Layer, paint: BodyMask) {
  mask ??= surface(tile);
  if (!mask || mask.isContextLost?.()) return;
  prepareTile(mask, tile);
  skewGround(mask);
  mask.translate(-actor.x, -actor.y);
  paint(mask);
  tile.save();
  tile.resetTransform();
  tile.globalCompositeOperation = 'destination-out';
  tile.drawImage(mask.canvas, 0, 0);
  mask.save();
  mask.resetTransform();
  mask.globalCompositeOperation = 'source-in';
  mask.drawImage(rim.canvas, 0, 0);
  mask.restore();
  tile.globalCompositeOperation = 'source-over';
  tile.drawImage(mask.canvas, 0, 0);
  tile.restore();
}

// The caller supplies an already upright actor and the exact frame selected by
// the renderer. No second pose evaluation, worker request or pixel readback.
export function captureBody(c: Layer, actor: Point | undefined, color: string, paint: (target: Layer) => void, hurt = 0, occlude?: BodyMask) {
  const rim = actor && (outlines.get(actor) ?? surface(c));
  body ??= surface(c);
  if (!body || body.isContextLost?.() || (actor && (!rim || rim.isContextLost?.()))) {
    if (actor) outlines.delete(actor);
    return paint(c);
  }
  prepareTile(body, c);
  paint(body);
  if (hurt > 0) {
    // Tint only the opaque pixels of this pose. Keep gaps and the floor clear.
    body.save();
    body.resetTransform();
    body.globalCompositeOperation = 'source-atop';
    body.globalAlpha = .68 * hurt;
    body.fillStyle = '#ff243f';
    body.fillRect(0, 0, size, size);
    body.restore();
  }
  if (actor && rim) {
    rim.save();
    rim.clearRect(0, 0, size, size);
    for (const [x, y] of offsets) rim.drawImage(body.canvas, x, y);
    rim.globalCompositeOperation = 'destination-out';
    rim.drawImage(body.canvas, 0, 0);
    rim.globalCompositeOperation = 'source-in';
    rim.fillStyle = color;
    rim.fillRect(0, 0, size, size);
    rim.restore();
    outlines.set(actor, rim);
    if (occlude) maskBody(body, actor, rim, occlude);
  }
  c.drawImage(body.canvas, left, top / groundScale, side, side / groundScale);
}

let cover: Layer | null;
type Bounds = { x: number; y: number; w: number; h: number };

// Paint the actual foreground once. Its alpha clips the hollow outline to
// roof details, including gaps between them. The scratch buffer is reused
// across walls and bounded independently of the map.
export function foreground(
  c: Layer, bounds: Bounds, actors: readonly Point[], paint: (target: Layer) => void, flash = false,
) {
  if (basic(c) || (!flash && !actors.some(actor => outlines.has(actor)))) return paint(c);
  const { x, y, w, h } = bounds;
  const scale = Math.min(density, 1024 / Math.max(w, h));
  const width = Math.ceil(w * scale), height = Math.ceil(h * scale);
  cover ??= surface(c, width, height);
  if (!cover || cover.isContextLost?.()) return paint(c);
  const sheet = cover.canvas;
  if (sheet.width < width) sheet.width = Math.ceil(width / 128) * 128;
  if (sheet.height < height) sheet.height = Math.ceil(height / 128) * 128;
  configure(cover, options(c));
  cover.save();
  cover.clearRect(0, 0, width, height);
  cover.setTransform(scale, 0, 0, scale, -x * scale, -y * scale);
  paint(cover);
  cover.globalCompositeOperation = 'source-atop';
  if (flash) {
    // A car has open wheel wells and a sloping hood. Flash its silhouette only.
    cover.fillStyle = '#ffffff78';
    cover.fillRect(x, y, w, h);
  }
  cover.shadowColor = '#081427';
  cover.shadowBlur = 2 * scale;
  for (const actor of actors) {
    const rim = outlines.get(actor);
    if (!rim) continue;
    cover.save();
    cover.translate(actor.x, actor.y);
    upright(cover);
    cover.drawImage(rim.canvas, left, top / groundScale, side, side / groundScale);
    cover.restore();
  }
  cover.restore();
  c.drawImage(sheet, 0, 0, width, height, x, y, width / scale, height / scale);
}
