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
    await page.click('#lobby [data-action=help]');
    await page.click('#settingsPanel [data-action=modeHelp]');
    await page.locator('label[for=guide-city]').click();
    await picture('mode-help');
    const [manual] = await Promise.all([
      page.waitForEvent('popup'),
      page.locator('.modeBook').getByRole('link', { name: /详细规则/ }).click(),
    ]);
    await manual.locator('h1', { hasText: '迁城之战 · 详细规则' }).waitFor();
    await manual.close();
    assert.ok(await page.locator('#guide-city').isChecked());
    await page.keyboard.press('Escape');
    await page.locator('#settingsPanel').waitFor({state:'hidden'});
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
    const details = menu.getByRole('button', { name: '详细规则' });
    const rules = menu.frameLocator('iframe[title="迁城之战详细规则"]');
    const back = menu.getByRole('button', { name: '返回设置' });
    const read = async (screen: string) => {
      await details.tap();
      await rules.getByRole('heading', { name: '迁城之战 · 详细规则' }).waitFor();
      assert.equal(await menu.locator('iframe[src*="city.html"]').count(), 0);
      assert.equal(await menu.getByRole('link').getAttribute('href'), './city-rules.html');
      assert.ok(await rules.locator('html').evaluate(el => el.scrollWidth <= el.clientWidth));
      assert.ok(await menu.evaluate(el => el.scrollHeight <= el.clientHeight));
      await picture('guide-' + screen);
    };
    await read('desktop');
    await page.keyboard.press('Escape');
    await details.waitFor();
    assert.ok(await details.evaluate(el => el === document.activeElement));
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'detached'});
    await entry.click();
    await menu.getByText('5v5', { exact: true }).click();
    await menu.getByText('自由练习', { exact: true }).click();
    await page.setViewportSize({ width: 844, height: 390 });
    await picture('mobile-settings');
    await read('landscape');
    await rules.getByRole('link', { name: '战术' }).tap();
    await rules.locator('#team h2').waitFor();
    assert.ok(await rules.locator('#team h2').evaluate(el => el.getBoundingClientRect().top < innerHeight));
    await back.tap();
    assert.equal(await menu.getByText('5v5', { exact: true }).getAttribute('aria-pressed'), 'true');
    assert.equal(await menu.getByText('自由练习', { exact: true }).getAttribute('aria-pressed'), 'true');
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
    await read('portrait');
    await back.tap();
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
