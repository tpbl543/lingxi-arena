import * as T from 'three';
import { sole } from './gait';
import { sideName, sides, type Part } from './types';

const smooth = (from: number, to: number, v: number) => T.MathUtils.smoothstep(v, from, to);

// Normalized rest landmarks measured on each actor's source silhouette.
// The hands in several outfits overlap the chest, so use a broad arm blend
// and leave the central torso (including any held object) with the spine.
function landmarks(id: number) {
  const small = [0, 1, 11, 14, 18, 23, 24].includes(id);
  return {
    shoulder: id === 14 ? .52 : small ? .61 : id === 3 ? .64 : .695,
    hip: id === 14 ? .27 : small ? .355 : .411,
    hem: [9, 14, 15, 19, 21, 22].includes(id),
  };
}

/** Bind the shell with the same weights at coincident UV seams. */
export function bindShell(scene: T.Group, id: number, seated: boolean) {
  const nodes = new Map<Part, T.Object3D>();
  const mesh = scene.children.find((o): o is T.Mesh => o instanceof T.Mesh);
  if (!mesh || mesh instanceof T.SkinnedMesh) throw Error('Expected a single source mesh for actor ' + id);
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const height = bounds.max.y - bounds.min.y;
  const floor = bounds.min.y;
  if (!Number.isFinite(height) || height < .1) throw Error('Invalid actor bounds ' + id);
  const { shoulder, hip, hem } = landmarks(id);
  const bones: T.Bone[] = [];
  function joint(name: Part, parent: number | null, x: number, y: number, z = 0) {
    const bone = new T.Bone();
    bone.name = name;
    bone.position.set(x * height, floor + y * height, z * height);
    if (parent !== null) {
      const ancestor = bones[parent];
      bone.position.sub(ancestor.getWorldPosition(new T.Vector3()));
      ancestor.add(bone);
    }
    nodes.set(name, bone);
    return bones.push(bone) - 1;
  }
  const hips = joint('Hips', null, 0, hip);
  const spine = joint('Spine', hips, 0, hip + .04);
  const head = joint('Head', spine, 0, shoulder + .06);
  const legs = sides.map(side => {
    const label = sideName(side);
    const thigh = joint(`Thigh_${label}`, hips, side * .064, hip);
    const pad = seated ? new T.Vector3(side * .13, 0, 0) : sole(geometry, id, side, floor, height);
    const shin = joint(`Shin_${label}`, thigh, (side * .064 + pad.x) / 2, (hip + pad.y + .055) / 2, pad.z / 2);
    const foot = joint(`Foot_${label}`, shin, pad.x, pad.y + .055, pad.z);
    return { thigh, shin, foot, pad };
  });
  const arms = sides.map(side => {
    const label = sideName(side);
    const upper = joint(`UpperArm_${label}`, spine, side * .117, shoulder);
    const lower = joint(`Forearm_${label}`, upper, side * .16, shoulder - .108);
    const hand = joint(`Hand_${label}`, lower, side * .181, shoulder - .194);
    return { upper, lower, hand };
  });
  const pos = geometry.getAttribute('position');
  const index = new Uint16Array(4 * pos.count);
  const weight = new Float32Array(4 * pos.count);
  const influences = new Float64Array(bones.length);
  const byWeight = bones.map((_, i) => i);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / height, y = (pos.getY(i) - floor) / height;
    const z = pos.getZ(i) / height;
    const split = (legs[0].pad.x + legs[1].pad.x) / 2 * (1 - smooth(hip * .5, hip, y));
    const left = smooth(-.021, .021, x - split);
    const handSide = smooth(-.045, .045, x);
    const outer = Math.abs(x);
    influences.fill(0);
    // The long central panels between the boots are cloth, not a third leg.
    const legPanel = id === 22 ? smooth(.09, .155, Math.abs(x - split)) : 1;
    const legsShare = seated ? 0 : legPanel * (1 - smooth(hip - (hem ? .18 : .085), hip + .03, y));
    const chestShare = smooth(hip - .025 + (seated ? .10 : 0), hip + .13 + (seated ? .087 : 0), y);
    const headShare = smooth(shoulder + .005, shoulder + .107, y);
    // Wheelchair, long coat and rear surfaces stay anchored to the trunk.
    const side = smooth(.061, .165, outer) * (seated ? 1 - smooth(.17, .23, outer) : 1);
    const sleeves = smooth(hip - .045, hip + .093, y) * (1 - smooth(shoulder - .034, shoulder + .053, y));
    const armsShare = side * sleeves * (.27 + .73 * smooth(-.1, .04, z));
    const core = 1 - legsShare;
    const armsTotal = core * armsShare;
    const trunk = core - armsTotal;
    influences[hips] = trunk * (1 - chestShare);
    influences[spine] = trunk * chestShare * (1 - headShare);
    influences[head] = trunk * chestShare * headShare;
    for (let j = 0; j < 2; j++) {
      const k = j ? left : 1 - left;
      const { thigh, shin, foot, pad } = legs[j];
      const kneeY = (hip + pad.y + .055) / 2;
      const knee = 1 - smooth(kneeY - .068, kneeY + .068, y);
      const ankle = 1 - smooth(pad.y + .034, pad.y + .103, y);
      influences[thigh] = k * legsShare * (1 - knee);
      influences[shin] = k * legsShare * knee * (1 - ankle);
      influences[foot] = k * legsShare * knee * ankle;
      const { upper, lower, hand } = arms[j];
      const wrist = 1 - smooth(shoulder - .207, shoulder - .125, y);
      const elbow = 1 - smooth(shoulder - .142, shoulder - .055, y);
      const arm = (j ? handSide : 1 - handSide) * armsTotal;
      influences[upper] = arm * (1 - elbow);
      influences[lower] = arm * elbow * (1 - wrist);
      influences[hand] = arm * elbow * wrist;
    }
    byWeight.sort((a, b) => influences[b] - influences[a] || a - b);
    const sum = influences[byWeight[0]] + influences[byWeight[1]] + influences[byWeight[2]] + influences[byWeight[3]];
    for (let j = 0; j < 4; j++) {
      index[i * 4 + j] = byWeight[j];
      weight[i * 4 + j] = influences[byWeight[j]] / sum;
    }
  }
  geometry.setAttribute('skinIndex', new T.BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new T.BufferAttribute(weight, 4));
  const actor = new T.SkinnedMesh(geometry, mesh.material);
  actor.name = mesh.name;
  actor.position.copy(mesh.position);
  actor.quaternion.copy(mesh.quaternion);
  actor.scale.copy(mesh.scale);
  scene.remove(mesh);
  scene.add(actor, bones[hips]);
  scene.updateMatrixWorld(true);
  actor.bind(new T.Skeleton(bones));
  return { nodes, height };
}
