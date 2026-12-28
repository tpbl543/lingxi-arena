import {fireworks} from './solstice';
import type { Battle, Entity } from '../../../shared/battle';
import { chainWindow, type KillNews } from '../../../shared/feedback';
import { basic, circle, glow, INK, label, path, rect, WHITE } from './brush';
import { projectHeight } from './projection';

type Brush = CanvasRenderingContext2D;

// 滤掉重复下发的同一帧。停顿只复用已画好的画面，不拦截输入，不修改模拟时间。
export class HitMotion {
  private last = -Infinity;
  private start = -Infinity;
  private game?: Battle;
  private surface = '';
  sample(b: Battle, now: number, surface: string, enabled: boolean, hit?: Entity) {
    if (this.game !== b || this.surface !== surface || !enabled) {
      this.game = b;
      this.surface = surface;
      this.start = this.last = -Infinity;
    }
    if (!enabled) return { hold: false, dx: 0, dy: 0 };
    const stamp = hit && Math.round((b.time - hit.d + hit.life) * 1000);
    if (stamp != null && stamp > this.last) {
      this.last = stamp;
      if (now - this.start > 200) this.start = now;
    }
    const age = now - this.start;
    const strength = Math.min(3, Math.max(b.shake * 0.46, 3 * (1 - age / 142)));
    return {
      hold: age > 0 && age < 42,
      dx: strength * Math.sin(now * 0.094),
      dy: strength * Math.cos(now * 0.138) * 0.68,
    };
  }
}

export function lifeLeft(e: Entity, now: number) {
  return e.received == null ? e.life : e.life - Math.max(0, now - e.received) / 1000;
}

function sparks(c: Brush, color: string, p: number, size: number, count: number) {
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + 0.37, x = Math.cos(a), y = Math.sin(a);
    const far = (0.35 + Math.sqrt(p)) * size * (0.65 + (i % 4) * 0.14);
    const near = far - size * 0.38 * (1 - p);
    const w = 2.6 * (1 - p);
    path(c, [x * near - y * w, y * near + x * w, x * far, y * far,
      x * near + y * w, y * near - x * w], i % 3 ? color : WHITE);
  }
}

export function strike(c: Brush, e: Entity, p: number) {
  if (basic(c)) return;
  const heavy = e.type === 'heavy';
  c.save();
  c.translate(e.x, e.y);
  const r = heavy ? 62 : 34;
  const lift = projectHeight(heavy ? 34 : 24);
  c.save();
  c.globalAlpha *= Math.max(0, 0.55 - p * 0.45);
  c.scale(1, 0.3);
  circle(c, 0, 5, r * 0.72, null, '#ff4e5d', 2.4);
  c.restore();
  c.translate(0, -lift);
  glow(c, 0, 0, r * (1.1 - p * .25), '#ff3d58bb');
  sparks(c, e.color, p, r, heavy ? 18 : 10);
  c.rotate(-0.48);
  const x = r * (1 - p), y = x * 0.17;
  path(c, [-x, 0, -y, -y, 0, -x * 0.66, y, -y, x, 0, y, y, 0, x * 0.66, -y], '#fff8e8');
  path(c, [-x * .72, 0, 0, -x * .35, x * .72, 0], null, '#ff5b6e', 2.4 * (1 - p));
  if (heavy) circle(c, 0, 0, 12 + 41 * Math.sqrt(p), '#ff465555', '#fff0bc', 4 * (1 - p) + 0.5);
  c.restore();
}

export function floatingText(c: Brush, e: Entity, p: number) {
  if (typeof e.msg !== 'number') return label(c, e.msg, e.x + e.dx, e.y - 48 - p * 52, 16, e.color, 'center', 4);
  const heavy = e.r === 1;
  const pop = Math.sin(Math.PI * Math.min(1, p * 4));
  c.save();
  const side = e.dx < 0 ? -1 : 1;
  c.translate(e.x + side * (31 + 28 * p) + e.dx, e.y - 31 - 46 * Math.sqrt(p) + 9 * p * p);
  c.transform(1, 0, -0.14, 1, 0, 0);
  label(c, e.msg, 0, 0, (heavy ? 24 : 17) + pop * (heavy ? 10 : 6), e.color, 'center', 5);
  c.restore();
}

