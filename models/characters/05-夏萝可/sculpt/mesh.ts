import * as T from 'three';
import { createSolidCharlotte } from './charlotte-solid';

// Keep the editable head, hair and outfit hierarchy. The preview draws an
// extra outline and contact shadow with shaders that cannot travel in glTF.
export function charlotteMesh(art: HTMLImageElement, tier: number) {
  const rig = createSolidCharlotte(art, tier);
  const root = rig.scene.children.find(o => o instanceof T.Group);
  if (!root) throw Error('夏萝可缺少身体分组');
  rig.head.name = '头部';
  if (rig.head.parent) rig.head.parent.name = '颈部';
  const discard: T.Object3D[] = [];
  const materials = new Map<T.Material, T.Material>();
  function part(o: T.Object3D) {
    for (let p: T.Object3D | null = o; p; p = p.parent) if (p === rig.head) return '头部';
    return '身体';
  }
  let n = 0;
  root.traverse(o => {
    if (!(o instanceof T.Mesh)) return;
    const m = o.material;
    if (m instanceof T.ShaderMaterial || m.transparent) {
      discard.push(o);
      return;
    }
    if (!(m instanceof T.MeshPhongMaterial || m instanceof T.MeshBasicMaterial)) {
      throw Error('无法转换夏萝可材质 ' + m.type);
    }
    o.name = part(o) + ' · ' + String(++n).padStart(3, '0');
    if (o.geometry.getAttribute('portraitUV')) {
      o.name = '脸部 · 下颌加宽';
      o.geometry.deleteAttribute('portraitUV');
    }
    if (!materials.has(m)) {
      const lit = m instanceof T.MeshPhongMaterial ? m.color.clone() : new T.Color(0, 0, 0);
      const emission = m instanceof T.MeshPhongMaterial ? m.emissive.clone() : m.color.clone();
      if (m instanceof T.MeshPhongMaterial && !m.emissiveMap) {
        emission.copy(lit).multiplyScalar(0.24);
        lit.multiplyScalar(0.76);
      }
      const mat = new T.MeshStandardMaterial({
        color: lit,
        emissive: emission,
        map: m.map,
        emissiveMap: m.map,
        roughness: 0.85,
        side: T.DoubleSide,
      });
      mat.name = o.name + (m.map ? ' · 纹理' : ' · ' + m.color.getHexString());
      if (m.map) m.map.name = o.name;
      materials.set(m, mat);
    }
    o.material = materials.get(m)!;
  });
  for (const o of discard) o.removeFromParent();
  return root;
}
