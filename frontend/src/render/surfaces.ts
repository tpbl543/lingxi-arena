import { debugEvent } from '../debug';
import { daylight } from './materials';
import { WORLD } from '../../../shared/maps';
import type { Mode } from '../../../shared/protocol';
import { basic, configure, options, rect, type RenderOptions } from './brush';

type Context = CanvasRenderingContext2D;
type Floor = { key: string; context: Context };
type PaintFloor = (c: Context, map: number, mode: Mode, simple?: boolean) => void;

// Only scale backing pixels. The camera, inputs and visibility use CSS pixels.
export function pixelRatio(w: number, h: number, dpr: number, touch: boolean, limited: boolean) {
  const budget = limited ? 1920 * 1080 : touch ? 2560 * 1000 : 4096 * 1024;
  return Math.min(dpr || 1, 2, 4096 / Math.max(w, h), Math.sqrt(budget / (w * h)));
}

export function resizeSurface(canvas: HTMLCanvasElement, width: number, height: number) {
  // Shrink first on rotation to avoid an intermediate square surface.
  if (canvas.height > height) canvas.height = height;
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
}

// A restored 2D context has a valid handle but no pixels. Never reuse its old cache key.
export class BattleSurfaces {
  private readonly floors = new Map<RenderOptions, Floor>();
  private readonly lost = new WeakSet<Context>();
  private spare?: Context | null;
  private retryAt = 0;
  private repaint = 0;
  limited = false;
  revision = 0;

  constructor(private readonly redraw: () => void) {}

  private invalidate() {
    this.revision++;
    if (!this.repaint) this.repaint = requestAnimationFrame(() => {
      this.repaint = 0;
      this.redraw();
    });
  }

  watch(c: Context) {
    c.canvas.addEventListener('contextlost', () => {
      debugEvent('contextLost');
      this.lost.add(c);
      this.limit();
      this.invalidate();
    });
    c.canvas.addEventListener('contextrestored', () => {
      debugEvent('contextRestored');
      this.lost.delete(c);
      this.invalidate();
    });
  }

  available(c: Context) {
    return !this.lost.has(c) && !c.isContextLost?.();
  }

  // The original canvas stays in place as the pointer target. Use one small, temporary
  // surface only while the browser cannot draw to it, including during a local pause.
  target(field: HTMLCanvasElement, primary: Context | null) {
    if (primary && this.available(primary)) {
      if (this.spare !== undefined) this.removeSpare();
      return primary;
    }
    if (this.spare === undefined) {
      this.limit();
      const canvas = document.createElement('canvas');
      canvas.id = 'recoveryField';
      canvas.setAttribute('aria-hidden', 'true');
      this.spare = canvas.getContext('2d', { alpha: false });
      if (this.spare) {
        this.watch(this.spare);
        field.after(canvas);
      }
    }
    return this.spare && this.available(this.spare) ? this.spare : null;
  }

  private removeSpare() {
    if (this.spare) {
      this.spare.canvas.remove();
      this.spare.canvas.width = 0;
    }
    this.spare = undefined;
  }

  private clearFloors() {
    for (const { context } of this.floors.values()) context.canvas.width = 0;
    this.floors.clear();
  }

  private limit() {
    if (this.limited) return;
    this.limited = true;
    this.clearFloors();
  }

  release() {
    cancelAnimationFrame(this.repaint);
    this.repaint = this.retryAt = 0;
    this.removeSpare();
    this.clearFloors();
    this.limited = false;
  }

  private create(policy: RenderOptions, size: number) {
    const canvas = document.createElement('canvas');
    resizeSurface(canvas, size, size);
    const context = canvas.getContext('2d', { alpha: false });
    if (!context || context.isContextLost?.()) return;
    const floor = { key: '', context };
    this.floors.set(policy, floor);
    const discard = () => {
      if (this.floors.get(policy) !== floor) return;
      debugEvent('floorLost');
      this.floors.delete(policy);
      this.retry();
    };
    canvas.addEventListener('contextlost', discard);
    canvas.addEventListener('contextrestored', discard);
    configure(context, policy);
    return floor;
  }

  private retry() {
    // Repeated allocation failures must not cause a new large allocation on every frame.
    if (this.limited) this.retryAt = performance.now() + 1500;
    this.limit();
    this.invalidate();
  }

  ground(c: Context, map: number, mode: Mode, touch: boolean, now: number, paint: PaintFloor, depth = false) {
    const policy = options(c);
    const size = basic(c) ? 1536 : this.limited ? (touch ? 1280 : 1536) : (touch ? 1920 : 2560);
    const lit = depth && !basic(c) && !this.limited;
    const key = map + '/' + mode + '/' + lit;
    let floor = this.floors.get(policy);
    if (!floor && now >= this.retryAt) {
      floor = this.create(policy, size);
      if (!floor) this.retry();
    }
    if (floor) {
      const ctx = floor.context;
      if (this.available(ctx) && floor.key !== key) {
        ctx.save();
        ctx.setTransform(size / WORLD, 0, 0, size / WORLD, 0, 0);
        paint(ctx, map, mode);
        if (!basic(ctx)) rect(ctx, 0, 0, WORLD, WORLD, '#060c202b');
        if (lit) daylight(ctx, WORLD);
        ctx.restore();
        floor.key = key;
      }
      if (this.available(ctx) && ctx.canvas.width === size && ctx.canvas.height === size) {
        c.drawImage(ctx.canvas, 0, 0, WORLD, WORLD);
        return;
      }
      debugEvent('floorLost');
      this.floors.delete(policy);
      this.retry();
    }
    // Keep the base colour, lane paths and boundary even when no bitmap can be allocated.
    c.save();
    paint(c, map, mode, true);
    c.restore();
  }
}