export function elimination(c: Brush, e: Entity, p: number) {
  if (basic(c)) return;
  c.save();
  c.translate(e.x, e.y);
  sparks(c, e.color, p, 65, 19);
  const t = Math.min(1, p * 3);
  const x = 11 + 71 * t;
  path(c, [-x,0,0,-10*(1-t),x,0,0,10*(1-t)], WHITE);
  c.translate(0, -32 * p);
  c.rotate(Math.PI / 4);
  const r = 15 + 5 * Math.sin(t * Math.PI);
  rect(c, -r,-r,2*r,2*r,INK);
  for (let i = 0; i < 4; i++) {
    c.rotate(Math.PI / 2);
    path(c, [0,-r,r,-r,r,0], null, i % 2 ? e.color : WHITE, 2.2);
    path(c, [0,0,0,9], null, WHITE, 3.5);
  }
  c.restore();
}

// 轮廓沿真实的起止点排列。闪避的残影与普通突进共用轨迹，强化时才显示判定字样。
export function afterimage(c: Brush, e: Entity, p: number) {
  if (basic(c) || !e.to) return;
  const dx = e.to.x - e.x, dy = e.to.y - e.y;
  const length = Math.hypot(dx, dy), perfect = e.type === 'perfect';
  c.save();
  c.translate(e.x, e.y);
  c.rotate(Math.atan2(dy, dx));
  if (length > 26) {
    for (const side of [-1, 1]) {
      path(c, [length * p, side * 15, length * 0.86, side * 21, length, side * 13], e.color + 'ab');
    }
    const count = perfect ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const k = i / count;
      c.save();
      c.translate(length * k, 0);
      c.globalAlpha *= (perfect ? 0.56 : 0.32) * (1 - p) * (0.5 + k);
      path(c, [-5,-9,-38,-4,-23,0,-34,6,-5,9], e.color);
      circle(c, 0, 0, 16, INK, e.color, 3);
      path(c, [0,-7,16,-5,14,4,1,3], e.color);
      circle(c, 7, 12, 5, e.color);
      circle(c, 7, -12, 5, e.color);
      c.restore();
    }
  }
  c.restore();
  if (perfect) {
    glow(c, e.to.x, e.to.y, 56, '#62fff677');
    label(c, e.msg, e.to.x, e.to.y - 65 - 28 * p, 21, e.color, 'center', 5);
  }
}

export function accent(c: Brush, e: Entity, p: number) {
  c.save();
  c.translate(e.x, e.y);
  const reversal = e.type === 'reversal', color = e.color;
  const t = Math.min(1, p * 2.5);
  if (!basic(c)) {
    glow(c, 0, 0, e.r, reversal ? '#ff4b3180' : '#ff862977');
    sparks(c, color, t, e.r, reversal ? 18 : 9);
  }
  for (const s of [-1, 1]) {
    c.save();
    c.scale(s, 1);
    if (reversal) {
      // 金红双翼从角色两侧展开，留出头顶血条。
      c.scale(0.35 + 0.65 * Math.sin(t * Math.PI / 2), 1);
      for (let j = 0; j < 3; j++) {
        const y = j * 13;
        path(c, [17,y,42,y-18,92-12*j,y-44,57-7*j,y-11,25,y+8], j === 1 ? '#ff6348' : color, '#ffefad');
      }
    } else {
      c.rotate(-0.65);
      path(c, [-3,-28,5,-6,1,28,-5,6], color, WHITE, 1);
    }
    c.restore();
  }
  if (!reversal) label(c, e.msg, 0, -73 - 28 * p, 23, color, 'center', 5);
  c.restore();
}

