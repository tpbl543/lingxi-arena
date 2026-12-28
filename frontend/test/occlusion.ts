import assert from 'node:assert/strict';
import { build } from 'esbuild';
import type { Browser } from 'playwright-core';
import { groundSkew, groundScale } from '../src/render/projection';

// Exercise Canvas compositing itself, including a gap in the foreground, without
// depending on which character or map the random match selects.
export async function checkOcclusion(browser: Browser) {
  const page = await browser.newPage();
  try {
    const { outputFiles } = await build({
      entryPoints: ['frontend/src/render/occlusion.ts'], bundle: true, write: false,
      platform: 'browser', globalName: 'testCover',
    });
    await page.addScriptTag({ content: outputFiles[0].text });
    const pixels = await page.evaluate(({ skew, groundY }) => {
      const { captureBody, foreground } = (window as Window & typeof globalThis & {
        testCover: typeof import('../src/render/occlusion')
      }).testCover;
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
      return samples;
    }, { skew: groundSkew, groundY: groundScale });
    const [first, moved, hidden] = pixels;
    assert.deepEqual(first.exposed, [255, 0, 0, 255]);
    assert.deepEqual(first.covered, [0, 0, 255, 255]);
    assert.deepEqual(first.outside, first.covered);
    assert.ok(first.edge[1] > 160 && first.edge[0] < 40, '轮廓沿当帧外缘显示');
    assert.deepEqual(first.opening, [255, 255, 255, 255]);
    assert.deepEqual(moved.edge, first.covered);
    assert.deepEqual(hidden.edge, first.covered);
    console.log('前景保持实色，缝隙、动作变化和隐藏角色不残留轮廓');
  } finally {
    await page.close();
  }
}
