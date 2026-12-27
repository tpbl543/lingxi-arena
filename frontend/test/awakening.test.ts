import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Awakening } from '../src/render/awakening.ts';
import { configure, wire } from '../src/render/brush.ts';

test('觉醒镜头平滑拉远后保持稳定，按剩余时间收回，中断时立即复原', () => {
  const effect = new Awakening();
  assert.equal(effect.sample(0, 0, false), 1);
  assert.equal(effect.sample(100, 3, false), 1);
  const entering = effect.sample(270, 2.83, false);
  const steady = effect.sample(500, 2.6, false);
  assert.ok(.93 < steady && steady < entering && entering < 1);
  assert.equal(effect.sample(1900, 1.2, false), steady);
  assert.equal(effect.sample(2860, .24, false), entering);
  assert.equal(effect.sample(3100, 0, false), 1);
  assert.equal(effect.sample(3200, 5, false), 1);
  assert.equal(effect.sample(3600, 4.6, false), steady);
  assert.equal(effect.sample(3610, 0, false), 1);
  const { c, margins, outlines } = recorder();
  effect.paint(c, 800, 450);
  assert.equal(margins.length + outlines.length, 0);
});

function recorder() {
  const margins: number[][] = [], outlines: number[][] = [];
  const stops: string[] = [], dashes: number[][] = [];
  const state: number[][] = [];
  let x = 0, y = 0, dx = 1, dy = 0;
  const ctx: Partial<CanvasRenderingContext2D> = {
    globalAlpha: 1,
    save() { state.push([x, y, dx, dy, ctx.globalAlpha!]); },
    restore() { [x, y, dx, dy, ctx.globalAlpha] = state.pop()!; },
    translate(a, b) { x += dx * a - dy * b; y += dy * a + dx * b; },
    rotate(angle) {
      assert.equal(angle, Math.PI / 2);
      [dx, dy] = [-dy, dx];
    },
    createLinearGradient: () => ({ addColorStop(_offset, color) { stops.push(color); } }),
    fillRect(a, b, w, h) {
      assert.equal(a, 0);
      assert.equal(b, 0);
      const right = x + dx * w - dy * h, bottom = y + dy * w + dx * h;
      margins.push([Math.min(x, right), Math.min(y, bottom), Math.max(x, right), Math.max(y, bottom)]);
    },
    setLineDash(dash) { dashes.push([...dash]); },
    beginPath() {},
    roundRect(a, b, w, h) { outlines.push([a, b, w, h, ctx.globalAlpha!]); },
    stroke() {},
  };
  return { c: ctx as CanvasRenderingContext2D, margins, outlines, stops, dashes, state };
}

test('只绘制四边光晕，画面中央透明，线稿和观察窗口共用轮廓与亮度', () => {
  const effect = new Awakening();
  effect.sample(0, 5, false);
  effect.sample(400, 4.6, false);
  for (const [w, h] of [[844, 390], [390, 844], [3440, 1440]]) {
    const field = recorder(), lens = recorder();
    configure(field.c, wire);
    effect.paint(field.c, w, h);
    effect.paint(lens.c, w, h);
    assert.equal(field.margins.length + field.stops.length, 0);
    assert.ok(field.dashes.length > 0);
    assert.equal(lens.outlines.length, 1);
    assert.deepEqual(field.outlines, lens.outlines);
    assert.ok(lens.stops.at(-1)?.endsWith('00'));
    const depth = lens.margins[0][3];
    assert.ok(depth > 0 && depth < .15 * Math.min(w, h));
    assert.deepEqual(lens.margins, [
      [0, 0, w, depth], [w - depth, 0, w, h], [0, h - depth, w, h], [0, 0, depth, h],
    ]);
    for (const pass of [field, lens]) {
      assert.equal(pass.c.globalAlpha, 1);
      assert.equal(pass.state.length, 0);
    }
  }
});

test('减少动态效果时保留固定扩展视野与静态光圈，释放后没有残留', () => {
  const effect = new Awakening();
  const { c, outlines } = recorder();
  const zoom = effect.sample(0, 2, true);
  assert.ok(zoom < 1);
  effect.paint(c, 800, 450);
  assert.equal(effect.sample(1900, .1, true), zoom);
  effect.paint(c, 800, 450);
  assert.deepEqual(outlines[0], outlines[1]);
  effect.reset();
  effect.paint(c, 800, 450);
  assert.equal(outlines.length, 2);
  assert.equal(effect.sample(2000, 3, false), 1);
});
