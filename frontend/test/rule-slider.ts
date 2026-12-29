import assert from 'node:assert/strict';
import { closeBulletin } from './bulletin.ts';
import type { Browser } from 'playwright-core';

export async function checkRuleSlider(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const rail = page.getByRole('slider');
  const session = await page.context().newCDPSession(page);
  const value = () => rail.getAttribute('aria-valuetext');
  const choose = async (mode: string, via?: '#otherModes' | '#backFormats') => {
    await page.tap('[data-action=previous]');
    if (via) await page.tap(via);
    await page.tap('[data-format=' + mode + ']');
  };
  async function swipe(dx: number, dy = 0, cancel = false) {
    await rail.scrollIntoViewIfNeeded();
    const box = await rail.boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (const t of [0.5, 1]) {
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x + dx * t, y: y + dy * t }],
      });
    }
    await session.send('Input.dispatchTouchEvent', {
      type: cancel ? 'touchCancel' : 'touchEnd',
      touchPoints: [],
    });
  }
  try {
    await page.goto(url);
    await closeBulletin(page);
    await page.tap('[data-action=single]');
    await page.tap('#otherModes');
    await page.tap('[data-format=tower]');
    assert.equal(await value(), '3v3');
    await swipe(-55);
    assert.equal(await value(), '5v5');
    assert.match(await page.innerText('#modePeople'), /9 AI/);
    assert.ok(await page.getByRole('button', { name: '下一项，每队人数' }).isDisabled());
    await swipe(-55);
    assert.equal(await value(), '5v5');
    await swipe(55);
    assert.equal(await value(), '3v3');
    await page.tap('.ruleSlider button:last-child');
    assert.equal(await value(), '5v5');
    await choose('bomb');
    assert.equal(await value(), '5v5');
    await choose('city', '#backFormats');
    assert.equal(await value(), '5v5');
    await swipe(55);
    assert.equal(await value(), '3v3');
    assert.match(await page.innerText('#modePeople'), /5 AI/);
    await swipe(-55);
    assert.equal(await value(), '5v5');
    await choose('spy', '#otherModes');
    await swipe(-50, 0, true);
    await swipe(-9);
    await swipe(0, -48);
    assert.equal(await value(), '8 人');
    await swipe(-62);
    assert.equal(await value(), '9 人');
    await rail.press('End');
    assert.equal(await value(), '10 人');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await value(), '9 人');
    await page.setViewportSize({ width: 844, height: 390 });
    await choose('freight', '#backFormats');
    await swipe(-60);
    assert.equal(await value(), '盗贼');
    await swipe(-60);
    assert.equal(await value(), '灰色超市');
    await page.reload();
    await closeBulletin(page);
    await page.tap('[data-action=single]');
    await page.tap('[data-format=freight]');
    assert.equal(await value(), '灰色超市');
    await choose('duel');
    assert.equal(await rail.count(), 0);
    assert.match(await page.innerText('#modePeople'), /1 AI/);
    assert.match(await page.innerText('#soloSize'), /1v1/);
    assert.equal(await page.evaluate(() => localStorage.getItem('lx.size')), '5');
    await choose('solo');
    assert.equal(await rail.count(), 0);
    assert.equal(await page.innerText('#soloSize'), '8 人');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
