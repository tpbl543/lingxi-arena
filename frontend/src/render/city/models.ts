import { gunzipSync } from 'fflate';
import { createBattleStage } from '../../../../models/runtime/stage';
import { release } from '../../../../models/runtime/pose';
import { coords } from '../../../../models/shared/atlas';
import { sheetDirection } from '../../../../models/shared/directions';
import { cast } from '../../city/cast';
import { modelHeading } from '../projection';
import { type Fighter, hz } from '../../../../shared/city/match';
declare const ASSETS: string[][], WORKER: string;
const files = new Map<string, Blob>();
function load(s: string, type: string) {
  const bytes = gunzipSync(Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
  return new Blob([new Uint8Array(bytes)], { type });
}
const sheets = ASSETS.map(([model, ...imgs], i) => {
  files.set('a' + cast[i] + '-0.glb', load(model, 'model/gltf-binary'));
  return imgs.map((src) => {
    const im = new Image();
    im.src = URL.createObjectURL(load(src, 'image/webp'));
    return im;
  });
});
// Keep the production worker and pose cache, resolve only the packed outfits.
function localStage() {
  if (!window.Worker || !window.OffscreenCanvas) return;
  try {
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    const worker = new Worker(url);
    worker.postMessage(files);
    return createBattleStage(worker, Array(25).fill('local'), 1);
  } catch {
    return;
  }
}
const stage = localStage();
export function finishModels() {
  stage?.finishFrame();
}
export function model(c: CanvasRenderingContext2D, p: Fighter, tick: number, level: string) {
  const heading = modelHeading(p.angle),
    id = cast[p.id];
  const age = ((!p.id ? 20 : level === 'easy' && p.team ? 34 : 25) - p.cool) / hz;
  if (
    stage?.draw(
      c,
      id,
      0,
      {
        time: tick / hz,
        heading,
        stride: p.stride,
        speed: +p.moving,
        across: 0,
        forward: 1,
        charge: 0,
        strike: p.cool ? release(age) : 0,
        releaseAge: age,
        evade: Math.max(0, (p.dash - 222) / 18),
        skill: -1,
      },
      p,
    )
  )
    return true;
  const [dir, action] = sheets[p.id],
    { row, flip } = sheetDirection(heading, !!action.naturalWidth);
  const img = row < 0 ? action : dir;
  if (img.naturalWidth) {
    const [x, y, w, h, l, top, r, bottom] =
      row < 0 ? coords[id][p.cool > 12 ? 2 : p.moving ? 1 : 0] : coords[32 + id][row * 5];
    c.save();
    if (flip) c.scale(-1, 1);
    const scale = 89 / (bottom - top);
    c.drawImage(img, x, y, w, h, (x - (l + r) / 2) * scale, (y - bottom) * scale, w * scale, h * scale);
    c.restore();
  }
  return false;
}
