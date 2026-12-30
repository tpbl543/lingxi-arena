import type { Pose } from './pose';

// One pitch for the map and the independent orthographic character camera.
export const pitch = (52 * Math.PI) / 180;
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
export type RequestFrame = { id: number; url: string; source?: Blob; pose: Pose };
export type RenderedFrame = { id: number; bitmap?: ImageBitmap };
type Frame = {
  image?: ImageBitmap;
  slot: number;
  time: number;
  heading: number;
  request?: number;
  seen: boolean;
  missed: boolean;
  retryAt: number;
};

// Keep a single outstanding frame per visible unit. A late frame can never
// replace a different outfit or push simulation time forward.
export function createBattleStage(worker: Worker, hashes: readonly string[], tiers: number, base = document.baseURI, embedded?: (id: number) => Blob | undefined) {
  const sent = new Set<number>();
  const frames = new Map<object, Frame>();
  const pending = new Map<number, { frame: Frame; heading: number }>();
  let sequence = 0;
  let closed = false;
  function discard(unit: object, frame: Frame) {
    if (frame.request != null) pending.delete(frame.request);
    frame.image?.close();
    frames.delete(unit);
  }
  // Only finish a frame after a complete actor pass. A pause or a held
  // hit frame has no pass, whereas a unit leaving the camera does.
  function finishFrame() {
    for (const [unit, frame] of frames) {
      if (!frame.seen) discard(unit, frame);
      else frame.seen = false;
    }
  }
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
    if (!request) {
      data.bitmap?.close();
      return;
    }
    const entry = request.frame;
    entry.request = undefined;
    if (!data.bitmap?.width || !data.bitmap.height) {
      data.bitmap?.close();
      // Retry a single dropped frame with the latest pose without switching
      // artwork. Repeated failures still release the bitmap and back off.
      if (entry.image?.width && !entry.missed) {
        entry.missed = true;
        return;
      }
      entry.image?.close();
      entry.image = undefined;
      entry.retryAt = performance.now() + 1500;
      return;
    }
    entry.missed = false;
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
      discard(unit, frame);
      frame = undefined;
    }
    if (!frame) {
      if (frames.size >= 32) {
        const key = frames.keys().next().value!;
        discard(key, frames.get(key)!);
      }
      frame = { slot, time: -Infinity, heading: pose.heading, seen: true, missed: false, retryAt: 0 };
    }
    frames.delete(unit);
    frames.set(unit, frame);
    frame.seen = true;
    const turn = Math.cos(frame.heading - pose.heading);
    if (
      frame.request == null &&
      frame.retryAt <= performance.now() &&
      (frame.missed || pose.time - frame.time >= 1 / 60 - 1e-6 || turn < 0.98 || !frame.image?.width)
    ) {
      const source = embedded && !sent.has(slot) ? embedded(id) : undefined;
      if (source) sent.add(slot);
      const url = new URL('./models/a' + id + '-' + tier + '.glb?v=' + hashes[slot], base).href;
      frame.request = ++sequence;
      frame.time = pose.time;
      pending.set(sequence, { frame, heading: pose.heading });
      worker.postMessage({ id: sequence, url, pose, ...(source && {source}) } satisfies RequestFrame);
    }
    if (!frame.image?.width) return false;
    c.drawImage(frame.image, actorFrame.x, actorFrame.y, actorFrame.width, actorFrame.height);
    return true;
  }
  return { draw, finishFrame, clear };
}
