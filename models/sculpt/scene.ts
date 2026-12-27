import * as T from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { charlotteMesh } from '../characters/05-夏萝可/sculpt/mesh';
import { bodyMesh } from './body';
import { skinView } from './views';
import { sheetId } from '../shared/directions';

export type SculptJob = { id: number; tier: number; alias: string; skin: string; key: string; segmented: boolean };

async function bitmap(name: string) {
  const img = new Image();
  img.src = '/looks/' + name;
  await img.decode();
  return img;
}

async function makeStatic({ id, tier, alias, skin, key, segmented }: SculptJob) {
  const scene = new T.Scene();
  const actor = segmented
    ? charlotteMesh(await bitmap(key + '.jpg'), tier)
    : bodyMesh(skinView(id, tier, await bitmap(32 + id + '.webp'), await bitmap(sheetId(id, tier) + '.webp')), key, skin);
  actor.name = scene.name = alias + ' · ' + skin;
  scene.add(actor);
  scene.updateMatrixWorld(true);

  const box = new T.Box3().setFromObject(actor, true);
  const center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3());
  if (!Number.isFinite(size.length()) || size.y < 1 || size.z < 0.05) throw Error('模型体积异常 ' + key);
  const r = Math.max(size.x, size.y) * 0.29;
  const camera = new T.OrthographicCamera(-r, r, r, -r, 0.1, 80);
  camera.name = '全身 · 正面';
  camera.position.copy(center).add(new T.Vector3(0, 0, 12));
  camera.lookAt(center);
  scene.add(camera);
  const lights = [[-4, 6, 7, 2.4], [3, 2, 5, 1.15], [3, 5, -6, 1.7]];
  for (const [i, [x, y, z, intensity]] of lights.entries()) {
    const light = new T.DirectionalLight(0xffffff, intensity);
    light.name = ['主光', '补光', '轮廓光'][i];
    light.position.set(x, y, z);
    light.lookAt(0, 0, 0);
    light.add(light.target);
    light.target.position.set(0, 0, -1);
    scene.add(light);
  }
  scene.updateMatrixWorld(true);

  const data = await new GLTFExporter().parseAsync(scene, { binary: true, trs: true, onlyVisible: true });
  if (!(data instanceof ArrayBuffer)) throw Error('静态模型需要二进制 glTF');
  const sent = await fetch('/output', { method: 'POST', body: data });
  if (!sent.ok) throw Error('导出失败 ' + key);
  return data.byteLength;
}

declare global {
  interface Window { makeStatic: typeof makeStatic }
}
window.makeStatic = makeStatic;
