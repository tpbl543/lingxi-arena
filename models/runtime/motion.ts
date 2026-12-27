import { angle, type Battle, type Fighter } from '../../shared/battle';
import { approachAngle, release, type Pose } from './pose';

const steps = new WeakMap<
  Fighter,
  {
    yaw: number;
    speed: number;
    reach: number;
    across: number;
    forward: number;
    charge: number;
    skill: number;
    time: number;
    dist: number;
    stride: number;
    backward: boolean;
    attack: number;
    cd: number[];
    released: number;
    lastShot: number;
    lastCast: boolean;
    charged: boolean;
    heading: number;
    castAngle: number;
  }
>();
export function motion(b: Battle, unit: Fighter, previewAngle?: number) {
  const t = b.time,
    f = unit,
    self = unit === b.me;
  const velocity = Math.hypot(f.vx, f.vy);
  const moving = velocity > 1;
  const reach = Math.min(1, .38 + velocity / 430);
  const direction = Math.atan2(f.vy, f.vx);
  const last = steps.get(unit);
  if (last && (t < last.time || t - last.time > .35)) steps.delete(unit);
  // A newly visible runner may already be mid-stride. Don't start them in
  // a wide idle pose just because this viewer has no earlier samples.
  const memo = steps.get(unit) ?? {
    yaw: f.angle,
    speed: +moving,
    reach,
    across: moving ? Math.sin(f.angle - direction) : 0,
    forward: moving ? Math.cos(f.angle - direction) : 1,
    charge: 0,
    skill: -1,
    time: t,
    dist: 0,
    stride: 0,
    backward: false,
    attack: f.attack,
    cd: f.cd.slice(),
    released: -20,
    lastShot: -20,
    lastCast: false,
    charged: false,
    heading: f.angle,
    castAngle: f.angle,
  };
  let stamp = memo.lastShot,
    sx = 0,
    sy = 0,
    n = 0;
  for (const shot of b.shots) {
    if (
      shot.f !== unit ||
      shot.firedAt == null ||
      shot.firedAt <= memo.lastShot ||
      b.time - shot.firedAt > 0.12 ||
      shot.firedAt < stamp
    )
      continue;
    const speed = Math.hypot(shot.vx, shot.vy);
    if (!speed) continue;
    if (shot.firedAt > stamp) {
      stamp = shot.firedAt;
      sx = sy = n = 0;
    }
    sx += shot.vx / speed;
    sy += shot.vy / speed;
    n++;
  }
  const volley = n && Math.hypot(sx, sy) > 0.1 * n ? Math.atan2(sy, sx) : undefined;
  memo.lastShot = stamp;
  const skill = f.cd.findIndex((v, i) => v > memo.cd[i] + 0.05);
  const releaseCast = memo.lastCast && !f.windup && !f.interrupted;
  if (!f.windup && (n || f.attack > memo.attack + 0.01 || skill >= 0 || releaseCast)) {
    memo.charged = releaseCast;
    memo.skill = releaseCast ? 2 : skill;
    memo.released = t;
    memo.heading = volley ?? (releaseCast ? memo.castAngle : f.angle);
  }
  const elapsed = Math.max(0, Math.min(0.12, t - memo.time));
  memo.dist += velocity * elapsed;
  memo.time = t;
  memo.attack = f.attack;
  for (let i = 0; i < f.cd.length; i++) memo.cd[i] = f.cd[i];
  memo.lastCast = !!f.windup;
  const act = t - memo.released;
  const charge = f.windup?.heading ?? (self && f.windup?.aim ? angle(f, f.windup.aim) : undefined);
  memo.castAngle = charge ?? f.angle;
  const heading =
    volley ?? charge ?? (act < 0.065 ? memo.heading : (previewAngle ?? (act < 0.19 ? memo.heading : f.angle)));
  memo.yaw = act < 0.065 || charge != null ? heading : approachAngle(memo.yaw, heading, elapsed);
  const blend = 1 - Math.exp(-elapsed * 17);
  const steer = memo.speed < .02 ? 1 : blend;
  // While walking, both feet still use the narrow gait from the run clip.
  // Blend back to the planted idle stance only on stopping.
  const speed = +moving;
  memo.speed += (speed - memo.speed) * blend;
  if (Math.abs(speed - memo.speed) < .001) memo.speed = speed;
  memo.charge += ((f.windup ? 1 : 0) - memo.charge) * blend;
  if (moving) {
    const delta = memo.yaw - direction;
    memo.across += (Math.sin(delta) - memo.across) * steer;
    memo.forward += (Math.cos(delta) - memo.forward) * steer;
    // Hysteresis avoids reversing the gait on every small aim correction.
    memo.backward = memo.forward < (memo.backward ? -.05 : -.25);
    // Tune both step length and cadence in model space. Fast movement
    // lengthens the stride before the feet reach their animation rate cap.
    memo.reach += (reach - memo.reach) * steer;
    const cycles = Math.min(2.55, velocity / (112 * reach)) * elapsed;
    memo.stride += (memo.backward ? -cycles : cycles) * Math.PI * 2;
  }
  const strike = f.windup ? 0 : memo.charged && act < .065 ? 1 : release(act);
  const pose: Pose = {
    time: t,
    heading: memo.yaw,
    stride: memo.stride,
    speed: memo.speed,
    reach: memo.reach,
    across: memo.across,
    forward: memo.forward,
    charge: f.windup || f.interrupted ? memo.charge : 0,
    strike,
    releaseAge: f.windup ? undefined : act,
    evade: f.evade ? Math.max(0, Math.min(1, (f.evade.until - t) / 0.16)) : 0,
    skill: f.windup || (f.interrupted && memo.charge > 0) ? 2 : memo.skill,
  };
  steps.set(unit, memo);

  return { act, heading, dist: memo.dist, pose, unit };
}
