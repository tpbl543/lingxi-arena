import * as T from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { disposeModel } from '../runtime/dispose';

function dispose(asset: GLTF) {
  for (const scene of asset.scenes) disposeModel(scene);
}

export function createStage(canvas: HTMLCanvasElement, onZoom: (value: number) => void) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const world = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 1000);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = .4;
  controls.maxZoom = 6;
  controls.autoRotateSpeed = 1.6;
  const center = new T.Vector3();
  const size = new T.Vector3(1, 2, 1);
  let model: GLTF | undefined, mixer: T.AnimationMixer | undefined, action: T.AnimationAction | undefined;
  let dirty = true, layout = true;
  controls.addEventListener('change', () => {
    dirty = true;
    onZoom(camera.zoom);
  });
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return false;
    const ratio = Math.min(devicePixelRatio, 2);
    if (renderer.getPixelRatio() !== ratio || canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio))
      renderer.setDrawingBufferSize(w, h, ratio);
    const half = Math.max(size.y, Math.hypot(size.x, size.z) * h / w) * .61;
    camera.top = half;
    camera.bottom = -half;
    camera.right = half * w / h;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    layout = false;
    return true;
  }
  // Changing either backing dimension clears WebGL. Resize only inside the
  // frame that will immediately repaint it, including while playback is paused.
  function invalidateLayout() { layout = dirty = true; }
  new ResizeObserver(invalidateLayout).observe(canvas);
  canvas.addEventListener('webglcontextrestored', invalidateLayout);

  function zoom(factor: number) {
    camera.zoom = T.MathUtils.clamp(factor, controls.minZoom, controls.maxZoom);
    camera.updateProjectionMatrix();
    onZoom(camera.zoom);
    dirty = true;
  }
  function frame(degrees: number, face = false) {
    const angle = T.MathUtils.degToRad(degrees);
    const distance = size.length() * 3;
    controls.target.copy(center);
    if (face) controls.target.y += size.y * .30;
    camera.position.set(Math.sin(angle), 0, Math.cos(angle)).multiplyScalar(distance).add(controls.target);
    camera.far = distance * 8;
    camera.near = Math.max(.0001, distance / 1000);
    zoom(face ? 2.6 : 1);
    controls.update();
  }
  function clear() {
    mixer?.stopAllAction();
    if (model) {
      mixer?.uncacheRoot(model.scene);
      dispose(model);
      world.clear();
    }
    mixer = model = action = undefined;
    dirty = true;
  }
  async function load(data: ArrayBuffer, signal: AbortSignal) {
    // Local GLB imports must be self-contained, including their textures.
    const manager = new T.LoadingManager().setURLModifier(url => {
      if (url.startsWith('blob:') || url.startsWith('data:')) return url;
      throw Error('模型引用了外部资源');
    });
    const gltf = await new GLTFLoader(manager).parseAsync(data, '');
    if (signal.aborted) { dispose(gltf); return; }
    const box = new T.Box3().setFromObject(gltf.scene, true);
    const nextSize = box.getSize(new T.Vector3());
    if (box.isEmpty() || !Number.isFinite(nextSize.length()) || nextSize.y <= 0) {
      dispose(gltf);
      throw Error('无有效模型');
    }
    // The displayed scene and camera stay valid while another GLB is loading.
    clear();
    size.copy(nextSize);
    box.getCenter(center);
    model = gltf;
    mixer = new T.AnimationMixer(gltf.scene);
    let lit = false;
    gltf.scene.traverse(node => { if (node instanceof T.Light) lit = true; });
    world.add(gltf.scene, new T.HemisphereLight(0xffffff, 0xffefdf, lit ? .83 : 1.45));
    if (!lit) {
      const key = new T.DirectionalLight(0xfff8f1, 2.25);
      key.position.set(-4, 5, 7);
      const rim = new T.DirectionalLight(0xdeeeff, 1.8);
      rim.position.set(4, 3, -5);
      world.add(key, rim);
    }
    invalidateLayout();
    frame(0);
    return gltf.animations.filter(clip => clip.duration > 0);
  }
  function select(clip: T.AnimationClip) {
    action?.stop();
    action = mixer?.clipAction(clip).reset().play();
    dirty = true;
  }
  function render(dt: number, time: number) {
    if (action && action.time !== time) {
      action.time = time;
      dirty = true;
    }
    if (controls.autoRotate) controls.update(dt);
    if (!dirty || !model || (layout && !resize())) return;
    mixer?.update(0);
    renderer.render(world, camera);
    dirty = false;
  }
  return { load, select, render, frame, controls, magnify: (amount: number) => zoom(camera.zoom * amount) };
}
