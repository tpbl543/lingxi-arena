import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';

export async function checkEnding(browser: Browser, url: string) {
  for (const mode of ['3d', 'wire', '2d'] as const) {
    const touch = mode === 'wire';
    const reduced = mode === '2d';
    const page = await browser.newPage({
      viewport: touch ? { width: 844, height: 390 } : { width: 1120, height: 630 },
      isMobile: touch, hasTouch: touch, reducedMotion: reduced ? 'reduce' : 'no-preference',
    });
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    try {
      await page.goto(url);
      await closeBulletin(page);
      if (mode !== '3d') {
        await page.click('#lobby [data-action=settings]');
        await page.click(touch ? '#themeToggle' : '#theme2D');
        await page.click('[data-action=closeSettings]');
      }
      await page.click('[data-action=single]');
      await page.click('[data-format=duel]');
      await page.click('[data-power="0"]');
      await page.click('[data-action=start]');
      await page.locator('#field').waitFor();
      if (touch) {
        const fast = await page.locator('#fastHold').boundingBox();
        assert.ok(fast);
        const session = await page.context().newCDPSession(page);
        await session.send('Input.dispatchTouchEvent', { type: 'touchStart',
          touchPoints: [{ x: fast.x + fast.width / 2, y: fast.y + fast.height / 2 }] });
        await page.locator('#timeMist').waitFor();
        await page.locator('#modal[open].records').waitFor();
        await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await session.detach();
      } else {
        await page.keyboard.down('Period');
        await page.locator('#timeMist').waitFor();
        await page.locator('#modal[open].records').waitFor();
        await page.keyboard.up('Period');
      }
      const actions = page.locator('.resultActions');
      if (reduced) {
        assert.equal(await page.locator('.finalCut, .victorySeal').count(), 0);
      } else {
        const cut = page.locator('.finalCut');
        assert.ok(await cut.isVisible());
        assert.ok(await actions.isHidden());
        assert.equal(await page.locator('.victoryWord').count(), 0);
        await page.locator('.finalCut.struck').waitFor();
        assert.match(await cut.locator('strong').innerText(), /^(被 )?KO$|^平局$/);
        assert.ok(await actions.isHidden());
        assert.ok(!await cut.evaluate(node => node.classList.contains('still')));
        if (process.env.ENDING_PREVIEW) {
          await page.waitForTimeout(340);
          await page.screenshot({ path: process.env.ENDING_PREVIEW + '-' + mode + '.png' });
        }
        if (touch) await page.tap('.skipCut');
        else {
          await page.waitForTimeout(1250);
          assert.ok(await cut.isVisible(), 'KO 出现一秒后仍应停留在决胜画面');
          assert.ok(await actions.isHidden());
        }
      }
      await actions.waitFor();
      assert.equal(await page.locator('.finalCut, .victorySeal').count(), 0);
      await page.click('[data-action=rematch]');
      await page.locator('#modal').waitFor({state:'hidden'});
      assert.ok(await page.locator('#field').isVisible());
      assert.equal(await page.locator('#queueStatus').count(), 0);
      assert.deepEqual(errors, []);
    } finally {
      await page.close();
    }
  }
}
