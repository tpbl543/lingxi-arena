import assert from 'node:assert/strict';
import { CHARLOTTE } from '../../shared/powers';
import { startSite } from './site';
import { closeBulletin } from './bulletin';
import { checkOcclusion } from './occlusion';
import { checkBattlePan } from './camera-pan';

declare global {
  interface Window {
    renderedActors: number;
    drawnActors: number;
    drawnSheets: number;
    avatarHeading?: number;
    groundRatio: number;
    interruptModels: boolean;
    dropOneModelFrame: boolean;
    droppedModelFrame: number;
    displayedModels: ImageBitmap[];
  }
}

const site = await startSite(undefined, true);
try {
  for (const enabled of [true, false]) {
    const page = await site.browser.newPage({ viewport: { width: 1280, height: 790 } });
    const failures: string[] = [];
    const models: string[] = [];
    const sheets: string[] = [];
    page.on('request', (req) => {
      if (/^\/looks\/\d+\.webp$/.test(new URL(req.url()).pathname)) sheets.push(req.url());
    });
    page.on('pageerror', (error) => failures.push(error.message));
    page.on('response', (res) => {
      if (!res.url().includes('.glb')) return;
      if (!res.ok() || res.headers()['content-type'] !== 'model/gltf-binary') failures.push(res.url());
      models.push(res.url());
    });
    await page.addInitScript((active) => {
      localStorage.setItem('lx.originalSkin3D', active ? '1' : '0');
      window.renderedActors = 0;
      window.displayedModels = [];
      window.interruptModels = false;
      window.dropOneModelFrame = false;
      window.droppedModelFrame = 0;
      window.Worker = class extends Worker {
        constructor(url: string | URL, opts?: WorkerOptions) {
          super(url, opts);
          this.addEventListener('message', ({ data }) => {
            if (!(data?.bitmap instanceof ImageBitmap) || !data.bitmap.width) return;
            if (window.interruptModels || window.dropOneModelFrame) {
              // Simulate a lost context after a successful frame.
              if (window.dropOneModelFrame) {
                window.dropOneModelFrame = false;
                window.droppedModelFrame = window.drawnActors;
              }
              data.bitmap.close();
              data.bitmap = undefined;
              return;
            }
            window.displayedModels = window.displayedModels.filter((bitmap) => bitmap.width);
            window.displayedModels.push(data.bitmap);
            window.renderedActors++;
          });
        }
      };
    }, enabled);
    await page.goto(site.url);
    await closeBulletin(page);
    await page.click('[data-action=play]');
    await page.click('[data-action=single]');
    await page.click('[data-format=solo]');
    await page.click('[data-power="' + CHARLOTTE + '"]');
    assert.equal(models.length, 0, '选人时不应请求战斗模型');
    await page.click('[data-action=start]');
    await page.locator('#game').waitFor();
    // Observe the battlefield instance only. Ground and actors are composited there.
    await page.locator('#field').evaluate((field: HTMLCanvasElement) => {
      const ctx = field.getContext('2d')!;
      window.drawnActors = 0;
      window.drawnSheets = 0;
      window.avatarHeading = undefined;
      window.groundRatio = 0;
      // Follow the selected fighter on the field, excluding the lineup and HUD.
      // The portrait stays upright inside a round clip. Only its arrow turns.
      let ring = false, disc = false, clipped = false, arrow = false;
      const arc = ctx.arc.bind(ctx);
      ctx.arc = (x, y, radius, start, end, reverse) => {
        const centered = x === 0 && y === 0 && end - start === 2 * Math.PI;
        disc = ring && centered && radius === 21;
        ring = centered && radius === 24;
        arc(x, y, radius, start, end, reverse);
      };
      ctx.clip = new Proxy(ctx.clip, {
        apply(fn, target, args) {
          clipped = disc && !args.length;
          return Reflect.apply(fn, target, args);
        },
      });
      ctx.fill = new Proxy(ctx.fill, {
        apply(fn, target, args) {
          if (arrow) {
            const m = ctx.getTransform();
            if (ctx.isPointInPath(m.e + 30 * m.a, m.f + 30 * m.b) && !ctx.isPointInPath(m.e, m.f))
              window.avatarHeading = Math.atan2(m.b, m.a);
            arrow = false;
          }
          return Reflect.apply(fn, target, args);
        },
      });
      ctx.drawImage = new Proxy(ctx.drawImage, {
        apply(fn, target, args) {
          const image = args[0];
          if (image instanceof HTMLImageElement) {
            if (image.src.endsWith('.webp')) window.drawnSheets++;
            if (clipped && image.src.endsWith('/looks/a5-0.jpg') && args.slice(5).join() === '-21,-21,42,42') {
              const m = ctx.getTransform();
              arrow = m.a > 0 && m.a === m.d && !m.b && !m.c;
            }
          }
          clipped = false;
          if (image instanceof HTMLCanvasElement && image.width === image.height && image.width >= 1024) {
            const matrix = ctx.getTransform();
            window.groundRatio = matrix.d / matrix.a;
          }
          if (image instanceof ImageBitmap && window.displayedModels.includes(image)) window.drawnActors++;
          return Reflect.apply(fn, target, args);
        },
      });
    });
    if (enabled) {
      await page.waitForFunction(() => window.renderedActors >= 3 && window.drawnActors > 0);
      assert.ok(await page.evaluate(() => window.groundRatio > 0 && window.groundRatio < 1));
      assert.ok(models.some((url) => /\/models\/a5-0\.glb\?v=[0-9a-f]{16}$/.test(url)));
      const frames = await page.evaluate(() => window.renderedActors);
      await page.keyboard.down('d');
      await page.waitForFunction((n) => window.renderedActors >= n + 2, frames);
      await page.keyboard.up('d');
      console.log('对局已收到立体角色画面，加载模型数', models.length);
      const first = await page.evaluate(() => {
        window.dropOneModelFrame = true;
        return window.renderedActors;
      });
      for (const key of ['q', 'e', 'r']) {
        await page.keyboard.down(key);
        await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
        await page.keyboard.up(key);
      }
      await page.waitForFunction(n => window.droppedModelFrame > 0 && window.drawnActors > window.droppedModelFrame &&
        window.renderedActors > n, first);
      assert.ok(await page.locator('#field').isVisible());
      console.log('切换三个技能并丢弃单帧后，战场和角色仍在绘制');
      const before = await page.evaluate(() => {
        window.interruptModels = true;
        window.displayedModels = window.displayedModels.filter((bitmap) => bitmap.width);
        return window.renderedActors;
      });
      await page.waitForFunction(() => window.displayedModels.some((bitmap) => !bitmap.width));
      await page.evaluate(() => { window.interruptModels = false; });
      await page.waitForFunction((n) => window.renderedActors > n, before);
      console.log('渲染中断时释放上一帧，恢复后继续播放');

      await page.keyboard.press('Escape');
      await page.click('#pauseMenu [data-action=settings]');
      await page.click('#themeToggle');
      assert.equal(await page.locator('html[data-wire]').count(), 1);
      assert.equal(await page.evaluate(() => window.groundRatio), 1);
      assert.ok(await page.evaluate(() => window.displayedModels.every((bitmap) => !bitmap.width)));
      const [paused, drawnSheets] = await page.evaluate(() => [window.drawnActors, window.drawnSheets]);
      const requests = sheets.length;
      assert.equal(await page.evaluate(() => window.avatarHeading), undefined);
      await page.click('#theme2D');
      assert.equal(await page.locator('html[data-wire]').count(), 0);
      assert.equal(await page.evaluate(() => window.groundRatio), 1);
      assert.equal(await page.evaluate(() => window.drawnActors), paused);
      assert.ok(await page.evaluate(() => Number.isFinite(window.avatarHeading)), '切回 2D 时立即重绘圆形头像和朝向');
      assert.equal(await page.evaluate(() => window.drawnSheets), drawnSheets);
      assert.equal(sheets.length, requests);
      await page.click('#theme3D');
      assert.ok(await page.evaluate(() => window.groundRatio > 0 && window.groundRatio < 1));
      await page.keyboard.press('Escape');
      await page.click('#pauseMenu [data-action=resume]');
      await page.waitForFunction((n) => window.drawnActors > n, paused);
      console.log('局内三种画面切换、投影重绘和模型释放恢复通过');
    } else {
      await page.mouse.move(340, 390);
      await page.waitForFunction(() => Math.cos(window.avatarHeading!) < -.8);
      await page.mouse.move(940, 390);
      await page.waitForFunction(() => Math.cos(window.avatarHeading!) > .8);
      await page.waitForTimeout(1200);
      assert.equal(models.length, 0, '未启用 3D 时不请求模型');
      assert.deepEqual(sheets, [], '直接进入 2D 不应请求全身动作图集');
      assert.equal(await page.evaluate(() => window.drawnSheets), 0);
      assert.equal(await page.evaluate(() => window.renderedActors), 0);
      assert.equal(await page.evaluate(() => window.groundRatio), 1);
      console.log('2D 直接开局显示固定圆形头像，朝向随瞄准变化');
    }
    assert.deepEqual(failures, []);
    await page.close();
  }
  await checkOcclusion(site.browser);
  await checkBattlePan(site.browser, site.url);
} finally {
  await site.stop();
}
