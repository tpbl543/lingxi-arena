import assert from 'node:assert/strict';
import type { Browser, Page } from 'playwright-core';
import { closeBulletin } from './bulletin';

// Hold inputs across game frames even on slow software-rendered browsers.
const frames = (page: Page) => page.evaluate(async () => {
  for (let i = 0; i < 4; i++) await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
});

export async function checkPointMovement(browser: Browser, url: string) {
  for (const touch of [false, true]) {
    const viewport = touch ? { width: 844, height: 390 } : { width: 1280, height: 720 };
    const page = await browser.newPage({ viewport, hasTouch: touch, isMobile: touch });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    page.setDefaultTimeout(7000);
    try {
      await page.goto(url);
      await closeBulletin(page);
      await page.click('[data-action=tutorialPracticeStart]');
      await page.click('[data-chapter=basics]');
      const next = page.locator('#tutorialCoach [data-action=tutorialPracticeNext]');
      for (let i = 0; i < 3; i++) await next.click();
      await page.locator('#game[data-lesson=Move]').waitFor();

      // The coach only credits actual displacement in the requested direction.
      const moved = page.locator('#tutorialCoach footer span.done');
      const field = page.locator('#field');
      if (touch) {
        const cdp = await page.context().newCDPSession(page);
        const start = { x: 380, y: 195 };
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [start] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...start, x: 490 }] });
        await frames(page);
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await frames(page);
        assert.equal(await moved.count(), 0, '空白处拖动及松手不能下达移动指令');
        await field.tap({ position: start });
        await moved.first().waitFor();
      } else {
        for (const key of 'wasd') {
          await page.keyboard.down(key);
          await frames(page);
          await page.keyboard.up(key);
        }
        assert.equal(await moved.count(), 0, '默认空置 WASD');
        // The training spawn is near the left edge, with the camera clamped.
        const targets = [[390, 360], [90, 360], [210, 260], [210, 460]];
        for (const [i, [x, y]] of targets.entries()) {
          await field.click({ button: 'right', position: { x, y } });
          await moved.nth(i).waitFor();
        }
        await next.click();
        await page.locator('#game[data-lesson=Attack]').waitFor();
        await page.mouse.move(600, 360);
        await page.keyboard.down('j');
        await frames(page);
        await page.keyboard.up('j');
        await frames(page);
        assert.ok(await next.isDisabled(), '默认 J 不开火');
        // A second mouse button must fire even while the first stays down.
        // Only a real attack cooldown completes this lesson.
        await page.mouse.down({ button: 'right' });
        await frames(page);
        assert.ok(await next.isDisabled(), '右键移动不能开火');
        await page.mouse.move(470, 360);
        await page.mouse.down({ button: 'left' });
        await frames(page);
        await page.mouse.up({ button: 'left' });
        await page.mouse.up({ button: 'right' });
        await next.click();
        await page.locator('#game[data-lesson=Aim]').waitFor();
      }
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
}

// Exercise true simultaneous bindings, including releasing the original key
// first. A real speed effect is observable without inspecting input internals.
export async function checkSharedBindings(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(7000);
  try {
    const settings = async () => {
      await page.click('.frontDock [data-action=settings]');
      await page.click('#settingsPanel [data-action=bindings]');
    };
    const save = async () => {
      await page.click('#saveKeys');
      await page.locator('#saveKeys').waitFor({ state: 'detached' });
      await page.click('#modal [data-action=closeSettings]');
    };
    await page.goto(url);
    await closeBulletin(page);
    await settings();
    if (process.env.WIRE_PREVIEW) await page.screenshot({path: process.env.WIRE_PREVIEW + '/bindings.png'});
    await page.click('[data-add="arrowright"]');
    await page.keyboard.press('k');
    await page.click('[data-unbind="move"]');
    await page.click('[data-add="move"]');
    await page.click('[data-action-key="move"] b', {button: 'right'});
    assert.equal(await page.innerText('[data-bind="move"] kbd'), '鼠标右键');
    await save();
    await page.click('[data-action=play]');
    await page.click('[data-action=single]');
    await page.click('[data-format=solo]');
    await page.click('[data-action=start]');
    await page.locator('#field').waitFor();
    await page.keyboard.down('Period');
    await page.locator('#timeMist').waitFor();
    await page.keyboard.down('k');
    await page.keyboard.up('Period');
    await frames(page);
    assert.ok(await page.locator('#timeMist').isVisible());
    await page.keyboard.up('k');
    await page.locator('#timeMist').waitFor({state:'hidden'});
    await page.reload();
    await closeBulletin(page);
    await settings();
    const keys = page.locator('[data-bind="arrowright"] kbd');
    assert.deepEqual(await keys.allTextContents(), ['>', 'K']);
    await page.click('#resetKeys');
    await save();
    await page.reload();
    await closeBulletin(page);
    await settings();
    assert.deepEqual(await keys.allTextContents(), ['>']);
    for (const action of 'wasd') assert.equal(await page.locator('[data-bind="' + action + '"]').count(), 0);
  } finally {
    await page.close();
  }
}
