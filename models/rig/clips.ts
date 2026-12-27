import * as T from 'three';
import { strideFrame } from './gait';
import { sideName, sides, type Gesture, type MotionProfile, type Part } from './types';

const names = ['idle', 'run', 'attack', 'skill1', 'skill2', 'skill3', 'evade'] as const;
type Clip = typeof names[number];
const duration: Record<Clip, number> = { idle: 48, run: 16, attack: 18, skill1: 18, skill2: 18, skill3: 18, evade: 12 };
type Frame = {
  move: T.Vector3;
  turns: Map<Part, T.Quaternion>;
};
// Shoulder pitch, horizontal sweep, arm opening, elbow flexion and chest twist.
const gestures: Record<Gesture, readonly number[]> = {
  thrust: [-.45, -.06, -.09, -.17, -.24],
  sweep: [-.23, -.46, .16, -.15, -.39],
  raise: [-.63, .03, .21, -.34, -.09],
  guard: [-.21, -.21, -.19, -.34, .12],
  burst: [-.4, .14, .36, -.06, -.13],
};
const { sin, cos, PI } = Math;
const ramp = (x: number, a: number, b: number) => T.MathUtils.smoothstep(x, a, b);

function sample(name: Clip, f: number, profile: MotionProfile, segmented: boolean, tier: number): Frame {
  const turns = new Map<Part, T.Quaternion>();
  function turn(part: Part, x: number, y: number, z: number) {
    turns.set(part, new T.Quaternion().setFromEuler(new T.Euler(x, y, z, 'YXZ')));
  }
  const { gait, stride, swing, lead, bounce, attack = 'thrust', skills } = profile;
  const seated = gait === 'seated';
  const phase = 2 * PI * f / duration[name];
  const run = name === 'run' ? 1 : 0, rush = name === 'evade' ? sin(phase / 2) ** 2 : 0;
  const breathe = name === 'idle' ? sin(phase) : 0;
  const lean = name === 'idle' ? .5 - .5 * cos(phase) : 0;
  const sway = run * sin(phase);
  const step = run * cos(phase);
  const bob = run * cos(2 * phase);
  const skill = names.indexOf(name) - 3;
  const cast = name === 'attack' || skill >= 0 && skill < 3;
  const kind = skill >= 0 && skill < 3 ? skills[skill] : attack;
  const [pitch, sweep, spread, bend, twist] = gestures[kind];
  const force = (skill < 0 ? .76 : [1, .88, 1.14][skill]) * (segmented ? 1 : .78);
  const draw = cast ? ramp(f, 0, 6) * (1 - ramp(f, 6, 9)) * force : 0;
  const strike = cast ? ramp(f, 6, 9) * (1 - ramp(f, 9, skill === 1 ? 17 : 15)) * force : 0;
  const release = cast ? ramp(f, 9, 12) * (1 - ramp(f, 12, 18)) * force : 0;
  const turnSide = lead * (skill === 1 ? -1 : 1);
  const twistY = .038 * breathe + .12 * step + turnSide * (.178 * draw + twist * strike - .044 * release);
  const pitchX = .024 * breathe + .123 * run - .072 * draw + .134 * strike + .23 * rush;
  const tiltZ = -.044 * sway + turnSide * (.04 * draw - .059 * strike) - lead * .128 * rush;
  const move = new T.Vector3(
    .008 * sway + lead * (.024 * rush - .009 * draw + .007 * strike),
    .003 * breathe + bounce * (.012 * bob - .021 * run) - .014 * draw - .027 * rush,
    .006 * strike - .005 * draw,
  );
  if (seated) move.set(0, 0, 0);
  if (gait === 'glide') move.y = bounce * (.014 * breathe + .025 * run + .015 * sway + .02 * strike);
  turn('Spine', pitchX, twistY, tiltZ);
  turn('Head', -.76 * pitchX + .017 * bob, -.76 * twistY + .046 * lean, -.64 * tiltZ + .018 * breathe);
  turn('Cape', .17 * run + .037 * bob + .155 * rush + .1 * release, 0, .048 * step);
  turn('Skirt', -.12 * run, -.042 * step, .04 * sway - .025 * strike);
  for (const side of sides) {
    const suffix = sideName(side);
    turn(`Ponytail_${suffix}`, .119 * run - .045 * bob + .1 * release + .16 * rush, .032 * step,
      side * (.022 * breathe + .043 * bob + .053 * strike) + .069 * sway);
    if (!seated) {
      const airborne = Math.max(0, -side * sway);
      const gaitScale = gait === 'run' ? 1 : .28;
      const lift = airborne * airborne * gaitScale;
      const thigh = (-.29 * side * step - .12 * run) * stride * gaitScale - .13 * rush - .067 * draw;
      const knee = (.09 * run * gaitScale + .568 * lift) * stride + .28 * rush + .113 * draw;
      turn(`Thigh_${suffix}`, thigh, 0, side * (.017 * run - .032 * side * step + .014 * rush));
      turn(`Shin_${suffix}`, knee, 0, 0);
      turn(`Foot_${suffix}`, -thigh - knee + .461 * lift - .06 * side * step, 0, 0);
    }
    // The cat and parasol are shared between both hands. Keep those grips rigid.
    if (segmented && (tier === 1 || tier === 2)) continue;
    const primary = side === lead || kind === 'burst' || kind === 'guard';
    const power = strike * (primary ? 1 : -.24) * swing;
    const counter = side * step * swing * (seated ? .06 : .217);
    const pull = draw * (primary ? .15 : -.07);
    const grip = segmented && tier === 4 && side > 0 ? .19 : 1;
    turn(`UpperArm_${suffix}`, grip * (counter + pitch * power + pull + .244 * rush + .02 * breathe),
      side * sweep * power * grip, side * grip * (spread * power + .066 * draw + .04 * run));
    turn(`Forearm_${suffix}`, grip * (-.119 * run - .073 * side * sway + bend * power - .133 * draw),
      grip * side * .048 * strike, 0);
    turn(`Hand_${suffix}`, grip * (.095 * release - .046 * draw), grip * .077 * side * strike, 0);
  }
  return { move, turns };
}

