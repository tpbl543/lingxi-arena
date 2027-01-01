import type { Point } from './battle.ts';
import { WORLD, viewHeight, viewWidth } from './maps.ts';
import { arenaLeft } from './world.ts';

// 地图边界内移相机。两层地图分别按同一画面尺寸计算。
export function viewCenter(f: Point): Point {
  const left = arenaLeft(f.x);
  return {
    x: left + Math.max(viewWidth / 2, Math.min(WORLD - viewWidth / 2, f.x - left)),
    y: Math.max(viewHeight / 2, Math.min(WORLD - viewHeight / 2, f.y)),
  };
}

export function inFrame(center: Point, p: Point) {
  return Math.abs(p.x - center.x) <= viewWidth / 2 && Math.abs(p.y - center.y) <= viewHeight / 2;
}
