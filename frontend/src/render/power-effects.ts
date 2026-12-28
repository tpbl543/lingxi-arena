import type { Entity, Fighter } from '../../../shared/battle';
import { windupSeconds } from '../../../shared/tactics';
import { projectile } from './spells';
import { basic, circle, glow, INK, path, rect, WHITE } from './brush';
import { projectHeight } from './projection';

type Brush = CanvasRenderingContext2D;

// 瞄准、蓄力和就绪是三个独立状态，颜色沿用角色配色。
export function skillEdge(c: Brush, x: number, y: number, width: number, color: string, time: number,
  selected: boolean, ready: boolean, charge: number, reduced: boolean) {
  if (basic(c) || (!selected && !ready && !charge)) return;
  c.save();
  c.translate(x, y);
  const pulse = reduced ? 0.6 : (Math.sin(time * 3.7) + 1) / 2;
  const active = selected || charge > 0;
  const edge = charge ? '#ffcd6c' : color;
  const glowHeight = active ? 54 : 21 + 5 * pulse;
  const g = c.createLinearGradient(0, 60 - glowHeight, 0, 60);
  g.addColorStop(0, edge + '00');
  g.addColorStop(1, edge + (active ? '65' : '33'));
  rect(c, 6, 60 - glowHeight, width - 12, glowHeight, g);
  if (charge) rect(c, 5, 2, (width - 10) * charge, 3, edge);
  for (const side of [-1, 1]) {
    c.save();
    if (side > 0) { c.translate(width,0); c.scale(-1,1); }
    const d = active ? 16 : 8;
    path(c, [1,d+5,1,7,7,1,d+5,1], null, edge, active ? 3 : 1.6);
    if (active) path(c, [1,40,1,55,7,61,20,61], null, edge, 2);
    c.restore();
  }
  const mid = width / 2, h = active ? 8 : 4 + pulse;
  path(c, [mid-h,0,mid,-h,mid+h,0,mid,h], edge, INK, 1);
  circle(c, mid, 0, 2, WHITE);
  c.restore();
}
const tau = Math.PI * 2;
// 按 POWERS 的顺序绘制能力纹样。使用局部坐标，既可作为微粒也可作为大招徽记。
const motifs = [
  'M-12 0 Q0 -13 12 0 Q0 -6 -12 0 M-12 0 Q0 13 12 0 Q0 6 -12 0 M-3 0 A3 3 0 1 0 3 0 A3 3 0 1 0 -3 0',
  'M0 -13 C6 -6 1 -4 6 -2 L8 -6 C14 5 5 11 0 12 C3 6 0 3 -2 1 Q-7 6 -4 11 Q-14 5 -7 -5 L-6 0 Q0 -4 0 -13',
  'M3 -13 L-9 2 H-1 L-4 13 10 -3 H2 L6 -13Z',
  'M-10 10 Q-14 -6 11 -11 Q10 10 -6 10 L6 -6Z',
  'M-13 -10 L-5 0 -13 10 -6 10 2 0 -6 -10Z M-2 -10 L6 0 -2 10 5 10 13 0 5 -10Z',
  'M-11 -6 L-5 -11 -2 -6 2 -12 6 -6 11 -9 10 3 2 11 -6 9 -11 1 2 1 -2 -2 -10 -2Z',
  'M10 -6 C-9 -10 -12 8 1 11 C-16 14 -16 -14 3 -11Z M-3 4 Q5 -1 1 -6 Q16 -5 9 9 L5 11 Q9 2 -3 4',
  'M-11 -5 H3 V9 H-11Z M-6 -11 H10 V4 H6 V-7 H-6Z',
  'M-13 -4 Q12 -14 8 -4 Q5 0 -13 -4 M-9 1 Q17 -6 11 3 Q9 7 -9 1 M-5 6 Q9 7 4 13Z',
  'M0 -14 L3 -3 11 -7 5 0 11 7 3 3 0 14 -3 3 -11 7 -5 0 -11 -7 -3 -3Z',
  'M0 -12 L10 -8 9 4 0 13 -9 4 -10 -8Z M0 -7 L-5 -5 -4 2 0 7 4 2 5 -5Z',
  'M-13 0 Q0 -17 13 0 Q0 17 -13 0 M-6 0 A6 6 0 1 0 6 0 A6 6 0 1 0 -6 0 M-3 0 A3 3 0 1 0 3 0 A3 3 0 1 0 -3 0',
  'M-3 -10 H3 V-3 H10 V3 H3 V10 H-3 V3 H-10 V-3 H-3Z',
  'M-3 -12 H3 L4 -7 10 -8 12 -3 8 0 12 4 9 8 4 7 3 12 -3 12 -4 7 -10 8 -12 3 -8 0 -12 -4 -9 -8 -4 -7Z M-4 0 A4 4 0 1 0 4 0 A4 4 0 1 0 -4 0',
  'M-12 -6 H4 V-11 L13 -4 4 1 V-2 H-12Z M12 6 H-4 V11 L-13 4 -4 -1 V2 H12Z',
  'M-11 8 L0 -12 11 8 5 5 0 -3 -5 5Z M-6 10 L0 1 6 10 0 7Z',
  'M-6 -8 A11 11 0 1 1 -9 5 L-5 3 A7 7 0 1 0 -4 -4 L0 0 -12 -1 -10 -12Z',
  'M5 -12 Q-5 3 11 6 A12 12 0 1 1 5 -12',
  'M0 -13 L11 1 0 13 -11 1Z M0 -6 L-5 1 0 7 5 1Z',
  'M-12 -9 L12 9 -4 4 3 -12 -1 12 12 -9 -12 9 0 1Z',
  'M0 -14 L4 -4 11 -7 6 0 12 6 3 4 0 14 -3 4 -12 6 -6 0 -11 -7 -4 -4Z',
  'M-11 -5 L-5 -11 5 -11 11 -5 11 5 5 11 -5 11 -11 5Z M-6 -3 V3 L-3 6 H3 L6 3 V-3 L3 -6 H-3Z',
  'M-11 10 L3 -5 -2 -8 12 -12 8 3 5 -2 -8 12Z',
  'M-12 -7 L0 -12 12 -7 0 -1Z M-12 -2 L0 4 12 -2 12 2 0 8 -12 2Z M-12 5 L0 11 12 5 0 14Z',
  'M-10 7 Q0 -11 10 7 Q11 13 0 10 Q-11 13 -10 7 M-11 0 Q-16 -9 -9 -7 Q-4 1 -11 0 M11 0 Q16 -9 9 -7 Q4 1 11 0 M-6 -6 Q-8 -15 -2 -12 Q2 -3 -6 -6 M6 -6 Q8 -15 2 -12 Q-2 -3 6 -6',
];
const cache: Path2D[] = [];
function motif(c: Brush, power: number, size: number, color: string) {
  if (!motifs[power]) return;
  const symbol = cache[power] ??= new Path2D(motifs[power]);
  c.save();
  c.scale(size, size);
  c.fillStyle = color;
  c.fill(symbol, 'evenodd');
  c.restore();
}

