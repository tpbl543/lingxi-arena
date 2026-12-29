import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin.ts';
import assert from 'node:assert/strict';

export async function checkTouch(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(7000);
  try {
    await page.goto(url);
    await closeBulletin(page);
    await page.tap('.entryTools [data-action=full]');
    await page.waitForFunction(
      () => document.fullscreenElement || !document.getElementById('screenNotice')!.hidden,
    );
    if (await page.evaluate(() => !!document.fullscreenElement)) {
      await page.tap('.entryTools [data-action=full]');
      await page.waitForFunction(() => !document.fullscreenElement);
    }
    await page.tap('[data-action=tutorialPracticeStart]');
    await page.tap('[data-chapter=basics]');
    assert.equal(await page.isVisible('#stick'), false);
    for (let i = 0; i < 3; i++) await page.tap('[data-action=tutorialPracticeNext]');
    await page.waitForSelector('#stick');
    assert.equal(await page.isVisible('#pad [data-input=attack]'), false);
    await page.tap('[data-action=tutorialPracticeExit]');
    await page.tap('#modal .close');
    assert.equal(await page.locator('#trainingHalo, .trainingHidden').count(), 0);
    await page.tap('[data-action=single]');
    await page.tap('[data-format=solo]');
    const cdp = await page.context().newCDPSession(page);
    const card = page.locator('[data-power="1"]');
    await card.scrollIntoViewIfNeeded();
    const rect = await card.boundingBox();
    assert.ok(rect);
    const hold = {x: rect.x + rect.width / 2, y: rect.y + rect.height / 2, id: 7};
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[hold]});
    await page.locator('#heroInspect[open] .heroSheet').waitFor();
    await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
    await page.tap('#heroInspect .galleryBack');
    assert.equal(await card.getAttribute('aria-pressed'), 'false');
    await cdp.send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[hold]});
    await cdp.send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{...hold,x:hold.x+35}]});
    await page.waitForTimeout(550);
    await cdp.send('Input.dispatchTouchEvent', {type:'touchCancel',touchPoints:[]});
    assert.equal(await page.isVisible('#heroInspect'),false);
    await page.tap('[data-power="0"]');
    await page.tap('[data-action=start]');
    await page.waitForSelector('#stick');
    await page.evaluate(() =>
      Object.defineProperty(document.documentElement, 'requestFullscreen', { value: undefined }),
    );
    await page.evaluate(() => (document.getElementById('screenNotice')!.hidden = true));
    await page.tap('#gameFull');
    await page.waitForSelector('#screenNotice');
    assert.equal(await page.isVisible('#modal'), false);
    async function center(selector: string, id: number) {
      const box = await page.locator(selector).boundingBox();
      assert.ok(box, selector);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
    }
    const move = await center('#stick', 1);
    const fire = await center('[data-input=attack]', 2);
    const skill = await center('[data-input=q]', 3);
    const dispatch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel',
      ...touchPoints: (typeof move)[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
    await dispatch('touchStart',await center('#fastHold',4));
    await page.waitForSelector('#timeMist');
    await dispatch('touchEnd');
    await page.waitForSelector('#timeMist',{state:'hidden'});
    await dispatch('touchStart', move);
    await dispatch('touchStart', move, fire);
    await dispatch('touchMove', { ...move, x: move.x + 80 }, { ...fire, y: fire.y - 48 });
    await page.waitForSelector('#stick.sprinting');
    await page.waitForSelector('[data-input=attack].aiming');
    await dispatch('touchCancel');
    await page.waitForSelector('#stick.sprinting,.aiming', { state: 'detached' });
    // Wait for the real battle countdown. The clock advances by simulation time.
    await page.waitForFunction(({ x, y }) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#field')!;
      return canvas.width > 0 && document.elementFromPoint(x, y)?.getAttribute('data-input') === 'q';
    }, skill);
    for (let n = 0; n < 60; n++) {
      await dispatch('touchStart', skill);
      if (await page.isVisible('#cancelCast')) break;
      await dispatch('touchEnd');
      await page.waitForTimeout(100);
    }
    const cancel = await center('#cancelCast', 3);
    await dispatch('touchMove', cancel);
    await page.waitForSelector('#cancelCast.armed');
    await dispatch('touchEnd');
    assert.equal(await page.isVisible('#cancelCast'), false);
    assert.equal(await page.locator('[data-input=q].cooling').count(), 0);
    await dispatch('touchStart', skill);
    await dispatch('touchMove', { ...skill, y: skill.y - 50 });
    await dispatch('touchEnd');
    await page.waitForSelector('[data-input=q].cooling');
    await page.reload();
    await closeBulletin(page);
    await page.tap('[data-action=single]');
    await page.tap('#otherModes');
    await page.tap('[data-format=bomb]');
    await page.tap('[data-action=start]');
    await page.locator('#matchIntro h2').waitFor({state:'attached'});
    await page.tap('[data-buy="1"]');
    assert.match(await page.innerText('#itemPreview'), /受到伤害/);
    assert.equal(await page.innerText('#balance'),'850');
    await page.tap('#confirmBuy');
    await page.locator('#balance',{hasText:'300'}).waitFor();
    await page.tap('#refundBuy');
    await page.locator('#balance',{hasText:'850'}).waitFor();
    assert.ok(await page.isDisabled('#refundBuy'));
    await page.tap('#readyButton');
    await page.waitForSelector('#store[hidden]', {state:'attached'});
    await page.tap('#shopToggle');
    await page.tap('[data-buy="1"]');
    await page.tap('#confirmBuy');
    await page.locator('#balance',{hasText:'300'}).waitFor();
    await page.tap('#refundBuy');
    await page.locator('#balance',{hasText:'850'}).waitFor();
    await page.tap('[data-buy="1"]');
    await page.tap('#confirmBuy');
    await page.locator('#refundBuy:enabled').waitFor();
    await page.tap('#store [data-action=shop]');
    await page.evaluate(() => document.querySelector<HTMLButtonElement>('#refundBuy')!.click());
    await page.tap('#shopToggle');
    await page.locator('#refundBuy:disabled').waitFor();
    assert.equal(await page.innerText('#balance'),'300');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
