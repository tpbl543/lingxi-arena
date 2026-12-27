import * as T from 'three';
import { sideName, sides, type Part } from './types';

// Original joints in the five authored .blend files. Node identifiers must be
// used instead of child order: Blender sorts sibling names on glTF export.
const joints = [
  { legs: [199, 201, 225, 233, 235, 259], arms: [87, 93, 96, 131, 137, 140], skirt: 267, cape: 198 },
  { legs: [252, 254, 278, 286, 288, 312], arms: [87, 93, 96, 131, 137, 140], skirt: 320, cape: 220 },
  { legs: [220, 222, 246, 254, 256, 280], arms: [87, 91, 97, 132, 136, 142], skirt: 288, cape: 181 },
  { legs: [236, 238, 262, 270, 272, 296], arms: [93, 97, 103, 138, 142, 148], skirt: 304, cape: 187 },
  { legs: [300, 302, 334, 342, 344, 376], arms: [87, 90, 96, 143, 146, 152], skirt: 384, cape: 267 },
];

/** Preserve each rigid part, its material and the optional jaw comparison shape. */
export function bindCharlotte(scene: T.Group, tier: number) {
  const nodes = new Map<Part, T.Object3D>();
  const { legs, arms, skirt, cape } = joints[tier];
  function source(key: string | number) {
    const name = typeof key === 'number' ? 'Node_' + key : key;
    const object = scene.getObjectByName(name);
    if (!object) throw Error('Missing Charlotte joint ' + name + ' at tier ' + tier);
    return object;
  }
  function register(part: Part, object: T.Object3D) {
    object.name = part;
    nodes.set(part, object);
    return object;
  }
  // The original upper, lower and end joints are siblings. Introduce neutral
  // pivots so elbows, hands, carried props and feet follow their parent limb.
  function chain(ids: number[], names: Part[]) {
    const sourceParts = ids.map(source);
    let parent = sourceParts[0].parent!;
    for (const [i, object] of sourceParts.entries()) {
      const pivot = register(names[i], new T.Group());
      pivot.position.copy(parent.worldToLocal(object.getWorldPosition(new T.Vector3())));
      parent.add(pivot);
      pivot.attach(object);
      parent = pivot;
    }
  }
  register('Hips', source(2));
  register('Spine', source(3));
  register('Head', source('颈部'));
  register('Skirt', source(skirt));
  if (tier >= 2) register('Cape', source(cape));
  for (const [i, side] of sides.entries()) {
    const s = sideName(side);
    chain(legs.slice(3 * i, 3 * i + 3), [`Thigh_${s}`, `Shin_${s}`, `Foot_${s}`]);
    if (tier !== 1 && tier !== 2) {
      chain(arms.slice(3 * i, 3 * i + 3), [`UpperArm_${s}`, `Forearm_${s}`, `Hand_${s}`]);
    }
    register(`Ponytail_${s}`, source(i === 0 ? 46 : tier === 3 ? 61 : 58));
  }
  return { nodes, height: new T.Box3().setFromObject(scene, true).getSize(new T.Vector3()).y };
}
