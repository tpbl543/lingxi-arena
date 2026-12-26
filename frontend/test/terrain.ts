import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';
import { WORLD } from '../../shared/maps';

export async function checkTerrain(browser: Browser, url: string) {
  for (const mode of ['solo', 'gift']) for (const touch of [false, true]) {
    const page = await browser.newPage({
      viewport: touch ? { width: 844, height: 390 } : { width: 1280, height: 720 },
      hasTouch: touch, deviceScaleFactor: 2,
    });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.goto(url);
      await closeBulletin(page);
      await page.click('[data-action=single]');
      await page.click('[data-format=' + mode + ']');
      await page.click('[data-power="0"]');
      await page.click('[data-action=start]');
      await page.waitForSelector('#field');
      const sizes = await page.locator('#field').evaluate(async (element, { mode, world }) => {
        const field = element as HTMLCanvasElement;
        const ctx = field.getContext('2d')!;
        // Observe this field only. Reset the detached surface without changing the map or its dimensions.
        const original = ctx.drawImage;
        let floor: HTMLCanvasElement | undefined;
        ctx.drawImage = new Proxy(original, {
          apply(fn, target, args) {
            const image = args[0];
            if (image instanceof HTMLCanvasElement && image.width === image.height && image.width >= 1024)
              floor = image;
            return Reflect.apply(fn, target, args);
          },
        });
        const sample = document.createElement('canvas');
        sample.width = sample.height = 16;
        const pixels = sample.getContext('2d')!;
        const probe = {
          textured(canvas: HTMLCanvasElement) {
            if (!canvas.width) return false;
            pixels.clearRect(0, 0, 16, 16);
            pixels.drawImage(canvas, 0, 0, 16, 16);
            return new Set(new Uint32Array(pixels.getImageData(0, 0, 16, 16).data.buffer)).size > 1;
          },
        };
        try {
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          if (!floor || !probe.textured(floor)) throw Error('未捕获地图纹理');
          const before = floor.width;
          floor.dispatchEvent(new Event('contextlost'));
          floor.width = floor.width;
          floor.dispatchEvent(new Event('contextrestored'));
          await new Promise(requestAnimationFrame);
          await new Promise(requestAnimationFrame);
          if (!probe.textured(floor)) throw Error('恢复后地面仍然空白');
          const after = floor.width;
          if (mode === 'gift') {
            // If the replacement fails too, the cooldown must still show the ice crossing.
            const fill = ctx.fillRect;
            let river = false;
            ctx.fillRect = function (x, y, w, h) {
              if (x === 0 && w === world && h < world && y < world/2 && y+h > world/2) river = true;
              fill.call(ctx, x, y, w, h);
            };
            try {
              floor.dispatchEvent(new Event('contextlost'));
              floor.width = floor.width;
              await new Promise(requestAnimationFrame);
              await new Promise(requestAnimationFrame);
              if (!river) throw Error('底图连续丢失后冰面不可见');
            } finally {
              ctx.fillRect = fill;
            }
          }
          return { before, after };
        } finally {
          ctx.drawImage = original;
        }
      }, { mode, world: WORLD });
      console.log(mode, touch ? 'touch' : 'desktop', sizes);
      await page.keyboard.press('Escape');
      await page.waitForSelector('#pauseMenu');
      const recovery = await page.locator('#field').evaluate(async (element) => {
        const field = element as HTMLCanvasElement;
        field.dispatchEvent(new Event('contextlost'));
        field.width = field.width;
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        const spare = document.querySelector<HTMLCanvasElement>('#recoveryField');
        const sample = document.createElement('canvas').getContext('2d')!;
        if (!spare || spare.width * spare.height > 925000) throw Error('备用画布缺失或过大');
        sample.drawImage(spare, 0, 0, 16, 16);
        const visible = new Set(new Uint32Array(sample.getImageData(0, 0, 16, 16).data.buffer)).size > 1;
        field.dispatchEvent(new Event('contextrestored'));
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        sample.clearRect(0, 0, 16, 16);
        sample.drawImage(field, 0, 0, 16, 16);
        const redrawn = new Set(new Uint32Array(sample.getImageData(0, 0, 16, 16).data.buffer)).size > 1;
        return { visible, redrawn, removed: !spare.isConnected };
      });
      assert.deepEqual(recovery, { visible: true, redrawn: true, removed: true });
      assert(sizes.after < sizes.before);
      await page.click('#pauseMenu [data-action=home]');
      assert.equal(await page.locator('#field').evaluate(el => (el as HTMLCanvasElement).width), 0);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
}
