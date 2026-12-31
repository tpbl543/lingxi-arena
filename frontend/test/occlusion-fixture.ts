import { raisedBlock, wallLift } from '../src/render/depth';
import { crateLid } from '../src/render/materials';
import { grassMask, raisedGrass } from '../src/render/foliage';
import { captureBody } from '../src/render/occlusion';
import { groundScale, projectGround, skewGround, upright } from '../src/render/projection';

export { captureBody, foreground } from '../src/render/occlusion';

// Hold the camera still. Covered pixels and the rim may change, but neither
// entering a patch nor drawing a second actor may repaint the surrounding map.
export function sampleGrass(radius: number, zoom: number) {
  const surface = document.createElement('canvas');
  surface.width = 400;
  surface.height = 352;
  const c = surface.getContext('2d', { willReadFrequently: true })!;
  const patch = { x: 1312.25, y: 1083.5, r: radius };
  const brush = [patch];
  const terrain = () => {
    c.reset();
    c.translate(200, 223);
    c.scale(zoom, zoom * groundScale);
    skewGround(c);
    c.translate(-patch.x, -patch.y);
    c.fillStyle = '#112644';
    c.fillRect(patch.x - 500, patch.y - 500, 1000, 1000);
    raisedGrass(c, brush);
  };
  const pixels = () => new Uint32Array(c.getImageData(0, 0, surface.width, surface.height).data.buffer);
  const first = { x: patch.x - 14.3, y: patch.y + 1.5 };
  const second = { x: patch.x + 21.2, y: patch.y + 10.25 };
  const draw = (actor: typeof first, hurt = 0) => {
    c.save();
    c.translate(actor.x, actor.y);
    upright(c);
    const center = c.getTransform().transformPoint({ x: 0, y: 0 });
    captureBody(c, actor, '#ffff00', target => {
      target.fillStyle = '#ff00ff';
      target.fillRect(-10, -75, 20, 75);
    }, hurt, grassMask(brush, actor));
    c.restore();
    return center;
  };
  terrain();
  let baseline = pixels();
  const results = [];
  for (const actor of [first, second]) {
    const { x, y } = draw(actor, actor === second ? 1 : 0);
    const frame = pixels();
    let outside = 0, rim = 0, covered = 0;
    for (let i = 0; i < frame.length; i++) {
      const dx = (i % surface.width - x) / zoom, dy = (Math.floor(i / surface.width) - y) / zoom;
      if (Math.abs(dx) > 15 || dy > 5 || dy < -75 * groundScale - 5) {
        if (frame[i] !== baseline[i]) outside++;
      } else {
        if (Math.abs(dx) < 7 && dy < -3 && dy > -40 && frame[i] === baseline[i]) covered++;
        if ((frame[i] & 255) > 205 && ((frame[i] >>> 8) & 255) > 205) rim++;
      }
    }
    results.push({ outside, rim, covered });
    baseline = frame;
  }
  // The same actor walks out and back. No old silhouette should stay in a
  // shared scratch surface, nor should the blade cache absorb an occupant.
  terrain();
  first.x += radius + 70;
  draw(first);
  first.x -= radius + 70;
  terrain();
  draw(first);
  draw(second, 1);
  return { results, restored: pixels().every((value, index) => value === baseline[index]) };
}

// Flash only the projected bodywork, leaving the air around the cabin clear.
export function sampleVehicle(w: number, h: number) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 240;
  const c = surface.getContext('2d', { willReadFrequently: true })!;
  const draw = (flash: number) => {
    c.reset();
    c.translate(120, 120);
    c.scale(1, groundScale);
    skewGround(c);
    raisedBlock(c, { type: 'car', x: 0, y: 0, w, h, hp: 30, max: 30, style: 2, flash }, [], () => {});
    return c.getImageData(0, 0, 240, 240).data;
  };
  const normal = draw(0), hit = draw(1), again = draw(0);
  let brighter = 0, spill = 0;
  for (let i = 0; i < hit.length; i += 4) {
    if (normal[i + 3] > 240 && hit[i] > normal[i] + 30) brighter++;
    if (!normal[i + 3] && hit[i + 3] > 128) spill++;
  }
  return { brighter, spill, restored: again.every((value, index) => normal[index] === value) };
}

// Sample the three projected planes away from their metal edges. A dark side
// must remain distinguishable from the front even on the smallest crates.
export function sampleCrate(size: number, scale: number) {
  const surface = document.createElement('canvas');
  surface.width = surface.height = 240;
  const c = surface.getContext('2d', { willReadFrequently: true })!;
  const crate = { type: 'box', x: 0, y: 0, w: size, h: size, hp: 1, max: 1 };
  const half = size / 2, lift = wallLift(crate);
  c.translate(120, 120);
  c.scale(scale, scale * groundScale);
  skewGround(c);
  raisedBlock(c, crate, [], target => {
    target.save();
    target.translate(-half, -half);
    crateLid(target, size, size);
    target.restore();
  });
  const light = (x: number, y: number, z: number) => {
    const p = projectGround(x, y);
    const [r, g, b] = c.getImageData(120 + p.x * scale, 120 + (p.y - z) * scale * groundScale, 1, 1).data;
    return (r + 2 * g + b) / 4;
  };
  let lid = 0, front = 0, side = 0;
  for (let i = -12; i <= 12; i++) {
    lid += light(i, -6, lift);
    front += light(i, half, lift * .7);
    side += light(half, i, lift * .5);
  }
  return { lid: lid / 25, front: front / 25, side: side / 25 };
}