/** Sample in seconds at 24 Hz. The last sample duplicates the first for seamless loops. */
export function clips(nodes: Map<Part, T.Object3D>, height: number, profile: MotionProfile, tier: number) {
  return names.map(name => {
    const n = duration[name];
    const times = Array.from({ length: n + 1 }, (_, i) => i / 24);
    const frames = times.map((_, i) => sample(name, i % n, profile, nodes.has('Skirt'), tier));
    const offsets = name === 'run' && profile.gait === 'run'
      ? frames.map(({ move, turns }, i) => strideFrame(nodes, height, profile, 2 * PI * (i % n) / n, move, turns))
      : [];
    const tracks: T.KeyframeTrack[] = [];
    for (const [part, object] of nodes) {
      if (offsets[0]?.has(part)) {
        const values = offsets.flatMap(frame => frame.get(part)!.toArray());
        tracks.push(new T.VectorKeyframeTrack(object.name + '.position', times, values));
      }
      if (part === 'Hips') {
        if (profile.gait !== 'seated') {
          const values = frames.flatMap(({ move }) => move.multiplyScalar(height).add(object.position).toArray());
          tracks.push(new T.VectorKeyframeTrack(object.name + '.position', times, values));
        }
      } else if (frames[0].turns.has(part)) {
        const values = frames.flatMap(({ turns }) => turns.get(part)!.multiply(object.quaternion).normalize().toArray());
        tracks.push(new T.QuaternionKeyframeTrack(object.name + '.quaternion', times, values));
      }
    }
    return new T.AnimationClip(name, n / 24, tracks).optimize();
  });
}
