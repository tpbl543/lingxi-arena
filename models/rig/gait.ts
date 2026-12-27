import { Quaternion, Vector3, type BufferGeometry, type Object3D } from 'three';
import { sideName, sides, type MotionProfile, type Part, type Side } from './types';

// Measure the soles on this skin's actual mesh. Some silhouettes already have
// a raised foot or one shoe crossing the centre line. Ignore coat hems.
export function sole(geometry: BufferGeometry, id: number, side: Side, floor: number, height: number) {
  const positions = geometry.getAttribute('position');
  const edge = side < 0 ? (id === 4 ? -.05 : .02)
    : new Map([[4, .061], [10, .1], [11, .085], [15, .145], [22, .155]]).get(id) ?? .038;
  const vertices: Vector3[] = [];
  let y = Infinity;
  for (let i = 0; i < positions.count; i++) {
    const v = new Vector3().fromBufferAttribute(positions, i);
    v.y -= floor;
    v.divideScalar(height);
    if (v.y > .25) continue;
    vertices.push(v);
    if (side * v.x >= edge && side * v.x < .33) y = Math.min(y, v.y);
  }
  const toes = vertices.filter(v => v.y < y + .017 && side * v.x >= edge && side * v.x < .33)
    .map(v => v.x).sort((a, b) => a - b);
  const center = toes[Math.floor(toes.length / 2)];
  const pad = vertices.filter(v => Math.abs(v.x - center) < .066 && v.y >= y - 1e-6 && v.y < y + .036 &&
    side * v.x >= (id === 15 || id === 22 ? edge : -.05));
  if (!pad.length) throw Error('无法定位脚底 ' + id + '/' + side);
  const mid = (axis: 'x' | 'z') => {
    const values = pad.map(v => v[axis]);
    return (Math.min(...values) + Math.max(...values)) / 2;
  };
  return new Vector3(mid('x'), y, mid('z'));
}

const unit = (v: Vector3) => v.clone().normalize();
const align = (from: Vector3, to: Vector3) => new Quaternion().setFromUnitVectors(unit(from), unit(to));

// Offline two-bone IK. Put the support foot under its hip, roll through
// toe-off, then fold the trailing knee as that foot passes the other ankle.
export function strideFrame(
  nodes: Map<Part, Object3D>, height: number, profile: MotionProfile, phase: number,
  move: Vector3, turns: Map<Part, Quaternion>,
) {
  const offsets = new Map<Part, Vector3>();
  const rigid = nodes.has('Skirt');
  const hips = nodes.get('Hips')!.position;
  for (const side of sides) {
    const suffix = sideName(side);
    const thigh: Part = `Thigh_${suffix}`, shin: Part = `Shin_${suffix}`, foot: Part = `Foot_${suffix}`;
    const origin = nodes.get(thigh)!.position;
    const upper = nodes.get(shin)!.position, lower = nodes.get(foot)!.position;
    const reach = rigid ? upper.length() + lower.length() : hips.y - .055 * height;
    const step = side * Math.cos(phase), support = side * Math.sin(phase);
    const lift = (Math.max(0, .16 - support) / 1.16) ** 2;
    const pitch = .52 * lift * (1 - .55 * step) - .08 * Math.max(0, step) ** 4;
    const ankle = new Vector3(
      side * (rigid ? .049 : .073) * height,
      (rigid ? hips.y + upper.y + lower.y : .055 * height) + reach * (rigid ? .15 - .055 * step : .29 - .095 * step) * lift,
      reach * (rigid ? .345 * profile.stride * step - .08 * lift : .39 * profile.stride * step - .045 * lift),
    ).sub(origin).sub(hips).addScaledVector(move, -height);
    const len = Math.min(ankle.length(), reach * .999);
    if (rigid) ankle.setLength(len);
    const axis = unit(ankle);
    const bend = new Vector3(0, 0, 1).addScaledVector(axis, -axis.z).normalize();
    const a = rigid ? upper.length() : reach / 2, b = rigid ? lower.length() : reach / 2;
    const along = (a * a - b * b + len * len) / (2 * len);
    const knee = ankle.clone().multiplyScalar(along / len)
      .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - along * along)));
    const calf = ankle.clone().sub(knee);
    const hipRotation = align(upper, knee), kneeRotation = align(lower, calf);
    turns.set(thigh, hipRotation);
    turns.set(shin, hipRotation.clone().invert().multiply(kneeRotation));
    turns.set(foot, kneeRotation.clone().invert().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch)));
    // The sculpted shells include the drawn pose, so one side can start
    // shorter. Restore the segment lengths only on the moving clip.
    if (!rigid) {
      offsets.set(shin, knee.applyQuaternion(hipRotation.clone().invert()));
      offsets.set(foot, calf.applyQuaternion(kneeRotation.clone().invert()));
    }
  }
  return offsets;
}
