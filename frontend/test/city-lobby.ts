import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';

export async function checkCityLobby(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 }, hasTouch: true });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  const picture = async (name: string) => {
    if (process.env.CITY_SHOTS) await page.screenshot({ path: process.env.CITY_SHOTS + '/' + name + '.png' });
  };
  try {
    await page.goto(url);
    await closeBulletin(page);
    const entry = page.locator('[data-format=city]');
    assert.equal(await entry.count(), 0);
    await page.click('#casual');
    assert.equal(await entry.count(), 0);
    await page.click('[data-action=single]');
    assert.equal(await page.locator('#formats button').first().getAttribute('data-format'), 'city');
    await picture('practice');
    await entry.click();
    const menu = page.locator('#cityMenu');
    await picture('submenu');
    assert.equal(await menu.locator('iframe').count(), 0);
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'detached'});
    await entry.click();
    await menu.getByText('5v5', { exact: true }).click();
    await menu.getByText('自由练习', { exact: true }).click();
    await page.setViewportSize({ width: 844, height: 390 });
    await picture('mobile-settings');
    await menu.getByText('开始对战').tap();
    const battle = page.frameLocator('#cityMenu iframe');
    await battle.locator('#switch').waitFor();
    assert.equal(await battle.locator('#lineup img').count(), 10);
    await battle.locator('#use').tap();
    await battle.locator('.self.carry').waitFor();
    await picture('mobile-battle');
    await battle.locator('#rules').click();
    await battle.locator('#reset').click();
    await menu.locator('iframe').waitFor({state:'detached'});
    await page.setViewportSize({ width: 390, height: 844 });
    await picture('portrait-settings');
    await menu.getByText('3v3', {exact:true}).tap();
    await menu.getByText('标准对战', {exact:true}).tap();
    await menu.getByText('开始对战').tap();
    await battle.locator('#order').waitFor();
    assert.equal(await battle.locator('#lineup img').count(), 6);
    await battle.locator('#rules').tap();
    await battle.locator('#leave').tap();
    await menu.waitFor({state:'detached'});
    assert.equal(await page.getAttribute('[data-action=single]', 'aria-pressed'), 'true');
    await page.click('[data-format=tower]');
    await page.locator('#modePeople').waitFor();
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
