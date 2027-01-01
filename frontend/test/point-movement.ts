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
      if (!touch) {
        await page.click('#lobby [data-action=settings]:visible');
        await page.click('#settingsPanel [data-action=bindings]');
        assert.ok(await page.isChecked('[name=movement][value=wasd]'));
        assert.ok(await page.isChecked('[name=castMode][value=release]'));
        await page.check('[name=castMode][value=click]');
        await page.check('[name=movement][value=pointer]');
        assert.ok(await page.isChecked('[name=castMode][value=click]'));
        await page.click('[data-bind=cancelCast]');
        await page.keyboard.press('l');
        await page.click('[data-add=j]');
        await page.keyboard.press('k');
        await page.click('#saveKeys');
        await page.locator('#saveKeys').waitFor({ state: 'detached' });
        await page.reload();
        await closeBulletin(page);
      }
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
        await page.keyboard.down('d');
        await frames(page);
        await page.keyboard.up('d');
        assert.equal(await moved.count(), 0, '指针移动不能由 WASD 接管');
        // A single right-button press must steer through all four actual displacements.
        await page.mouse.move(390, 360);
        await page.mouse.down({ button: 'right' });
        await moved.first().waitFor();
        for (const [i, [x, y]] of [[50, 360], [210, 190], [210, 560]].entries()) {
          await page.mouse.move(x, y);
          await moved.nth(i + 1).waitFor();
        }
        await page.mouse.up({ button: 'right' });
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
        assert.match(await page.innerText('#tutorialCoach'), /鼠标左键确认/);
        await page.keyboard.press('q');
        await frames(page);
        assert.ok(await next.isDisabled(), '松开技能键后保留预览');
        await page.keyboard.press('l');
        await page.mouse.click(470, 360);
        await frames(page);
        assert.ok(await next.isDisabled(), '自定义打断键应清除预览');
        await page.keyboard.press('q');
        await page.keyboard.press('q');
        await page.keyboard.press('k');
        await frames(page);
        assert.ok(await next.isDisabled(), '再按同一技能取消');
        await page.keyboard.press('q');
        await page.keyboard.press('k');
        await next.click();
        await page.locator('#game[data-lesson=Skills]').waitFor();
        await page.keyboard.press('r');
        await page.keyboard.press('e');
        await page.mouse.click(470, 360);
        await moved.first().waitFor();
        assert.equal(await moved.first().innerText(), 'E');
        await page.keyboard.press('r');
        await page.keyboard.press('Escape');
        await page.mouse.click(470, 360);
        await frames(page);
        assert.ok(await next.isDisabled(), 'Esc 只取消当前预览');
        await page.keyboard.press('r');
        await page.mouse.click(470, 360);
        await next.click();
        await page.locator('#game[data-lesson=Dash]').waitFor();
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
      await page.click('#lobby [data-action=settings]:visible');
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
    await page.check('[name=castMode][value=click]');
    await page.click('#discardKeys');
    await page.click('#settingsPanel [data-action=bindings]');
    assert.ok(await page.isChecked('[name=castMode][value=release]'));
    assert.equal(await page.locator('[data-action-key=move], [data-action-key=stop]').count(), 0);
    await page.click('[data-add="arrowright"]');
    await page.keyboard.press('k');
    await page.check('[name=movement][value=pointer]');
    for (const action of 'wasd') assert.equal(await page.locator('[data-action-key="' + action + '"]').count(), 0);
    assert.deepEqual(await page.locator('[data-bind="arrowright"] kbd').allTextContents(), ['>']);
    await page.click('[data-unbind="move"]');
    await page.click('[data-add="move"]');
    await page.click('[data-action-key="move"] b', {button: 'right'});
    assert.equal(await page.innerText('[data-bind="move"] kbd'), '鼠标右键');
    await page.click('[data-add="stop"]');
    await page.keyboard.press('k');
    await page.check('[name=movement][value=wasd]');
    await save();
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
    await page.check('[name=movement][value=pointer]');
    assert.equal(await page.innerText('[data-bind="stop"] kbd'), 'K');
    assert.deepEqual(await keys.allTextContents(), ['>']);
    await save();
    await settings();
    assert.ok(await page.isChecked('[name=movement][value=pointer]'));
    assert.equal(await page.innerText('[data-bind="stop"] kbd'), 'K');
    await page.check('[name=castMode][value=click]');
    await page.click('#resetKeys');
    assert.ok(await page.isChecked('[name=castMode][value=release]'));
    assert.ok(await page.isChecked('[name=movement][value=pointer]'));
    assert.equal(await page.locator('[data-bind="stop"]').count(), 0);
    await page.check('[name=movement][value=wasd]');
    await save();
    await settings();
    assert.ok(await page.isChecked('[name=movement][value=wasd]'));
    assert.deepEqual(await keys.allTextContents(), ['>', 'K']);
    await page.click('#resetKeys');
    await save();
    await page.reload();
    await closeBulletin(page);
    await settings();
    assert.deepEqual(await keys.allTextContents(), ['>']);
    assert.ok(await page.isChecked('[name=movement][value=wasd]'));
    for (const action of 'wasd') assert.equal(await page.innerText('[data-bind="' + action + '"] kbd'), action.toUpperCase());
  } finally {
    await page.close();
  }
}
