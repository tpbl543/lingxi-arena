import type { Battle, Entity } from '../../../shared/battle';
import { POWERS, type Power } from '../../../shared/powers';
import { basic, circle, glow, INK, label, path, rect, WHITE } from './brush';
import { lifeLeft } from './feedback';

type Brush = CanvasRenderingContext2D;
const gold = '#ffcc61';
const ease = (v: number) => 1 - (1 - Math.min(1, Math.max(0, v))) ** 3;

// Local effects carry attacker IDs. Per-seat views keep only the killer's skill code.
export function finishingPower(e: Entity, slot: number) {
  if (e.type !== 'elimination' || (e.attacker != null && e.attacker !== slot) ||
      !Number.isInteger(e.msg) || e.msg % 3 !== 2) return;
  return POWERS[(e.msg - 2) / 3];
}

export function latestFinish(b: Battle, visible: (e: Entity) => boolean) {
  if (b.caseFile) return;
  for (let i = b.fx.length - 1; i >= 0; i--) {
    const e = b.fx[i];
    if (finishingPower(e, b.me.id) && visible(e)) return e;
  }
}

// Sample once for both render targets. Keep only the skill after the impact leaves vision.
export class Finisher {
  private game?: Battle;
  private round = -1;
  private last = -Infinity;
  private started = -Infinity;
  power?: Power;
  progress = 0;

  sample(b: Battle, now: number, event?: Entity) {
    if (this.game !== b || this.round !== b.round) {
      this.game = b;
      this.round = b.round;
      this.last = -Infinity;
      this.power = undefined;
    }
    if (event && lifeLeft(event, now) > 0) {
      const stamp = Math.round((b.time - event.d + event.life) * 1000);
      if (stamp > this.last) {
        this.last = stamp;
        this.started = now - (event.d - lifeLeft(event, now)) * 1000;
        this.power = finishingPower(event, b.me.id);
      }
    }
    this.progress = Math.max(0, (now - this.started) / 1120);
    if (this.progress >= 1) this.power = undefined;
  }
}

// Two cuts meet at the defeated fighter. All geometry stays on the projected field.
export function rupture(c: Brush, e: Entity, t: number, color: string) {
  if (t < 0 || t >= 1) return;
  c.save();
  c.translate(e.x, e.y);
  c.globalAlpha *= 1 - t * t;
  const radius = 18 + 78 * ease(t);
  if (basic(c)) {
    circle(c, 0, 0, radius, null, WHITE, 2);
    for (const side of [-1, 1]) path(c, [-36, side * 36, 36, -side * 36], null, WHITE, 2);
    c.restore();
    return;
  }
  glow(c, 0, 0, radius * 1.55, color + '99');
  circle(c, 0, 0, radius, null, color, 5 * (1 - t));
  circle(c, 0, 0, radius + 5, null, '#fff5c8', 1.3);
  for (let i = 0; i < 20; i++) {
    const a = i * 2.4, r = (42 + (i % 6) * 21) * ease(t) + 12;
    c.save();
    c.translate(Math.cos(a) * r, Math.sin(a) * r + 50 * t * t);
    c.rotate(a + t * (i % 2 ? 3 : -3));
    const s = (1 - t) * (i % 4 + 1);
    path(c, [-4*s,0, s,-s, 3*s,0, 0,s], i % 3 ? color : gold);
    path(c, [-4*s,0, s,-s, 0,0], WHITE);
    c.restore();
  }
  for (let i = 0; i < 2; i++) {
    const p = (t - i * .14) / .86;
    if (p < 0 || p >= 1) continue;
    c.save();
    c.rotate(i ? 1.08 : -.69);
    const left = -156 + 312 * ease((p - .36) * 1.56);
    const right = -156 + 312 * ease(p * 2.8);
    const mid = (left + right) / 2, width = 16 * (1 - p);
    path(c, [left,0, mid,-width, right,0, mid,width], i ? gold : color);
    path(c, [left,0, mid,-width*.42, right,0, mid,width*.42], WHITE);
    c.restore();
  }
  c.restore();
}

// Use the existing ultimate caption's lane, leaving aim, health and controls exposed.
export function finishRibbon(c: Brush, w: number, h: number, t: number, power: Power,
  reduced: boolean, portrait?: () => void) {
  if (t < 0 || t >= 1) return;
  const color = power.color;
  const enter = reduced ? 1 : ease(t * 6), exit = reduced ? 0 : ease((t - .81) / .19);
  const scale = Math.min(1, w / 540, h / 550);
  c.save();
  c.translate(w / 2 + (exit - (1 - enter)) * 58 * scale, h - (h < 500 ? 93 : 121));
  c.scale(scale, scale);
  c.globalAlpha *= (1 - exit) * (.25 + .75 * enter);
  if (basic(c)) {
    path(c, [-42,0,-10,-5,0,-18,10,-5,42,0,10,5,0,18,-10,5], INK, WHITE, 2);
    path(c, [-9,0,0,-10,9,0,0,10], WHITE);
    c.restore();
    return;
  }

  const reach = 104 + 68 * enter;
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, side);
    for (let j = 0; j < 5; j++) {
      const x = reach + (j % 3) * 18 + 44 * (1 - enter);
      const y = 10 * j - 22;
      path(c, [70,y-4, x,y-12, x-29,y-5, 71,y+1], j % 2 ? color : gold);
    }
    c.restore();
  }
  path(c, [-112,-32, 151,-32, 118,32, -145,32], INK, gold, 2);
  c.save();
  c.clip();
  const ink = c.createLinearGradient(-125, 0, 150, 0);
  ink.addColorStop(0, color);
  ink.addColorStop(.5, '#14112a');
  ink.addColorStop(1, '#352337');
  rect(c, -148, -33, 302, 66, ink);
  if (!reduced) {
    const x = -210 + t * 620;
    path(c, [x,-33,x+49,-33,x+9,33,x-40,33], '#ffffff32');
  }
  c.restore();

  if (portrait) {
    c.save();
    c.translate((enter - 1) * 65, 0);
    path(c, [-113,-40,-15,-40,-57,40,-155,40], INK, gold, 3);
    c.clip();
    portrait();
    c.restore();
    path(c, [-59,41,-19,-40,-12,-40,-53,41], WHITE);
  }
  c.translate(portrait ? 46 : 0, 0);
  c.transform(1, 0, -.16, 1, 0, 0);
  const title = '大招终结';
  for (let i = 0; i < title.length; i++) {
    const pop = reduced ? 1 : ease((t - i * .025) * 9);
    const x = (i - 1.5) * 32;
    label(c, title[i], x, -8 - (1 - pop) * 18, 30 + (1 - pop) * 6, i < 2 ? WHITE : gold, 'center', 4);
  }
  label(c, power.skills[2][0], 0, 18, 14, WHITE, 'center', 2);
  c.restore();
}