function arc(c: Brush, r: number, a: number, span: number, color: string, width: number) {
  c.beginPath();
  c.arc(0, 0, r, a, a + span);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

export function aura(c: Brush, f: Fighter, t: number) {
  if (basic(c)) return;
  if (f.windup) {
    const progress = Math.max(0, 1 - f.windup.left / windupSeconds);
    const r = 76 - progress * 43;
    glow(c, 0, 0, r + 16, f.color + '8a');
    for (let i = 0; i < 6; i++) {
      const a = i * tau / 6 + 3.6 * progress * progress;
      arc(c, r, a, 0.69, i % 2 ? f.color : WHITE, 1.4 + progress * 2);
      const d = r + 20 * ((i * 0.43 + 2 - progress * 2) % 1);
      circle(c, Math.cos(a) * d, Math.sin(a) * d, 2.7, WHITE);
    }
  }
  if (f.awake || f.fury || f.boost || f.rapid || f.regenTime) {
    const hue = f.awake ? '#efff6d' : f.regenTime ? '#a4ffac' : f.color;
    for (let i = 0; i < 4; i++) {
      const a = t * 2.4 + i * tau / 4;
      arc(c, 32 + 3 * Math.cos(t * 5 + i), a, 0.68, hue, 2);
      const h = ((t * 1.5 + i / 4) % 1);
      const x = 24 * Math.sin(i * 1.97 + t), y = 27 - 57 * h;
      path(c, [x-2,y,x,y-7,x+2,y,x,y+4], hue);
    }
  }
  if (Math.hypot(f.vx, f.vy) > 240) {
    c.save();
    c.rotate(Math.atan2(f.vy, f.vx));
    for (const side of [-1, 1]) {
      const end = 35 + 26 * ((t * 7 + side * 0.32 + 1) % 1);
      path(c, [-9,side*13,-end,side*18,-19,side*18], f.color + 'b0');
    }
    c.restore();
  }
}

export function rise(c: Brush, e: Entity, p: number) {
  if (basic(c)) return;
  c.save();
  c.translate(e.x, e.y);
  glow(c, 0, 12, e.r, e.color + '80');
  const count = e.r > 50 ? 14 : 8;
  for (let i = 0; i < count; i++) {
    const k = Math.min(1, p * (1 + i % 3 * 0.22));
    const x = Math.sin(i * 2.4) * (e.r * 0.85 - 6 * k);
    const y = 30 - k * (e.r + 30 + i % 4 * 6);
    const w = 2.8 * (1 - k);
    path(c, [x, y - w * 3, x + w, y, x, y + w * 6, x - w, y], i % 4 ? e.color : WHITE);
  }
  c.scale(1, 0.34);
  circle(c, 0, 56, 12 + Math.sqrt(p) * e.r, null, e.color, 5 - 4 * p);
  c.restore();
}

export function sigil(c: Brush, e: Entity, progress: number, tier = 0) {
  if (basic(c)) return;
  const p = Math.floor(e.msg / 3), slot = e.msg % 3, ult = slot === 2;
  const extent = [38, 50, 78][slot], count = [5, 7, 10][slot] + tier;
  const t = Math.sqrt(progress), spin = (p === 16 || slot === 1 ? -1 : 1) * t;
  const inward = p === 0 || p === 6 || p === 18;
  c.save();
  c.translate(e.x, e.y);
  glow(c, 0, 0, extent, e.color + '88');
  if (tier >= 3) {
    for (let i = 0; i < tier; i++) {
      const phase = i * tau / tier - spin;
      arc(c, extent * (0.4 + 0.58 * t), phase, 0.65, e.color, 2);
      if (tier === 4) arc(c, extent * (0.5 + 0.5 * t), phase + 0.3, 0.35, WHITE, 1.5);
    }
  }
  for (let i = 0; i < count; i++) {
    const a = (i + 0.5) * tau / count + spin * (inward ? 2.4 : 0.48);
    const r = 21 + extent * (inward ? 1 - t : t) * (0.68 + (i % 3) * 0.16);
    c.save();
    c.rotate(a);
    const hue = i % 3 ? e.color : WHITE;
    if (p === 2) path(c, [19,0,r-7,-6,r-11,3,r+6,0], null, hue, 2.1);
    else if (p === 19 || p === 9) path(c, [21,0,r,-5,r+10,0,r,2], hue);
    else if (p === 8 || inward) arc(c, r, 0, 0.46, hue, 2 * (1 - progress) + 0.7);
    else path(c, [r-14,0,r,2,r+7,0,r,-2], hue);
    c.translate(r + 6, 0);
    c.rotate(-a + (p === 3 || p === 1 ? spin * 0.5 : 0));
    if (i % 2 === 0) motif(c, p, (ult ? 0.78 : 0.5) * (1 - progress * 0.5), hue);
    c.restore();
  }
  if (ult) {
    for (let i = 0; i < 3; i++) {
      arc(c, 36 + 22 * t, i * tau / 3 + spin * 2, 1.57, e.color, 4 - t * 3);
      arc(c, 40 + 24 * t, i * tau / 3 - spin * 2, 0.88, WHITE, 1.6);
    }
    c.translate(0, 43 + 9 * t);
    circle(c, 0, 0, 16, INK, e.color, 2);
    motif(c, p, 1, WHITE);
  }
  c.restore();
}

// Projectiles are visual cylinders above the floor. Their z is derived from
// the existing projectile kind, so no extra network field is required.
export function projectileHeight(q: { type: string; r: number }): number;
export function projectileHeight(q: Entity): number;
export function projectileHeight(q: Partial<Entity> & { type?: string; r?: number }) {
  if (q.type === 'bolt') return 34;
  if (q.type === 'pellet' || q.type === 'spark') return 28;
  if (q.type === 'pierce' || q.type === 'aim' || q.type === 'homing') return 44;
  return Math.max(30, (q.r ?? 9) * 3.4);
}

export function comet(c: Brush, q: Entity) {
  c.save();
  c.translate(q.x, q.y);
  const lift = projectHeight(projectileHeight(q));
  // A thin contact shadow makes the height legible without changing gameplay.
  c.save();
  c.globalAlpha *= 0.34;
  c.scale(1, 0.32);
  circle(c, 0, 5, Math.max(4, q.r * 1.35), null, q.color, 1.4);
  c.restore();
  if (!basic(c)) {
    path(c, [0, 0, 0, -lift], null, q.color + '48', Math.max(1.2, q.r * 0.22));
  }
  c.translate(0, -lift);
  c.rotate(Math.atan2(q.vy, q.vx));
  const r = q.r, tail = Math.min(55, Math.hypot(q.vx, q.vy) * 0.054);
  if (!basic(c)) {
    path(c, [0,-r,-tail*1.35,0,0,r], q.color + '87');
    path(c, [0,-r*0.54,-tail,0,0,r*0.54], WHITE);
    glow(c, 0, 0, r * 3.2, q.color);
  } else path(c, [-tail,0,0,0], null, WHITE, 2);
  circle(c, 0, 0, r, WHITE, q.color, 2);
  if (q.type !== 'bolt') projectile(c, q);
  c.restore();
}

// 范围始终由战斗区域给出，纹理位于判定圈内。
export function fieldTexture(c: Brush, z: Entity, t: number) {
  const r = z.r, color = z.color;
  c.save();
  if (z.type === 'ice') {
    c.rotate(t * 0.18);
    for (let i = 0; i < 6; i++) {
      c.rotate(tau / 6);
      path(c, [0,0, -5,r*0.54, 0,r*0.91, 5,r*0.54], color + '99');
      for (const d of [0.31, 0.57])
        path(c, [-r*0.17,r*(d+0.13), 0,r*d, r*0.17,r*(d+0.13)], null, '#e7ffffb3', 2);
    }
  } else if (z.type === 'storm') {
    for (let i = 0; i < 6; i++) {
      c.rotate(tau / 6);
      const d = r * (0.64 + Math.sin(t * 9 + i) * 0.18);
      const points = [4,r*0.13, -12,d*0.62, 4,d*0.53, -4,d];
      path(c, points, null, color + '77', 7);
      path(c, points, null, '#fff9c8', 1.8);
      circle(c, -4, d, 2.5, WHITE);
    }
  } else if (z.type === 'mind' || z.type === 'heavy') {
    const mind = z.type === 'mind';
    for (let i = 0; i < 4; i++) {
      const k = (t * 0.82 + i / 4) % 1;
      const radius = r * (0.17 + 0.79 * (mind ? k : 1 - k));
      for (let j = 0; j < 4; j++) arc(c, radius, j * tau / 4 + t * (i % 2 ? 1 : -1), 1.29, color + 'bf', 2);
    }
    motif(c, mind ? 18 : 0, 1.6, WHITE);
  } else {
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4 + t * 0.35, d = r * (0.26 + 0.5 * ((i * 0.37) % 1));
      const x = Math.cos(a) * d, y = Math.sin(a) * d;
      glow(c, x, y, r * 0.31, z.type === 'shadow' ? '#231535af' : '#ddd9ff4d');
      if (z.type === 'shadow') arc(c, d, a, 0.28, color, 2);
    }
  }
  c.restore();
}
