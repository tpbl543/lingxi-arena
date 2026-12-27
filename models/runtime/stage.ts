import type { Pose } from './pose';

// One pitch for the map and the independent orthographic character camera.
export const pitch = (40 * Math.PI) / 180;
export const groundScale = Math.sin(pitch);
export const cameraFocus = 2.24;
export const cameraHalfHeight = cameraFocus / 0.72;
const distance = 10 * Math.cos(pitch);
const size = (96 * cameraHalfHeight) / cameraFocus;

// The Canvas ground transform compresses Y. The worker already projected
// the model, so undo that compression and align its local origin with XY.
export const actorFrame = {
  x: -size / 2,
  y: (-size * (1 + (cameraFocus * Math.cos(pitch)) / cameraHalfHeight)) / (2 * groundScale),
  width: size,
  height: size / groundScale,
};

// The artwork faces local +Z. Aiming down the map presents its front to the camera.
export function orbit(heading: number) {
  return [-distance * Math.cos(heading), cameraFocus + 10 * groundScale, distance * Math.sin(heading)] as const;
}
export type RequestFrame = { id: number; url: string; pose: Pose };
export type RenderedFrame = { id: number; bitmap?: ImageBitmap };
type Frame = {
  image?: ImageBitmap;
  slot: number;
  time: number;
  heading: number;
  loading: boolean;
  retryAt: number;
};

// Keep a single outstanding frame per visible unit. A late frame can never
// replace a different outfit or push simulation time forward.
export function createBattleStage(worker: Worker, hashes: readonly string[], tiers: number) {
  const frames = new Map<object, Frame>();
  const pending = new Map<number, { frame: Frame; heading: number; unit: object }>();
  let sequence = 0;
  let closed = false;
  function clear() {
    closed = true;
    worker.terminate();
    for (const entry of frames.values()) entry.image?.close();
    frames.clear();
    pending.clear();
  }
  worker.onerror = clear;
  worker.onmessage = ({ data }: MessageEvent<RenderedFrame>) => {
    const request = pending.get(data.id);
    pending.delete(data.id);
    if (!request || request.frame !== frames.get(request.unit)) {
      data.bitmap?.close();
      return;
    }
    const entry = request.frame;
    entry.loading = false;
    if (!data.bitmap) {
      entry.image?.close();
      entry.image = undefined;
      entry.retryAt = performance.now() + 1500;
      return;
    }
    entry.heading = request.heading;
    entry.image?.close();
    entry.image = data.bitmap;
  };
  function draw(c: CanvasRenderingContext2D, id: number, tier: number, pose: Pose, unit: object) {
    const slot = id * tiers + tier;
    if (closed || !Number.isInteger(id) || !Number.isInteger(tier) || tier < 0 || tier >= tiers || !hashes[slot])
      return false;
    let frame = frames.get(unit);
    if (frame && (slot !== frame.slot || frame.time > pose.time)) {
      frame.image?.close();
      frames.delete(unit);
      frame = undefined;
    }
    if (!frame) {
      if (frames.size >= 32) {
        const key = frames.keys().next().value!;
        frames.get(key)?.image?.close();
        frames.delete(key);
      }
      frame = { slot, time: -Infinity, heading: pose.heading, loading: false, retryAt: 0 };
    }
    frames.delete(unit);
    frames.set(unit, frame);
    const turn = Math.cos(frame.heading - pose.heading);
    if (
      !frame.loading &&
      frame.retryAt <= performance.now() &&
      (pose.time - frame.time >= 1 / 60 - 1e-6 || turn < 0.98 || !frame.image)
    ) {
      const url = new URL('./models/a' + id + '-' + tier + '.glb?v=' + hashes[slot], document.baseURI).href;
      frame.loading = true;
      frame.time = pose.time;
      pending.set(++sequence, { frame, heading: pose.heading, unit });
      worker.postMessage({ id: sequence, url, pose } satisfies RequestFrame);
    }
    if (!frame.image) return false;
    c.drawImage(frame.image, actorFrame.x, actorFrame.y, actorFrame.width, actorFrame.height);
    return true;
  }
  return { draw, clear };
}
