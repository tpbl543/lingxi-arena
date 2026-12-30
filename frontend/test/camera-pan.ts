import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { WORLD } from '../../shared/maps';
import { closeBulletin } from './bulletin';

declare global {
  interface Window {
    fieldCenter?: number;
    groundAxes?: { horizontal: number; receding: number };
  }
}

// Check the actual map transform, including a map-edge spawn. The lower-left
// stick and fire button must stay untouched by a drag on the empty field.
export async function checkBattlePan(browser: Browser, url: string) {
  for (const touch of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 920, height: 480 }, hasTouch: touch, isMobile: touch });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    try {
      await page.goto(url);
      await closeBulletin(page);
      await page.click('[data-action=play]');
      await page.click('[data-action=single]');
      await page.click('[data-format=solo]');
      await page.click('[data-power="0"]');
      await page.click('[data-action=start]');
      await page.locator('#field').evaluate((field: HTMLCanvasElement, world) => {
        const ctx = field.getContext('2d')!;
        ctx.drawImage = new Proxy(ctx.drawImage, {
          apply(fn, target, args) {
            const image = args[0];
            if (image instanceof HTMLCanvasElement && image.width === image.height && image.width >= 1024) {
              const m = ctx.getTransform();
              window.groundAxes = {
                horizontal: Math.atan2(m.b, m.a),
                receding: Math.atan2(-m.c, m.d),
              };
              // The map centre has nonzero X and Y. Y also contributes to
              // screen X once the camera looks slightly across the map.
              window.fieldCenter = (m.e + (m.a + m.c) * world / 2 - field.width / 2) * field.clientWidth / field.width;
            }
            return Reflect.apply(fn, target, args);
          },
        });
      }, WORLD);
      await page.waitForFunction(() => window.fieldCenter !== undefined);
      const { before, axes } = await page.evaluate(() => ({
        before: window.fieldCenter!, axes: window.groundAxes!,
      }));
      assert.ok(Math.abs(axes.horizontal) < 1e-6, '战场横向与屏幕底边平行');
      assert.ok(Math.abs(axes.receding * 180 / Math.PI - 10) < .01, '战场纵深向右上方倾斜 10°');
      const dx = before > 0 ? 96 : -96;
      const cdp = await page.context().newCDPSession(page);
      if (touch) {
        const start = { x: 460, y: 238, id: 4 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: start.x + dx }] });
      } else {
        await page.mouse.move(460, 238);
        await page.mouse.down({ button: 'middle' });
        await page.mouse.move(460 + dx, 238, { steps: 3 });
      }
      await page.waitForFunction((target) => Math.abs(window.fieldCenter! - target) < 3, before - dx);
      if (touch) await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      else await page.mouse.up({ button: 'middle' });
      await page.waitForFunction((target) => Math.abs(window.fieldCenter! - target) < 3, before);
      assert.deepEqual(errors, []);
      console.log(touch ? '手机空白区域拖动和中断回中通过' : '鼠标中键拖动和松开回中通过');
    } finally {
      await page.close();
    }
  }
}
