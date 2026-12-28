import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 850 }, hasTouch: true });
  const issues: string[] = [];
  page.on('pageerror', (e) => {
    console.log(e.message);
    issues.push(e.message);
  });
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) issues.push('external request');
  });
  const picture = async (name: string) => {
    if (process.env.CITY_SCREENS) await page.screenshot({ path: join(tmpdir(), 'city-' + name + '.png') });
  };
  async function lineup(size: 3 | 5) {
    await page.waitForFunction((n) => {
      const imgs = [...document.querySelectorAll<HTMLImageElement>('#lineup img')];
      return imgs.length === 2 * n && imgs.every(img => img.naturalWidth > 0 && img.alt && img.src.startsWith('data:image/jpeg'));
    }, size);
    assert.deepEqual(await page.locator('.squad').evaluateAll(teams => teams.map(t => t.children.length)), [size, size]);
    assert.equal(await page.locator('#towers span').count(), 4);
    assert.equal(await page.locator('.self img').getAttribute('alt'), await page.innerText('#hero'));
    assert.equal(await page.locator('.self').count(), 1);
  }
  await page.goto(pathToFileURL('frontend/dist/city.html').href, { timeout: 60000 });
  await page.locator('canvas[data-models="6"]').waitFor({ timeout: 60000 });
  console.log('6 models rendered offline');
  await picture('view');
  await page.selectOption('#level', 'practice');
  await page.click('#start');
  await lineup(3);
  assert.equal(await page.locator('#order').isVisible(), false);
  const switchBox = await page.locator('#switch').boundingBox();
  assert.ok(switchBox && switchBox.y >= 166, '平板换桥按钮避开右上角地图');
  await page.keyboard.press('f');
  await page.locator('#hint').filter({ hasText: '部署圈' }).waitFor();
  assert.equal(await page.locator('.self.carry').count(), 1);
  assert.equal(await page.locator('#dash').isDisabled(), true);
  const old = await page.innerText('#status');
  await page.click('#switch');
  await page.waitForFunction(
    (old) => document.querySelector('#status')!.textContent!.slice(0, 3) !== old.slice(0, 3),
    old,
  );
  await page.keyboard.down('d');
  await page.waitForTimeout(3200);
  await page.keyboard.up('d');
  await picture('play');
  await page.click('#zoom');
  await picture('zoom');
  await page.keyboard.press('b');
  await page.locator('body.wire').waitFor({ state: 'attached' });
  await page.keyboard.down('v');
  await picture('lens');
  await page.keyboard.up('v');
  await page.keyboard.press('b');
  await page.keyboard.press('F8');
  assert.equal(await page.locator('canvas').isVisible(), false);
  await page.keyboard.press('F8');
  await page.locator('canvas').waitFor();
  await page.click('#rules');
  await page.click('#reset');
  await page.selectOption('#size', '5');
  await page.selectOption('#level', 'normal');
  await page.click('#start');
  await lineup(5);
  await page.click('#pause');
  await page.click('#zoom');
  await page.locator('canvas[data-models="10"]').waitFor({ timeout: 60000 });
  console.log('10 models rendered offline');
  await page.selectOption('#order', { label: '集中上路' });
  await page.setViewportSize({ width: 844, height: 390 });
  await page.tap('#pause');
  await page.tap('#use');
  await page.locator('#hint').filter({ hasText: '部署圈' }).waitFor();
  await page.tap('#zoom');
  await picture('touch');
  await page.tap('#pause');
  await page.locator('#status').filter({ hasText: '已暂停' }).waitFor();
  assert.deepEqual(issues, []);
  console.log('Practice, bridge switch, wireframe, recovery, 5v5 and touch controls passed');
} finally {
  await browser.close();
}
