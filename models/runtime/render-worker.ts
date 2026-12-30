import { HemisphereLight, OrthographicCamera, Scene, WebGLRenderer } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createPlayer } from './clips';
import { disposeModel } from './dispose';
import { cameraFocus, cameraHalfHeight, orbit, type RequestFrame, type RenderedFrame } from './stage';

// A file: page and its worker may have different opaque origins. Share the Blob handle once.
const sources = new Map<string, Blob>();
async function loadModel(url: string) {
  const source = sources.get(url);
  const response = source ? new Response(source) : await fetch(url);
  if (!response.ok) throw Error('模型暂不可用');
  const bytes = source?.type === 'application/gzip' && response.body
    ? new Response(response.body.pipeThrough(new DecompressionStream('gzip')))
    : response;
  const { scene, animations } = await new GLTFLoader().parseAsync(await bytes.arrayBuffer(), '');
  try {
    const player = createPlayer(scene, animations);
    const world = new Scene();
    world.add(scene, new HemisphereLight(0xffffff, 0xffefdf, 0.83));
    return {
      world,
      apply: player.apply,
      dispose() {
        player.dispose();
        disposeModel(scene);
      },
    };
  } catch (error) {
    disposeModel(scene);
    throw error;
  }
}
type Actor = Awaited<ReturnType<typeof loadModel>>;
const models = new Map<string, Promise<Actor>>();
const retry = new Map<string, number>();
function acquire(url: string) {
  if ((retry.get(url) ?? 0) > performance.now()) return;
  let pending = models.get(url);
  if (pending) models.delete(url);
  else {
    if (models.size >= 16) {
      const key = models.keys().next().value!;
      void models.get(key)!.then(
        (model) => model.dispose(),
        () => {},
      );
      models.delete(key);
    }
    pending = loadModel(url).catch((error) => {
      if (models.get(url) === pending) models.delete(url);
      retry.set(url, performance.now() + 30000);
      throw error;
    });
  }
  models.set(url, pending);
  return pending;
}
const canvas = new OffscreenCanvas(144, 144);
const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
const half = cameraHalfHeight;
const camera = new OrthographicCamera(-half, half, half, -half, 0.01, 25);

self.onmessage = async ({ data: { id, url, pose, source } }: MessageEvent<RequestFrame>) => {
  if (source) sources.set(url, source);
  let bitmap: ImageBitmap | undefined;
  try {
    const model = await acquire(url);
    if (model && !renderer.getContext().isContextLost()) {
      model.apply(pose);
      camera.position.set(...orbit(pose.heading));
      camera.lookAt(0, cameraFocus, 0);
      renderer.render(model.world, camera);
      bitmap = canvas.transferToImageBitmap();
    }
  } catch {
    // The main canvas keeps drawing the original directional art.
  }
  self.postMessage({ id, bitmap } satisfies RenderedFrame, { transfer: bitmap ? [bitmap] : [] });
};
