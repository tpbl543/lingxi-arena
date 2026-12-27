import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { gameArt } from '../tools/assets';
import { clipNames } from '../runtime/clips';

async function check() {
  const files = gameArt();
  const browser = await chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH }
      : { channel: process.env.CHROME_CHANNEL || 'chrome' }),
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1050, height: 730 }, reducedMotion: 'reduce' });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (/^https?:/.test(request.url())) errors.push(request.url()); });
    await page.goto(new URL('dist/index.html', import.meta.url).href);
    // Hold only the second file so the loading state persists across paints.
    await page.locator('#files').evaluate((input: HTMLInputElement) => {
      input.addEventListener('change', () => {
        const file = input.files![1];
        const read = file.arrayBuffer.bind(file);
        file.arrayBuffer = async () => {
          await new Promise<void>(resolve => window.addEventListener('read-model', () => resolve(), { once: true }));
          return read();
        };
      }, { capture: true, once: true });
    });
    await page.setInputFiles('#files', ['/models/a5-4.glb', '/models/a0-0.glb', '/looks/a5-4.jpg', '/looks/a0-0.jpg']
      .map(key => files.get(key)!.source));
    const ready = page.locator('#status', { hasText: '7 段动作' });
    await ready.waitFor();
    assert.match(await page.innerText('#title'), /夏萝可/);
    assert.equal(await page.locator('#clips button:enabled').count(), clipNames.length);
    await page.click('#focus');
    const zoom = await page.innerText('#reset');
    assert.notEqual(zoom, '100%');
    await page.click('#skins button[aria-pressed=true]');
    assert.equal(await page.innerText('#reset'), zoom);
    await page.click('#reset');
    const frame = page.locator('canvas');
    const before = await frame.screenshot();
    await page.click('[data-angle="180"]');
    assert(!before.equals(await frame.screenshot()));
    await page.click('#compare');
    await page.waitForFunction(() => document.querySelector<HTMLImageElement>('#reference')!.naturalWidth > 0);
    const portrait = await page.getAttribute('#reference', 'src');
    await page.mouse.move(0, 0);
    const rear = await frame.screenshot();
    await page.click('#next');
    await page.locator('#notice', { hasText: '正在载入' }).waitFor();
    assert.match(await page.innerText('#title'), /夏萝可/);
    assert.equal(await page.getAttribute('#reference', 'src'), portrait);
    assert(rear.equals(await frame.screenshot({ style: '#notice { visibility: hidden }' })), '加载期间保留上一个画面');
    await page.evaluate(() => window.dispatchEvent(new Event('read-model')));
    await page.locator('#title', { hasText: '夏一跳' }).waitFor();
    await ready.waitFor();
    assert.match(await page.innerText('#title'), /夏一跳/);
    assert.notEqual(await page.getAttribute('#reference', 'src'), portrait);
    await page.click('#compare');
    const rest = await frame.screenshot();
    for (const name of clipNames) {
      await page.click(`[data-clip="${name}"]`);
      await page.locator('#progress').evaluate((element: HTMLInputElement) => {
        element.valueAsNumber = Number(element.max) * .5;
        element.dispatchEvent(new Event('input'));
      });
      assert.match(await page.innerText('#clock'), /^[^/]+ \/ [\d.]+ s$/);
      assert.equal(await page.getAttribute('#play', 'aria-label'), '播放');
    }
    assert(!rest.equals(await frame.screenshot()));
    await page.click('#play');
    await page.waitForFunction(() => document.getElementById('clock')!.textContent !== '0.25 / 0.50 s');
    await page.click('#play');
    await page.setInputFiles('#files', { name: 'a5-4.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('invalid') });
    await page.locator('#notice', { hasText: '未能载入' }).waitFor();
    assert.match(await page.innerText('#title'), /夏一跳/);
    assert.equal(await page.inputValue('#skin'), 'a0-0');
    assert.equal(await page.locator('#clips button:enabled').count(), clipNames.length);
    await page.setViewportSize({ width: 390, height: 844 });
    assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
    assert.deepEqual(errors, []);
    console.log('离线预览通过双角色切换、七动作与手机布局检查。');
  } finally {
    await browser.close();
  }
}
void check();
