import { readFileSync } from 'node:fs';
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
      const diagnose = !touch && mode === 'solo';
      // Run the zero-traffic check offline even when the full suite serves a live directory.
      if (diagnose) await page.route('**/config.json', route => route.fulfill({ json: { backend: '' } }));
      await page.goto(url);
      await closeBulletin(page);
      if (diagnose) {
        await page.click('#lobby [data-action=settings]');
        await page.click('#settingsPanel [data-action=advanced]');
        assert.ok(await page.isDisabled('#exportDebug'));
        await page.check('#debugMode');
        await page.click('[data-action=closeSettings]');
      }
      await page.click('[data-action=play]');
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
      if (diagnose) {
        // Inject a real solid fill on just this visible canvas. A normal
        // frame afterwards must recover without a repeated event per sample.
        await page.locator('#field').evaluate(async el => {
          const field = el as HTMLCanvasElement;
          const ctx = field.getContext('2d')!;
          const animation = { white() {
            ctx.save();
            ctx.resetTransform();
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, field.width, field.height);
            ctx.restore();
            animation.pending = requestAnimationFrame(animation.white);
          }, pending: 0 };
          animation.white();
          await new Promise(resolve => setTimeout(resolve, 900));
          cancelAnimationFrame(animation.pending);
          await new Promise(resolve => setTimeout(resolve, 450));
        });
      }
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
      if (diagnose) {
        await page.click('#pauseMenu [data-action=settings]');
        await page.click('#settingsPanel [data-action=advanced]');
        await page.uncheck('#debugMode');
        const download = page.waitForEvent('download');
        await page.click('#exportDebug');
        const file = await download;
        assert.match(file.suggestedFilename(), /^lingxi-debug-.*\.json$/);
        const raw = readFileSync(await file.path(), 'utf8');
        const entries: {event:string;data?:{frames?:number};traffic?:object}[] = JSON.parse(raw).entries;
        assert.equal(entries.filter(e => e.event === 'blankWhite').length,1,JSON.stringify(entries.map(e=>[e.event,e.data?.frames])));
        for (const event of ['start','stop','recovered','contextLost','contextRestored','floorLost'])
          assert.ok(entries.some(e => e.event === event), event);
        assert.ok(entries.some(e => e.data?.frames));
        assert.ok(entries.every(e => !e.traffic || !Object.keys(e.traffic).length));
        assert.doesNotMatch(raw, /wss?:|https?:|ticket|password|token|data:image/i);
        await page.click('[data-action=closeSettings]');
      }
      await page.click('#pauseMenu [data-action=home]');
      assert.equal(await page.locator('#field').evaluate(el => (el as HTMLCanvasElement).width), 0);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
}
