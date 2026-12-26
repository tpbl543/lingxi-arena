import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pixelRatio, resizeSurface } from '../src/render/surfaces';

test('高分屏、触屏和恢复期限制绘图像素，普通屏幕保留原尺寸', () => {
  assert.equal(pixelRatio(1920, 1080, 1, false, false), 1);
  assert.equal(pixelRatio(844, 390, 3, true, false), 2);
  const w = 3840, h = 2160;
  for (const touch of [false, true]) {
    const ratio = pixelRatio(w, h, 2, touch, false);
    assert(w * h * ratio ** 2 <= (touch ? 2.56e6 : 2 ** 22) + 1);
    assert.equal(pixelRatio(w, h, 2, touch, true), 0.5);
  }
  assert(pixelRatio(5000, 400, 1, false, false) * 5000 <= 4096);
});

test('旋转时先缩短边，尺寸未变不清空画布', () => {
  let w = 900, h = 1920;
  const changes: number[][] = [];
  const surface = {
    get width() { return w; },
    set width(value) { w = value; changes.push([w, h]); },
    get height() { return h; },
    set height(value) { h = value; changes.push([w, h]); },
  } as HTMLCanvasElement;
  resizeSurface(surface, 1920, 900);
  resizeSurface(surface, 1920, 900);
  resizeSurface(surface, 900, 1920);
  assert.deepEqual(changes, [[900, 900], [1920, 900], [900, 900], [900, 1920]]);
});
