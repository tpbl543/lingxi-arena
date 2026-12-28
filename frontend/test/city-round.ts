import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser } from 'playwright-core';
import { hz, maxTicks } from '../../shared/city/match';

// Play a whole timed round with real input. Advance one render at a time so
// the page still runs its fixed simulation steps and its normal end handler.
export async function offlineRound(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: 1080, height: 640 } });
  const issues: string[] = [];
  page.on('pageerror', e => issues.push(e.message));
  page.on('request', r => { if (/^https?:/.test(r.url())) issues.push('external request'); });
  await page.addInitScript(() => Object.defineProperty(window, 'Worker', { value: undefined, configurable: true }));
  const time = Date.UTC(2026, 0, 1);
  await page.clock.install({ time });
  await page.clock.pauseAt(time + 20000);
  await page.goto(pathToFileURL('frontend/dist/city.html').href, { timeout: 60000 });
  const duration = 200;
  async function advance(frames: number) {
    for (let i = 0; i < frames; i++) await page.clock.fastForward(duration);
    assert.deepEqual(issues, []);
  }
  async function picture(name: string) {
    if (process.env.CITY_SCREENS) await page.screenshot({ path: join(tmpdir(), 'city-' + name + '.png') });
  }
  await advance(1);
  await page.selectOption('#level', 'practice');
  await page.locator('#start').dispatchEvent('click');
  await advance(2);
  await page.keyboard.press('f');
  await advance(1);
  assert.equal(await page.innerText('#role'), '牵引中');
  assert.equal(await page.locator('canvas').getAttribute('data-models'), '0');
  await page.keyboard.down('d');
  await page.keyboard.down('Space');
  await advance(10);
  await picture('fallback');
  await page.keyboard.press('b');
  // Towers slow each other down in passing. Stop on the actual deployment
  // indication instead of guessing the distance from elapsed wall time.
  for (let i = 0; i < 110 && !(await page.innerText('#charge')).startsWith('部署'); i++) await advance(1);
  assert.match(await page.innerText('#charge'), /部署/);
  await advance(2);
  await page.keyboard.up('d');
  await advance(45);
  await page.keyboard.up('Space');
  assert.equal(await page.innerText('#blue'), '2');
  await page.keyboard.press('F8');
  const frozen = await page.innerText('#time');
  await advance(6);
  assert.equal(await page.innerText('#time'), frozen);
  await page.keyboard.press('F8');
  const budget = Math.ceil(1000 * maxTicks / hz / duration);
  for (let i = 0; i < budget && await page.innerText('#time') !== '00:02'; i++) await advance(1);
  assert.equal(await page.innerText('#time'), '00:02');
  await page.keyboard.press('b');
  await advance(13);
  assert.equal(await page.innerText('#verdict'), '蓝方胜利');
  assert.equal(await page.innerText('#deploy0'), '1 次');
  assert.equal(await page.innerText('#capture0'), '0 次');
  assert.equal(await page.innerText('#red'), '0');
  assert.equal(await page.innerText('#time'), '00:00');
  await page.clock.resume();
  await page.evaluate(() => Promise.all(document.getAnimations().map(a => a.finished)));
  await picture('round');
  await page.click('#again');
  assert.equal(await page.innerText('#blue'), '0');
  await page.click('#rules');
  await page.click('#reset');
  assert.equal(await page.locator('#start').isVisible(), true);
  assert.deepEqual(issues, []);
  await page.close();
  console.log('Offline directional fallback, tower delivery, blackout freeze, timed finish and replay passed');
}
