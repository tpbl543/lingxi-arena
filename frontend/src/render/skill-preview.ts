import { circle, glow, path } from './brush';
import { spell } from './spells';
import { players } from '../portraits';

// Menu samples only. The battle renderer owns the shapes, this view supplies
// a fixed stage and a normalized animation phase. The menu applies its wire filter.
function effect(canvas: HTMLCanvasElement, power: number, slot: number, phase: number, stage: boolean) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const color = players.find(p => p.p === power)!.color;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.save();
  ctx.translate(canvas.width / 2, canvas.height / 2);
  const scale = canvas.width / (stage ? 320 : 220);
  ctx.scale(scale, scale);
  if (stage) {
    glow(ctx, 0, 0, 154, color + '30');
    for (const radius of [66, 110, 133]) circle(ctx, 0, 0, radius, null, color + '38', .8);
    for (let i = 0; i < 48; i++) {
      ctx.rotate(Math.PI / 24);
      path(ctx, [0, 133, 0, i % 6 ? 129 : 122], null, color + '99', 1.4);
    }
  }
  spell(ctx, { x: 0, y: 0, msg: power * 3 + slot, r: 87, color, dx: -.28, d: 1 }, phase);
  ctx.restore();
}

export function skillIcon(canvas: HTMLCanvasElement, power: number, slot: number) {
  effect(canvas, power, slot, .34, false);
}

export function previewSpell(canvas: HTMLCanvasElement, power: number, slot: number) {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let frame = 0;
  const start = performance.now();
  function draw(now: number) {
    if (!canvas.isConnected || !canvas.closest('dialog[open]')) return;
    const phase = reduce.matches ? .36 : ((now - start + 460) % 1950) / 1950;
    effect(canvas, power, slot, phase, true);
    if (!reduce.matches) frame = requestAnimationFrame(draw);
  }
  draw(start);
  return () => cancelAnimationFrame(frame);
}
