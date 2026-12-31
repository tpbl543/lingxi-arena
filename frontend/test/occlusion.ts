import assert from 'node:assert/strict';
import { build } from 'esbuild';
import type { Browser } from 'playwright-core';
import { groundSkew, groundScale } from '../src/render/projection';

declare global {
  interface Window { testCover: typeof import('./occlusion-fixture') }
}

// Exercise Canvas compositing itself, including a gap in the foreground, without
// depending on which character or map the random match selects.
export async function checkOcclusion(browser: Browser) {
  const page = await browser.newPage();
  try {
    const { outputFiles } = await build({
      entryPoints: ['frontend/test/occlusion-fixture.ts'], bundle: true, write: false,
      platform: 'browser', globalName: 'testCover',
    });
    await page.addScriptTag({ content: outputFiles[0].text });
    const pixels = await page.evaluate(({ skew, groundY }) => {
      const { captureBody, foreground } = window.testCover;
      const surface = document.createElement('canvas');
      surface.width = surface.height = 192;
      const c = surface.getContext('2d')!;
      c.translate(96, 120);
      c.scale(1, groundY);
      const actor = { x: 0, y: 0 };
      const bounds = { x: -80, y: -96, w: 160, h: 160 };
      const samples = [];
      for (const [visible, width] of [[true, 16], [true, 8], [false, 16]] as const) {
        c.fillStyle = '#ffffff';
        c.fillRect(-96, -160, 192, 270);
        if (visible) captureBody(c, actor, '#00ff00', target => {
          target.fillStyle = '#ff0000';
          target.fillRect(-width, -80, width * 2, 80);
        });
        c.save();
        c.transform(1, 0, -skew, 1, 0, 0);
        foreground(c, bounds, visible ? [actor] : [], target => {
          target.save();
          target.transform(1, 0, skew, 1, 0, 0);
          target.fillStyle = '#0000ff';
          target.fillRect(-52, -45, 104, 14);
          target.fillRect(-52, -20, 104, 30);
          target.restore();
        });
        c.restore();
        const [exposed, covered, edge, opening, outside] = [[0,-51],[0,-10],[16,-10],[16,-20],[36,-10]]
          .map(([x, y]) => [...c.getImageData(96 + x, 120 + y, 1, 1).data]);
        samples.push({ exposed, covered, edge, opening, outside });
      }
      c.fillStyle = '#fff';
      c.fillRect(-96, -160, 192, 270);
      captureBody(c, undefined, '', target => {
        target.fillStyle = '#0000ff';
        target.fillRect(-12, -70, 24, 70);
      }, 1);
      const tint = [...c.getImageData(96, 97, 1, 1).data];
      const floor = [...c.getImageData(72, 97, 1, 1).data];
      return { samples, tint, floor };
    }, { skew: groundSkew, groundY: groundScale });
    const [first, moved, hidden] = pixels.samples;
    assert.ok(pixels.tint[0] > pixels.tint[2], '受击时人物轮廓内出现红色');
    assert.deepEqual(pixels.floor, [255,255,255,255], '红色不溢出到地面');
    assert.deepEqual(first.exposed, [255, 0, 0, 255]);
    assert.deepEqual(first.covered, [0, 0, 255, 255]);
    assert.deepEqual(first.outside, first.covered);
    assert.ok(first.edge[1] > 160 && first.edge[0] < 40, '轮廓沿当帧外缘显示');
    assert.deepEqual(first.opening, [255, 255, 255, 255]);
    assert.deepEqual(moved.edge, first.covered);
    assert.deepEqual(hidden.edge, first.covered);
    console.log('前景保持实色，缝隙、动作变化和隐藏角色不残留轮廓');
    const crates = await page.evaluate(() => [56, 78].flatMap(size =>
      [.64, 1, 2].map(scale => window.testCover.sampleCrate(size, scale))));
    for (const { lid, front, side } of crates) {
      assert.ok(lid > front + 15 && front > side + 10, '箱盖、正面和背光侧面应有清晰的明暗层次');
    }
    console.log('不同尺寸和缩放下木箱三个面保持明暗区分');
    const cars = await page.evaluate(() => [
      window.testCover.sampleVehicle(110, 56), window.testCover.sampleVehicle(58, 98),
    ]);
    for (const car of cars) {
      assert.ok(car.brighter > 2000, '受击时车身高亮');
      assert.equal(car.spill, 0, '车身外不出现白色矩形');
      assert.ok(car.restored, '受击高亮不能污染静态缓存');
    }
    console.log('横竖两种车身的受击高亮仅覆盖实体，下一帧恢复');
    const patches = await page.evaluate(() => {
      const { sampleGrass } = window.testCover;
      return [[78, .84], [91, 1.36], [92, 1], [95, 1.5]].map(([r, zoom]) => sampleGrass(r, zoom));
    });
    for (const { results, restored } of patches) {
      for (const sample of results) {
        assert.equal(sample.outside, 0, '角色进草不重绘周边草叶、边界和其他人的轮廓');
        assert.ok(sample.covered > 10 && sample.rim > 5, '草叶遮住身体并保留空心轮廓');
      }
      assert.ok(restored, '退出再进入时草丛纹理不变');
    }
    console.log('不同缩放下多人进出草丛，遮挡与轮廓仅作用于当前角色');
  } finally {
    await page.close();
  }
}
