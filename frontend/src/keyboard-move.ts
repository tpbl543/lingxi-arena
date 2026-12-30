import { stickVector } from './render/projection';

// Compare directions on the battlefield, after undoing camera pitch and skew.
// A diagonal key pair must have the same maximum speed as a single key.
export function keyboardMove(x: number, y: number, scale: number, firingAngle?: number) {
  const move = stickVector(x, y, scale);
  if (firingAngle == null || (!x && !y)) return move;
  const length = Math.hypot(move.x, move.y);
  const alignment = (move.x * Math.cos(firingAngle) + move.y * Math.sin(firingAngle)) / length;
  const factor = (0.6 + 0.4 * alignment) / length;
  return { x: move.x * factor, y: move.y * factor };
}
