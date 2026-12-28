import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';

export async function checkCityLobby(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } });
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
    await page.click('[data-action=single]');
    await page.click('[data-format=city]');
    assert.match(await page.innerText('#mapPick'),/潮汐双港/);
    assert.equal(await page.getAttribute('#cityRules','href'),'./city-rules.html');
    await page.locator('#pickSkin .pickLabel').waitFor();
    await page.locator('.ruleSlider button:last-child').click();
    assert.match(await page.innerText('#modePeople'),/9 AI/);
    await picture('selection');
    await page.click('[data-action=start]');
    await page.locator('#cityHud').waitFor();
    await page.locator('#cityHud button:enabled').waitFor();
    await page.keyboard.press('f');
    await page.locator('#cityHud span',{hasText:'放下'}).waitFor();
    await picture('carrying');
    await page.keyboard.press('f');
    await page.locator('#cityHud span',{hasText:'搬塔'}).waitFor();
    await page.keyboard.press('Escape');
    await page.click('#pauseMenu [data-action=settings]');
    await page.click('#themeToggle');
    await page.click('[data-action=closeSettings]');
    await page.click('#pauseMenu [data-action=resume]');
    await page.keyboard.press('F8');
    assert.ok(await page.locator('html[data-black]').count());
    await page.keyboard.press('F8');
    assert.equal(await page.locator('html[data-black]').count(),0);
    assert.deepEqual([...errors], []);
  } finally { await page.close(); }
  const mobile=await browser.newPage({viewport:{width:844,height:390},hasTouch:true});
  try {
    mobile.on('pageerror',e=>errors.push(e.message));
    mobile.setDefaultTimeout(12000);
    await mobile.goto(url);
    await closeBulletin(mobile);
    await mobile.tap('[data-action=single]');
    await mobile.tap('[data-format=city]');
    await mobile.tap('[data-action=start]');
    await mobile.locator('#interact').waitFor();
    await mobile.tap('#interact');
    await mobile.locator('#interact',{hasText:'放下'}).waitFor();
    for(const key of ['q','e','r','t'])assert.ok(await mobile.isVisible('#pad [data-input='+key+']'));
    if(process.env.CITY_SHOTS)await mobile.screenshot({path:process.env.CITY_SHOTS+'/touch.png'});
    await mobile.tap('#interact');
    await mobile.locator('#interact',{hasText:'搬塔'}).waitFor();
    assert.deepEqual([...errors], []);
  } finally {await mobile.close()}

}
