import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { OrthographicCamera } from 'three';
import { bindActor } from '../rig/bind';
import { clipNames } from '../runtime/clips';
import { disposeModel } from '../runtime/dispose';

declare global {
  interface Window {
    bakeActor(id: number, tier: number): Promise<number>;
  }
}
window.bakeActor = async (id, tier) => {
  const { scene, cameras } = await new GLTFLoader().loadAsync('/static.glb');
  try {
    const animations = bindActor(scene, id, tier);
    if (
      !clipNames.every((name) =>
        animations.some((clip) => clip.name === name && clip.duration > 0 && clip.tracks.length),
      )
    )
      throw Error('动作不完整');
    // GLTFLoader reads ±xmag and ±ymag, while this exporter writes right*2
    // and top*2. Compensate on this throwaway scene so framing survives baking.
    for (const camera of cameras) {
      if (!(camera instanceof OrthographicCamera)) continue;
      camera.left *= 0.5;
      camera.right *= 0.5;
      camera.top *= 0.5;
      camera.bottom *= 0.5;
      camera.updateProjectionMatrix();
    }
    scene.updateMatrixWorld(true);
    const result = await new GLTFExporter().parseAsync(scene, { binary: true, trs: true, animations });
    if (!(result instanceof ArrayBuffer)) throw Error('导出不是 GLB');
    const sent = await fetch('/animated.glb', { method: 'POST', body: result });
    if (!sent.ok) throw Error('动画导出失败');
    return result.byteLength;
  } finally {
    disposeModel(scene);
  }
};
