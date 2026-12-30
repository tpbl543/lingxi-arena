import { type Fighter, type Point } from '../../../shared/battle';
import { captureBody, type BodyMask } from './occlusion';
import { upright, skewGround } from './projection';
import { pack } from '../../../shared/beasts';
import { basic, circle, path, rect, label, INK, WHITE, LIME } from './brush';

type Brush = CanvasRenderingContext2D;

// 朝向由外层坐标系控制。狼耳与驯兽的弯角在黑白线稿中也能区分。
export function animal(c: Brush, wolf: boolean, tint: string, stride: number) {
  const ears = wolf ? [-21,-18, 2,-13, 16,-7, 22,0, 16,7, 2,13, -21,18, -12,0]
    : [17,-20, 9,-9, 15,0, 9,9, 17,20, -3,13, -15,9, -15,-9, -3,-13];
  for (const s of [-1,1]) {
    path(c, [-5,s*8, 6+stride*s,s*15, 12+stride*s,s*13], null, tint, 3);
  }
  path(c, ears, tint, INK, 2);
  if (!basic(c)) {
    path(c, [-9,-9, 12,0, -9,9, -4,0], '#165a4d');
    path(c, [0,-9, 10,-3, 1,-4, 0,-9], WHITE);
    path(c, [0,9, 10,3, 1,4, 0,9], WHITE);
  }
  circle(c, wolf ? 18 : 12, 0, 3, INK);
}

export function companion(c: Brush, v: Fighter, ally: boolean, t: number, owner?: Point, mask?: BodyMask) {
  const tint = ally ? LIME : '#ff7268';
  c.save();
  c.translate(v.x, v.y);
  if (v.frenzy) circle(c, 0, 0, 25 + Math.sin(12*t)*2, null, pack.gold, 3);
  c.save();
  c.rotate(v.angle);
  if (!ally) c.setLineDash([4,3]);
  circle(c, 0, 0, 22, '#10203988', tint, 2);
  c.restore();
  const paint = (target: Brush) => {
    target.save();
    if (mask) skewGround(target);
    target.rotate(v.angle);
    animal(target, v.beast === 'wolf', v.flash ? WHITE : v.color, v.stun || v.root ? 0 : 5*Math.sin(18*t));
    target.restore();
  };
  if (mask) {
    c.save();
    upright(c);
    captureBody(c, v, tint, paint, 0, mask);
    c.restore();
  } else paint(c);
  if (v.stun || v.root) path(c, [-9,-8, 9,8, 0,0, 9,-8, -9,8], null, WHITE, 3);
  // 跟随时把状态条移到侧面，避免盖住主人的头像。
  if (owner && Math.abs(owner.x-v.x) < 50 && Math.abs(owner.y-v.y+32) < 54) {
    c.translate(owner.x > v.x ? -48 : 48, 32);
  }
  rect(c, -18, -31, 36, 5, INK);
  rect(c, -17, -30, 34*v.hp/v.max, 3, tint);
  path(c, [-17,-24, -17+34*Math.max(0,v.expires-t)/(v.beast === 'wolf' ? pack.wolfLife : pack.tameLife),-24], null, WHITE, 1.5);
  label(c, v.frenzy ? '狂暴' : v.name, 0, -42, 12, v.color, 'center', 3);
  c.restore();
}
export function prey(c: Brush, p: Point) {
  const { x,y } = p;
  path(c, [x-12,y-70, x,y-60, x+12,y-70, x,y-65], pack.gold, INK, 2);
  circle(c, x,y, 27, null, pack.gold, 1.5);
}

export function chargeLane(c: Brush, origin: Point, angle: number, color: string, progress?: number) {
  const half = pack.width / 2, end = pack.reach;
  c.save();
  c.translate(origin.x, origin.y);
  c.rotate(angle);
  if (progress == null) c.setLineDash([10,6]);
  path(c, [0,-half, end,-half, end,half, 0,half], color+'20', color, 2);
  c.setLineDash([]);
  if (progress == null) {
    for (let x=65; x<end; x+=90) path(c,[x-18,-20,x,0,x-18,20],null,color,3);
  } else {
    for (let j=-2;j<=2;j++) {
      c.save();
      c.translate(end*progress - Math.abs(j)*14, j*half*0.39);
      path(c, [-95,0,0,0], null, color+'aa', 5);
      animal(c, Math.abs(j) === 1, j%2 ? pack.green : pack.gold, Math.sin(progress*23+j)*5);
      c.restore();
    }
  }
  c.restore();
}

export function eagle(c: Brush, p: Point, progress: number) {
  c.save();
  c.translate(p.x,p.y);
  circle(c,0,0,pack.radius,pack.gold+'18',pack.gold,2);
  c.rotate(progress*4);
  const wing = 28 + Math.sin(progress*12)*9;
  path(c, [0,-26, 9,-6, wing,-16, wing-9,2, 8,7, 13,24, 0,18, -13,24, -8,7, 9-wing,2, -wing,-16, -9,-6],pack.gold,INK,2);
  c.restore();
}
