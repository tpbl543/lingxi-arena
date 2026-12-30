import { circle, glow, path } from './brush';
import { spell } from './spells';
import { players } from '../portraits';
import { showcase } from './skill-showcase';
import { resizeSurface } from './surfaces';
import { display } from './display';

// Menu samples only. The battle renderer owns the shapes, this view supplies
// a fixed stage and a normalized animation phase. The menu applies its wire filter.
function effect(canvas: HTMLCanvasElement, power: number, slot: number, phase: number, stage: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const color = players.find(p => p.p === power)!.color;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  const scale = canvas.width / (stage ? 288 : 220);
  ctx.scale(scale, scale);
  if (stage) {
    glow(ctx, 0, 0, 142, color + '45');
    for (const radius of [66, 110, 133]) circle(ctx, 0, 0, radius, null, color + '38', .8);
    for (let i = 0; i < 48; i++) {
      ctx.rotate(Math.PI / 24);
      path(ctx, [0, 133, 0, i % 6 ? 129 : 122], null, color + '99', 1.4);
    }
  }
  const code = power * 3 + slot;
  if (stage && code === 74) ctx.scale(.78, .78);
  spell(ctx, { x: 0, y: 0, msg: code, r: stage ? 104 : 87, color, dx: -.28, d: 1 }, phase);
  ctx.restore();
}

export function skillIcon(canvas: HTMLCanvasElement, power: number, slot: number) {
  effect(canvas, power, slot, .34, false);
}

// One clock for the full-size illustration and the three button emblems.
export function previewSpell(canvas: HTMLCanvasElement, icons: NodeListOf<HTMLCanvasElement>,
  power: number, slot: number, skin: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const clip = showcase(power, slot, skin);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const start = performance.now();
  let frame = 0, last = -Infinity;
  const draw = (now: number) => {
    if (!canvas.isConnected || document.hidden || !canvas.closest('dialog[open]')) return;
    if (!reduce.matches) frame = requestAnimationFrame(draw);
    if (display.black || now - last < 1000 / 30 - 1) return;
    last = now;
    const elapsed = now - start;
    clip.draw(ctx, reduce.matches ? .43 : (elapsed + 540) % 2820 / 2820);
    icons.forEach((icon, i) => effect(icon, power, i,
      reduce.matches ? .36 : (elapsed + 460 + i * 180) % 1950 / 1950, true));
  };
  function refresh() {
    cancelAnimationFrame(frame);
    last = -Infinity;
    draw(performance.now());
  }
  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const ratio = Math.min(devicePixelRatio || 1, 2, 1024 / Math.max(w, h));
    resizeSurface(canvas, Math.round(w * ratio), Math.round(h * ratio));
    refresh();
  });
  resize.observe(canvas);
  clip.sheet.addEventListener('load', refresh);
  reduce.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    clip.sheet.removeEventListener('load', refresh);
    reduce.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}
