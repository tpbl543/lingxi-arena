import { clamp, type Point } from '../../../shared/battle';
import { viewWidth, viewHeight, WORLD } from '../../../shared/maps';
import { pitch, groundScale } from '../../../models/runtime/stage';

export { pitch, groundScale };

// Parallel projection: horizontal edges stay level and the receding axis
// leans 10 degrees right on screen, after the pitch compresses depth.
export const groundSkew = groundScale * Math.tan(10 * Math.PI / 180);
export const bodyHeight = 96 * Math.cos(pitch) + 9;
export const projectHeight = (z: number) => z * Math.cos(pitch) / groundScale;

export function projectGround(x: number, y: number): Point {
  return { x: x - groundSkew * y, y };
}

// Apply after scaling by the pitch. Undo just the shear at a sprite's feet.
export function skewGround(c: CanvasRenderingContext2D) {
  c.transform(1, 0, -groundSkew, 1, 0, 0);
}

export function upright(c: CanvasRenderingContext2D) {
  c.transform(1, 0, groundSkew, 1, 0, 0);
}

function unproject(x: number, y: number, scale: number): Point {
  if (scale === 1) return { x, y };
  const depth = y / scale;
  return { x: x + groundSkew * depth, y: depth };
}

export function groundDirection(x: number, y: number, scale: number) {
  const point = unproject(x, y, scale);
  return Math.atan2(point.y, point.x);
}

export function screenDirection(angle: number, scale: number) {
  if (scale === 1) return angle;
  const direction = projectGround(Math.cos(angle), Math.sin(angle));
  return Math.atan2(direction.y * scale, direction.x);
}

// The 3D model camera already applies the pitch. Match the ground direction
// without shearing the model itself or applying the pitch a second time.
export function modelHeading(angle: number) {
  const direction = projectGround(Math.cos(angle), Math.sin(angle));
  return Math.atan2(direction.y, direction.x);
}

// Keep the analog stick's deflection. Only its on-screen direction changes.
export function stickVector(x: number, y: number, scale: number): Point {
  if (scale === 1 || (!x && !y)) return { x, y };
  const point = unproject(x, y, scale);
  const ratio = Math.hypot(x, y) / Math.hypot(point.x, point.y);
  return { x: point.x * ratio, y: point.y * ratio };
}

export interface GroundView extends Point {
  s: number;
  groundY: number;
}

export function fieldCamera(w: number, h: number, focus: Point, tilted: boolean, look: Point, zoom = 1): GroundView {
  const groundY = tilted ? groundScale : 1;
  // Inverse projection extends the viewport horizontally at opposite corners.
  const spanY = h / groundY;
  const spanX = tilted ? w + groundSkew * spanY : w;
  const nominal = clamp(Math.max(w / viewWidth, h / viewHeight), .64, 2.5);
  const s = Math.max(spanX / WORLD, spanY / WORLD, nominal * zoom);
  const halfW = spanX / (2 * s), halfH = spanY / (2 * s);
  const x = clamp(focus.x, halfW, WORLD - halfW);
  const y = clamp(focus.y, halfH, WORLD - halfH);
  if (!tilted) return { x, y, groundY, s };
  const shift = unproject(clamp(look.x, -w * .38, w * .38) / s, clamp(look.y, -h * .38, h * .38) / s, groundY);
  return {
    x: clamp(x + shift.x, halfW, WORLD - halfW),
    y: clamp(y + shift.y, halfH, WORLD - halfH),
    s,
    groundY,
  };
}

export function groundPosition(view: GroundView, dx: number, dy: number): Point {
  const delta = unproject(dx / view.s, dy / view.s, view.groundY);
  return { x: view.x + delta.x, y: view.y + delta.y };
}

export function screenOffset(view: GroundView, p: Point): Point {
  const x = (p.x - view.x) * view.s, y = (p.y - view.y) * view.s;
  if (view.groundY === 1) return { x, y };
  const relative = projectGround(x, y);
  return { x: relative.x, y: relative.y * view.groundY };
}

// At an oblique corner the largest viewport inside the square can exclude a
// fighter on its boundary. Shift just far enough to show the feet and name.
// Leave intentional look-ahead intact when the player drags the camera.
export function followSubject(view: GroundView, subject: Point, w: number, h: number, look: Point): GroundView {
  if (view.groundY === 1) return view;
  const focus = screenOffset(view, subject);
  const side = w / 2 - Math.min(.24 * w, 52 * view.s);
  const top = -h / 2 + Math.min(.38 * h, 128 * view.s);
  const bottom = h / 2 - Math.min(.25 * h, 74 * view.s);
  const x = clamp(focus.x, -side - Math.max(0, look.x), side - Math.min(0, look.x));
  const y = clamp(focus.y, top - Math.max(0, look.y), bottom - Math.min(0, look.y));
  if (x === focus.x && y === focus.y) return view;
  return { ...view, ...groundPosition(view, focus.x - x, focus.y - y) };
}
