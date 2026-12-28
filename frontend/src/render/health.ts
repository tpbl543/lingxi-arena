import { basic, circle, glow, INK, path, rect, WHITE } from './brush';

type Brush = CanvasRenderingContext2D;
type Sample = { hp: number; max: number; from: number; hit: number; seen: number };
export class HealthFeedback {
  private states = new WeakMap<object, Sample>();
  private frame = 0;
  private now = 0;

  begin(now: number) {
    this.now = now;
    this.frame++;
  }

  // Compare consecutive visible frames only. The detail lens reuses the same sample.
  track(unit: { hp: number; max: number }) {
    const last = this.states.get(unit);
    if (!last || last.seen < this.frame - 1 || last.max !== unit.max) {
      this.states.set(unit, { hp: unit.hp, max: unit.max, from: unit.hp, hit: -Infinity, seen: this.frame });
      return;
    }
    if (unit.hp < last.hp) {
      last.from = this.trail(unit);
      last.hit = this.now;
    } else if (unit.hp > last.hp) {
      last.from = unit.hp;
    }
    last.hp = unit.hp;
    last.seen = this.frame;
  }

  trail(unit: {hp: number}) {
    const state = this.states.get(unit);
    if (!state) return unit.hp;
    const left = Math.min(1, Math.max(0, 1 - (this.now - state.hit - 110) / 310));
    return state.hp + (state.from - state.hp) * left * left;
  }

  intensity(unit: object) {
    return Math.max(0, 1 - (this.now - (this.states.get(unit)?.hit ?? -Infinity)) / 260);
  }

  damagePulse(unit: object) {
    const state = this.states.get(unit);
    if (!state) return 0;
    return Math.max(0, 1 - (this.now - state.hit) / 420);
  }
}

export function impact(c: Brush, strength: number) {
  if (strength <= 0) return;
  c.save();
  c.globalAlpha *= strength;
  if (!basic(c)) {
    glow(c, 0, -8, 34 + strength * 18, '#ff334fbb');
    circle(c, 0, 0, 26, '#ff334f55', '#ff7180', 2.5);
  }
  circle(c, 0, 0, 23 + (1 - strength) * 9, null, '#fff0bf', 2.5 + strength * 1.8);
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    path(c, [20, 13, 30 + strength * 8, 20], null, i % 2 ? '#ff6876' : WHITE, 3 + strength);
  }
  c.restore();
}

export function healthBar(c: Brush, x: number, y: number, width: number, height: number,
  unit: {hp: number; max: number}, feedback: HealthFeedback, color: string) {
  const mono = basic(c);
  const pixels = (hp: number) => width * Math.max(0, Math.min(1, hp / unit.max));
  const hp = pixels(unit.hp), trail = pixels(feedback.trail(unit));
  const pulse = feedback.damagePulse(unit);
  if (mono) rect(c,x-2,y-2,width+4,height+4,WHITE);
  rect(c,x-1.5,y-1.5,width+3,height+3,INK);
  if (!mono) rect(c,x,y,width,height,'#303548');
  if (!mono && pulse > 0) {
    rect(c,x - 1,y - 2,width + 2,height + 4,'#ff334f' + Math.round(pulse * 70).toString(16).padStart(2,'0'));
  }
  rect(c,x,y,hp,height,color);
  if (trail > hp) {
    if (mono) rect(c,x+hp,y+height/2-1,trail-hp,2,WHITE);
    else {
      rect(c,x+hp,y,trail-hp,height,'#ffb77a');
      rect(c,x+hp,y,Math.min(3,trail-hp),height,'#fff1c1');
    }
  }
  if (!mono) rect(c,x,y,hp,2,'#ffffff80');
  const step = unit.max > 500 ? 100 : 50;
  for (let n = step; n < unit.max; n += step)
    rect(c,x+pixels(n)-.6,y,1.2,height,INK);
}
