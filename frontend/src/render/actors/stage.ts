import RenderWorker from '../../../../models/runtime/render-worker?worker&inline';
import { grades } from '../../../../shared/skins';
import { createBattleStage } from '../../../../models/runtime/stage';
import type { Pose } from '../../../../models/runtime/pose';
import { currentMode } from '../display';

let stage: ReturnType<typeof createBattleStage> | null | undefined;

export function use3D() {
  return currentMode.value === '3d';
}

export function clearModels() {
  stage?.clear();
  stage = undefined;
}

export function finishModelFrame() {
  stage?.finishFrame();
}

export function drawModel(c: CanvasRenderingContext2D, id: number, tier: number, pose: Pose, unit: object) {
  if (
    !use3D() ||
    location.protocol === 'file:' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap === 'undefined'
  )
    return false;
  try {
    if (stage === undefined)
      stage = createBattleStage(new RenderWorker(), import.meta.env.ARENA_MODEL_HASHES, grades.length);
    return stage?.draw(c, id, tier, pose, unit) ?? false;
  } catch {
    // A failed WebGL context must not interrupt the battle canvas.
    stage?.clear();
    stage = null;
    return false;
  }
}
