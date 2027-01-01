import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin.ts';
import { installMovement } from './movement';

export async function checkTraining(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.setDefaultTimeout(6500);
  const coach = page.locator('#tutorialCoach');
  const next = () => coach.locator('[data-action=tutorialPracticeNext]').click();
  const hold = async (key: string, ms = 190) => {
    await page.keyboard.down(key);
    await page.waitForTimeout(ms);
    await page.keyboard.up(key);
  };
  try {
    await installMovement(page);
    await page.goto(url);
    await closeBulletin(page);
    await page.click('[data-action=tutorialPracticeStart]');
    assert.ok(await page.isDisabled('[data-chapter=bomb]'));
    await page.click('[data-chapter=basics]');
    assert.equal(await page.isVisible('#gearHud'), false);
    assert.equal(await page.isVisible('#metrics'), false);
    await next();
    await page.waitForSelector('#trainingHalo');
    await next();
    assert.match(await coach.innerText(), /小地图/);
    await next();
    assert.ok(await coach.locator('[data-action=tutorialPracticeNext]').isDisabled());
    for (const key of 'wasd') await hold(key);
    await next();
    await hold('j');
    await next();
    await page.keyboard.down('q');
    await page.keyboard.press('z');
    await page.keyboard.up('q');
    await page.waitForTimeout(190);
    assert.ok(await coach.locator('[data-action=tutorialPracticeNext]').isDisabled(), '取消后松手不能释放技能');
    await page.keyboard.press('q');
    await next();
    await page.keyboard.press('e');
    await page.waitForTimeout(500);
    await page.keyboard.press('r');
    await next();
    await page.waitForTimeout(750);
    await page.keyboard.down('Shift');
    await hold('d', 350);
    await page.keyboard.up('Shift');
    await page.keyboard.press('Space');
    await next();
    await page.keyboard.press('t');
    await next();
    await page.click('#shopToggle');
    await page.click('.storeTitle [data-action=shop]');
    await next();
    await page.keyboard.press('Tab');
    await next();
    await page.click('#courseDone [data-action=courseTree]');
    assert.match(await page.innerText('[data-chapter=basics]'), /已完成/);
    await page.click('[data-chapter=bomb]');
    const waitGoal = async (name: string) => coach.locator('strong', { hasText: name }).waitFor();
    const approach = async (name: string) => {
      await page.keyboard.down('d');
      try {
        await waitGoal(name);
      } finally {
        await page.keyboard.up('d');
      }
    };
    await waitGoal('接手炸药包');
    await approach('安放装置');
    await page.keyboard.down('d');
    await coach.locator('p', { hasText: '已到达' }).waitFor();
    await page.keyboard.up('d');
    await page.keyboard.down('f');
    await waitGoal('守住装置');
    await page.keyboard.up('f');
    await waitGoal('换边拆除');
    await page.keyboard.down('d');
    await coach.locator('p', { hasText: '已到达' }).waitFor();
    await page.keyboard.up('d');
    await page.keyboard.down('f');
    await page.waitForSelector('#courseDone');
    await page.keyboard.up('f');
    await page.click('#courseDone [data-action=courseTree]');
    assert.match(await page.innerText('[data-chapter=bomb]'), /已完成/);
    await page.click('[data-chapter=solo]');
    await approach('寻找补给');
    await page.reload();
    await closeBulletin(page);
    await page.click('[data-action=tutorialPracticeStart]');
    await page.click('[data-chapter=solo]');
    await waitGoal('寻找补给');
    await page.click('[data-action=courseSkip]');
    assert.match(await page.innerText('[data-chapter=solo]'), /已跳过/);
    for (const id of ['tower', 'spy', 'freight', 'duel']) {
      await page.click('[data-chapter=' + id + ']');
      await coach.locator('strong:not(:empty)').waitFor();
      assert.equal(await page.locator('[data-answer]').count(), 0);
      await page.click('[data-action=courseRetry]');
      await coach.locator('strong:not(:empty)').waitFor();
      await coach.locator('[data-action=courseTree]').click();
    }
    for (const mode of ['solo', 'tower', 'bomb', 'spy', 'freight', 'duel']) {
      await page.click('[data-trial=' + mode + ']');
      await page.waitForSelector('#game[data-trial=' + mode + ']');
      await page.locator('#matchIntro').waitFor({state:'hidden'});
      if (await page.isVisible('#store')) await page.click('.storeTitle [data-action=shop]');
      await coach.locator('b', { hasText: '实战提示' }).waitFor();
      await coach.locator('[data-action=hideTips]').click();
      await page.click('[data-action=pause]');
      await page.click('#pauseMenu [data-action=courseTree]');
      assert.match(await page.innerText('[data-trial=' + mode + ']'), /体验一局/);
    }
    assert.deepEqual(errors, []);
  } catch (error) {
    if (await coach.count()) console.error(await coach.innerText());
    throw error;
  } finally {
    await page.close();
  }
}
