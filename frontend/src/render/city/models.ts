import { gunzipSync } from 'fflate';
import { createBattleStage } from '../../../../models/runtime/stage';
import { approachAngle, release, type Pose } from '../../../../models/runtime/pose';
import { coords } from '../../../../models/shared/atlas';
import { sheetDirection } from '../../../../models/shared/directions';
import { cast } from '../../city/cast';
import { bodyHeight, groundScale, modelHeading } from '../projection';
import { dashCooldown, fireDelay, hz, type Fighter, type Difficulty } from '../../../../shared/city/match';

declare const ASSETS: string[][] | null, WORKER: string, HASHES: string[];

function load(data: string, type: string) {
  const encoded = atob(data);
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) bytes[i] = encoded.charCodeAt(i);
  return new Blob([new Uint8Array(gunzipSync(bytes))], { type });
}

function localStage() {
  if (!window.Worker || !window.OffscreenCanvas || (!ASSETS && location.protocol === 'file:')) return;
  const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
  try {
    const worker = new Worker(url);
    const stage = createBattleStage(worker, ASSETS ? Array(Math.max(...cast) + 1).fill('local') : HASHES, 1);
    return { worker, stage };
  } catch {
    return;
  } finally {
    URL.revokeObjectURL(url);
  }
}
const runtime = localStage();
const sheets = new Map<number, HTMLImageElement[]>();
function outfit(slot: number) {
  const ready = sheets.get(slot);
  if (ready) return ready;
  // Unpack only the on-screen outfits. The worker receives each file before
  // its first frame request and owns the URL needed for offline file: pages.
  const id = cast[slot];
  const [glb, ...images] = ASSETS ? ASSETS[slot] : ['', './looks/' + (32 + id) + '.webp', './looks/' + id + '.webp'];
  if (runtime && glb) {
    const file = load(glb, 'model/gltf-binary');
    runtime.worker.postMessage(new Map([['a' + cast[slot] + '-0.glb', file]]));
  }
  const fallback = images.map(data => {
    const image = new Image();
    if (!ASSETS) {
      image.src = data;
      return image;
    }
    const url = URL.createObjectURL(load(data, 'image/webp'));
    image.onload = image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
    return image;
  });
  sheets.set(slot, fallback);
  return fallback;
}

export function finishModels() {
  runtime?.stage.finishFrame();
}

// Local motion interpolation is cosmetic. Sample each visible player once even
// when an observation lens is open and forget old steps after a respawn or warp.
const movement = new WeakMap<Fighter, { x: number; y: number; yaw: number; pose: Pose }>();
function sample(p: Fighter, tick: number, level: Difficulty) {
  const time = tick / hz;
  const last = movement.get(p);
  if (last?.pose.time === time) return last.pose;
  const dt = last ? time - last.pose.time : 0;
  const dx = p.x - (last?.x ?? p.x), dy = p.y - (last?.y ?? p.y);
  const distance = Math.hypot(dx, dy);
  const continuous = !!last && dt > 0 && dt < .3 && distance < 100;
  const blend = continuous ? 1 - Math.exp(-dt * 17) : 1;
  const age = p.cool ? (fireDelay(p, level) - p.cool) / hz : 1;
  const yaw = continuous && age > .07 ? approachAngle(last.yaw, p.angle, dt) : p.angle;
  const delta = continuous && distance > .05 ? yaw - Math.atan2(dy, dx) : 0;
  const speed = continuous ? last.pose.speed + (Number(p.moving) - last.pose.speed) * blend : Number(p.moving);
  const reach = continuous ? Math.min(1, .38 + distance / dt / 430) : .8;
  const pose: Pose = {
    time, speed, heading: modelHeading(yaw), stride: p.stride,
    reach, across: Math.sin(delta), forward: Math.cos(delta),
    charge: 0, strike: release(age), releaseAge: age,
    evade: Math.max(0, (p.dash - dashCooldown + 18) / 18), skill: -1,
  };
  movement.set(p, { x: p.x, y: p.y, yaw, pose });
  return pose;
}

export function model(c: CanvasRenderingContext2D, p: Fighter, tick: number, level: Difficulty) {
  const [dir, action] = outfit(p.id);
  const pose = sample(p, tick, level), id = cast[p.id];
  if (runtime?.stage.draw(c, id, 0, pose, p)) return true;

  const { row, flip } = sheetDirection(pose.heading, !!action.naturalWidth);
  const img = row < 0 ? action : dir;
  if (img.naturalWidth) {
    const step = p.moving ? 1 + Math.floor(p.stride / Math.PI) % 2 : 0;
    const frame = pose.strike > .25 ? 3 : step;
    const [x, y, w, h, l, top, r, bottom] = row < 0 ? coords[id][frame] : coords[32 + id][row * 5];
    c.save();
    c.scale(flip ? -1 : 1, 1 / groundScale);
    const scale = bodyHeight / (bottom - top);
    const rise = row < 0 || !p.moving ? 0 : Math.abs(Math.sin(p.stride)) * 2;
    c.drawImage(img, x, y, w, h, (x - (l + r) / 2) * scale, (y - bottom) * scale - rise, w * scale, h * scale);
    c.restore();
  }
  return false;
}
