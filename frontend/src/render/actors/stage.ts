import { renderer } from './gpu';
import type { View } from './mesh';
import type { Pose } from './pose';

export function battle3D() {
  try {
    return localStorage.getItem('lx.originalSkin3D') === '1';
  } catch {
    return false;
  }
}
let enabled = battle3D();
export function enable3D(value: boolean) {
  enabled = value;
  try {
    localStorage.setItem('lx.originalSkin3D', value ? '1' : '0');
  } catch {
    /* session only */
  }
}
export function use3D() {
  return enabled;
}

let stage: ReturnType<typeof renderer> | undefined;
export function available() {
  if (stage === undefined) {
    const canvas = document.createElement('canvas');
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      stage = null;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      stage = renderer(canvas);
    });
    stage = renderer(canvas);
  }
  return !!stage;
}
const frames = new WeakMap<object, { time: number; id: number; tier: number; image: HTMLCanvasElement }>();
export function drawModel(
  c: CanvasRenderingContext2D,
  id: number,
  tier: number,
  p: Pose,
  view: View,
  unit?: object,
  elevation = 0,
) {
  if (!available() || !stage) return false;
  const pitch = unit ? 0.19 : elevation;
  const size = unit ? 96 / 0.72 : 390 / 0.72;
  const y = -size * (0.5 + Math.cos(pitch) * 0.36);
  const cached = unit && frames.get(unit);
  let image = cached?.image;
  if (
    !image ||
    !cached ||
    cached.id !== id ||
    cached.tier !== tier ||
    p.time < cached.time ||
    p.time - cached.time >= 1 / 31
  ) {
    try {
      stage.draw(view, p, pitch, !!unit);
    } catch (error) {
      // Local file URLs may display a sheet but disallow reading its pixels.
      if (!(error instanceof DOMException && error.name === 'SecurityError')) throw error;
      stage = null;
      return false;
    }
    if (unit) {
      if (!image) {
        image = document.createElement('canvas');
        image.width = image.height = 144;
      }
      const ctx = image.getContext('2d')!;
      ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(stage.canvas, 0, 0);
      frames.set(unit, { time: p.time, id, tier, image });
    } else image = stage.canvas;
  }
  c.drawImage(image, -size / 2, y, size, size);
  return true;
}
