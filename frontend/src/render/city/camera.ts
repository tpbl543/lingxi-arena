import { clamp, H, mid, midX, W, type Point } from '../../../../shared/city/map';
import { fieldCamera, groundPosition, groundScale, groundSkew, screenOffset, type GroundView } from '../projection';

const center = { x: midX, y: mid };
const still = { x: 0, y: 0 };

/** The two docks occupy a rectangle. Leave room for the breakwaters and the HUD in overview. */
export function cityCamera(w: number, h: number, focus: Point, follow: boolean, pan = still): GroundView {
  const compact = h < 580 || w < 740;
  const padding = compact ? 12 : 30;
  const top = Math.min(h * .28, compact ? 88 : 146);
  const bottom = Math.min(h * .22, compact ? 64 : 100);
  const overview = Math.max(.01, Math.min((w - padding * 2) / (W + H * groundSkew + 76),
    (h - top - bottom) / (H * groundScale + 156)));
  const s = follow ? Math.max(overview, fieldCamera(w, h, center, true, still).s) : overview;
  const view = { ...center, s, groundY: groundScale };
  if (!follow) return { ...view, ...groundPosition(view, 0, (bottom - top) / 2) };

  // Use the battle zoom, but clamp in projected space so the horizontal harbour
  // doesn't scroll well past the water. Pan and aiming use the same inverse.
  const delta = screenOffset(view, focus);
  const halfX = Math.max(0, (midX + mid * groundSkew + 100) * s - w / 2);
  const halfY = Math.max(0, (mid * groundScale + 115) * s - h / 2);
  const horizontal = clamp(delta.x, -halfX, halfX);
  const vertical = clamp(delta.y - Math.min(36 * s, h * .07), -halfY, halfY);
  const dx = horizontal - clamp(pan.x, -w * .38, w * .38);
  const dy = vertical - clamp(pan.y, -h * .38, h * .38);
  return { ...view, ...groundPosition(view, dx, dy) };
}