export function headline(n: KillNews) {
  return [n.reversal ? '绝境逆转' : '', n.title].filter(Boolean).join('  ·  ');
}
const metals = ['#ffb793', '#8bf6df', '#7deaff', '#d1a2ff', '#ff8ca0', '#ffd36b'];
export function chainMeter(c: Brush, b: Battle) {
  if (b.me.dead || b.caseFile || b.pauseRound || basic(c)) return;
  const kill = b.news.find(n => n.scorer === b.me.id);
  if (!kill?.tier) return;
  const remaining = 1 - (b.time - kill.time) / chainWindow;
  if (remaining <= 0) return;
  const color = metals[kill.tier];
  rect(c, 30, 99, 202, 2, '#c7daff38');
  rect(c, 30, 99, 202 * remaining, 2, color);
  for (let i = 0; i < 5; i++) {
    const x = 184 + i * 11;
    path(c, [x-4,100,x,96,x+4,100,x,104], i < kill.tier ? color : INK, color);
  }
}
export function broadcast(c: Brush, b: Battle, width: number, y: number, reduced: boolean) {
  const fresh = (n: KillNews) => b.time - n.time < 2.15;
  const chain = b.news.find(n => fresh(n) && (n.title || n.reversal));
  const stop = b.news.find(n => fresh(n) && n.shutdown);
  if (!chain && !stop) return;
  const age = b.time - Math.max(chain?.time ?? -1, stop?.time ?? -1);
  const enter = reduced ? 1 : Math.min(1, age * 6);
  const tier = chain?.tier ?? 0;
  const gold = chain?.reversal ? '#ffb25e' : metals[tier];
  c.save();
  c.globalAlpha = Math.min(1, (2.15 - age) * 4);
  c.translate(width / 2, y);
  const scale = Math.min(1, width / 440) * (1 + 0.07 * Math.sin(enter * Math.PI));
  c.scale(scale, scale);
  if(!reduced)fireworks(c,tier,!!stop,age);
  const h = chain ? 26 : 16;
  const span = (chain ? 126 + tier * 7 : 174) * (0.84 + 0.16 * enter);
  path(c, [-span-12,-h,span+12,-h,span-6,h,-span+6,h], '#101329f2', gold, 1.6);
  if (!basic(c)) {
    c.save();
    c.clip();
    const g = c.createLinearGradient(-span, 0, span, 0);
    g.addColorStop(0, gold + '6b');
    g.addColorStop(0.46, gold + '07');
    g.addColorStop(1, gold + '4a');
    rect(c, -span-12,-h,span*2+24,h*2,g);
    if (!reduced && age < 0.52) {
      const gleam = (age / 0.52 - 0.5) * 430;
      path(c, [gleam-20,h,gleam+4,-h,gleam+42,-h,gleam+6,h], '#ffffff38');
    }
    c.restore();
  }
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side, 1);
    const wings = chain?.reversal ? 4 : Math.max(1, tier - 1);
    for (let j = 0; j < wings; j++) {
      const x = span - 5 + j * 11 + (1 - enter) * 16;
      const d = 19 - j * 3;
      path(c,[x,-d*0.6,x+20,-d,x+6,d*0.4,x-9,d], j % 2 ? gold : WHITE, INK);
    }
    if (chain) path(c, [span-14,17,94,17,76,20,span-16,21], gold);
    c.restore();
  }
  if (chain) {
    if (tier >= 4) {
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 15, peak = i === 2 ? 9 : 5;
        path(c, [x-5,-26,x,-26-peak,x+5,-26], gold, INK);
      }
    }
    label(c, headline(chain), 0, -7, 20 + tier * 1.8, gold, 'center', 3);
    label(c, chain.by!, 0, 13, 13, WHITE);
  }
  if (stop) label(c, stop.shutdown!, 0, chain ? 42 : 0, 14, '#ffddba', 'center', 5);
  c.restore();
}
