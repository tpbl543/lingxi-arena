import type { Entity, Point } from '../../../shared/battle';
import { actorFrame } from '../../../models/runtime/stage';
import { basic, configure, options, type RenderOptions } from './brush';
import type { BodyMask } from './occlusion';
import { groundSkew, groundScale, projectGround, upright } from './projection';

type Brush = CanvasRenderingContext2D;
const height = Math.ceil(-actorFrame.y * 1.12);
const bands = 11;
const reach = actorFrame.width / 2 + 5;
const rootY = (r: number, i: number) => (i * 2 + 1 - bands) * r / bands;
const shades = [
  ['#123a3c', '#266349', '#8cc55b'],
  ['#0a313a', '#19725b', '#6ec779'],
  ['#102e35', '#175448', '#4ba97b'],
  ['#0f3939', '#428350', '#b8d56b'],
  ['#0d383a', '#20765b', '#85c676'],
];

// Repeatable tufts, independent of frame time, player position and simulation RNG.
function seeds(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

// The blade tapers at both ends. Its narrow sunlit fold follows the same bend.
function blade(c: Brush, x: number, y: number, dx: number, h: number, width: number,
  color: string | CanvasGradient, glint: string) {
  const bend = x + dx * .22;
  const mid = y - h * .78;
  c.fillStyle = color;
  c.beginPath();
  c.moveTo(x - .6, y);
  c.quadraticCurveTo(bend - width, mid, x + dx, y - h);
  c.quadraticCurveTo(bend + width, mid + h * .1, x + .6, y);
  c.fill();
  c.fillStyle = glint;
  c.beginPath();
  c.moveTo(x, y);
  c.quadraticCurveTo(bend - width * .86, mid, x + dx, y - h);
  c.quadraticCurveTo(bend - width * .2, mid + h * .03, x, y);
  c.fill();
}

// A band only controls draw order. Its roots jitter over the whole footprint,
// with shorter, spreading tufts at the perimeter instead of a cut-off strip.
function leaves(c: Brush, r: number, row: number, variant: number) {
  const rand = seeds((variant + 1) * 4814 + row * 23937 + r * 431);
  const half = r / bands;
  const center = rootY(r, row);
  const span = Math.sqrt(r * r - center * center);
  const count = Math.ceil(span / 8);
  for (let i = 0; i < count; i++) {
    const y = center + (center ? rand() * 2 - 1 : rand() * .55) * half;
    const x = ((i + .14 + rand() * .72) * 2 / count - 1) * Math.sqrt(r * r - y * y);
    const volume = Math.max(0, 1 - (x * x + y * y) / (r * r));
    const main = !center && Math.abs(x) < 14;
    const h = main ? height : height * (.15 + .85 * volume ** .6) * (.67 + .33 * rand());
    const lean = (rand() - .42) * 22 + x * .1;
    const shade = shades[Math.floor(rand() * shades.length)];
    const color = c.createLinearGradient(x, y, x, y - h);
    color.addColorStop(0, shade[0]);
    color.addColorStop(.56, shade[1]);
    color.addColorStop(1, shade[2]);
    // Dark broad leaves close the gaps at ground level. The finer blades split
    // into fans, catching light on their outer edges and on a few seed heads.
    for (let j = 0; j < 13; j++) {
      const spread = main && j === 0 ? 0 : rand() * 2 - 1;
      const dx = (lean + spread * 23) * (.55 + .45 * volume);
      const tall = j < 8;
      const length = h * (tall ? .96 - .32 * Math.abs(spread) + .04 * rand() : .24 + .38 * rand());
      const w = Math.min(length * .22, 2.2 + rand() * (tall ? 4.3 : 6));
      const px = x - groundSkew * (y - center) + spread * 6;
      const py = y + rand() * 4;
      blade(c, px, py, dx, length, w, color, j % 3 === 0 ? '#031f3850' : '#c2ee7f36');
      if (j === 0 && rand() < .23) {
        c.fillStyle = '#e2da92';
        c.beginPath();
        c.ellipse(px + dx, py - length, .95, 2.75, dx * .027, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
}

// Soft, irregular contact shadow. Never paint a disc or a boundary over the tips.
function roots(c: Brush, r: number, variant: number) {
  const rand = seeds(7919 + variant);
  for (let i = 0; i < 64; i++) {
    const a = i * 2.4, d = r * Math.sqrt(i / 64);
    const x = Math.cos(a) * d, y = Math.sin(a) * d;
    const size = 15 + rand() * 18;
    const shade = c.createRadialGradient(x, y, 0, x, y, size);
    shade.addColorStop(0, '#041923d4');
    shade.addColorStop(1, '#04192300');
    c.fillStyle = shade;
    c.fillRect(x - size, y - size, size * 2, size * 2);
    if (d < r * .76) continue;
    for (let j = 0; j < 7; j++) {
      blade(c, x + rand() * 13 - 6, y + rand() * 14 - 6, rand() * 18 - 9,
        rand() * 19 + 4, 3, '#1f664e', '#a9d67573');
    }
  }
}

const density = 1.5;
const dy = density * groundScale;
type Atlas = {
  strips: HTMLCanvasElement;
  canopy: HTMLCanvasElement;
  width: number;
  strip: number;
  pad: number;
  top: number;
};
const cache = new WeakMap<RenderOptions, Map<number, Atlas>>();

function releaseAtlas(atlas: Atlas) {
  atlas.strips.width = atlas.canopy.width = 0;
}

export function releaseGrass(policy: RenderOptions) {
  const sheets = cache.get(policy);
  if (!sheets) return;
  for (const sheet of sheets.values()) releaseAtlas(sheet);
  cache.delete(policy);
}

// Finish the leaf atlas before compositing the canopy. Reading and drawing
// back into the same large canvas forces a snapshot for every strip.
function atlas(c: Brush, r: number) {
  const policy = options(c);
  let sheets = cache.get(policy);
  if (!sheets) cache.set(policy, sheets = new Map());
  const cached = sheets.get(r);
  if (cached) return cached;
  const doc = c.canvas?.ownerDocument;
  if (!doc) return;

  // Gutters include both the longest bend and sampling at fractional positions.
  const width = Math.ceil((r + 44) * density) * 2;
  const pad = Math.ceil((r / bands + 12) * dy);
  const strip = Math.ceil(height * dy) + pad * 2;
  const top = Math.ceil(r * dy) + strip - pad;
  const strips = doc.createElement('canvas');
  const canopy = doc.createElement('canvas');
  strips.width = canopy.width = width * 2;
  strips.height = bands * strip;
  canopy.height = top + Math.ceil((r + 36) * dy);
  const rows = strips.getContext('2d'), full = canopy.getContext('2d');
  if (!rows || !full || rows.isContextLost?.() || full.isContextLost?.()) return;
  configure(rows, policy);
  configure(full, policy);
  for (let n = 0; n < 2; n++) {
    const mid = width * (n + .5);
    for (let i = 0; i < bands; i++) {
      rows.setTransform(density, 0, 0, dy, mid, (i + 1) * strip - pad - rootY(r, i) * dy);
      leaves(rows, r, i, n);
    }
  }
  for (let n = 0; n < 2; n++) {
    full.setTransform(density, 0, 0, dy, width * (n + .5), top);
    roots(full, r, n);
    full.resetTransform();
    for (let i = 0; i < bands; i++) {
      const root = rootY(r, i);
      full.drawImage(strips, width * n, i * strip, width, strip,
        width * n - root * groundSkew * density, top + root * dy - strip + pad, width, strip);
    }
  }
  const result = { strips, canopy, width, strip, pad, top };
  const discard = () => {
    if (sheets.get(r) === result) sheets.delete(r);
  };
  strips.addEventListener('contextlost', discard, { once: true });
  canopy.addEventListener('contextlost', discard, { once: true });
  // Each arena currently uses a single radius. Bound retention between maps.
  if (sheets.size >= 2) {
    const [oldest, sheet] = sheets.entries().next().value!;
    sheets.delete(oldest);
    releaseAtlas(sheet);
  }
  sheets.set(r, result);
  return result;
}

function grass(c: Brush, patch: Entity, actor?: Point) {
  const { x, y, r } = patch;
  const variant = Math.abs(Math.floor(x * .71 + y * .37)) % 2;
  const sheet = atlas(c, r);
  c.save();
  c.translate(x, y);
  upright(c);
  if (sheet && !actor) {
    const { canopy, width, top } = sheet;
    c.drawImage(canopy, variant * width, 0, width, canopy.height,
      -width / (2 * density), -top / dy, width / density, canopy.height / dy);
  } else {
    if (!actor) roots(c, r, variant);
    const alpha = c.globalAlpha;
    for (let i = 0; i < bands; i++) {
      const root = rootY(r, i);
      if (actor) {
        const depth = root - actor.y;
        const weight = Math.min(1, .5 + depth * bands / (2 * r));
        if (weight <= 0 || depth > height + 12) continue;
        c.globalAlpha = alpha * weight;
      }
      const shift = -groundSkew * root;
      if (!sheet) {
        c.save();
        c.translate(shift, 0);
        leaves(c, r, i, variant);
        c.restore();
      } else if (actor) {
        const { width, strips, strip, pad } = sheet;
        const mid = width / 2;
        const left = Math.max(0, mid + (actor.x - shift - reach) * density);
        const right = Math.min(width, mid + (actor.x - shift + reach) * density);
        if (left < right) c.drawImage(strips, variant * width + left, i * strip, right - left, strip,
          shift + (left - mid) / density, root - (strip - pad) / dy, (right - left) / density, strip / dy);
      }
    }
  }
  c.restore();
}

export function raisedGrass(
  c: Brush, brush: readonly Entity[], inView?: (x: number, y: number, r: number) => boolean,
) {
  if (basic(c)) return;
  for (const patch of brush)
    if (!inView || inView(patch.x, patch.y, patch.r + height + 12)) grass(c, patch);
}

// The caller filters hidden actors. Only the alpha of leaves in front of the
// current pose enters this mask. Neither shadows nor other occupants do.
export function grassMask(brush: readonly Entity[], actor: Point): BodyMask | undefined {
  const near = (patch: Entity) => Math.hypot(actor.x - patch.x, actor.y - patch.y) <= patch.r + 20;
  if (!brush.some(near)) return;
  return target => {
    if (basic(target)) return;
    for (const patch of brush) {
      if (near(patch)) grass(target, patch, projectGround(actor.x - patch.x, actor.y - patch.y));
    }
  };
}
