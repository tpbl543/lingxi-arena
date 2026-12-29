import assert from 'node:assert/strict';
import { closeBulletin } from './bulletin.ts';
import type { Browser } from 'playwright-core';

export async function checkRuleChoices(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(6000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const group = page.locator('.ruleChoices');
  const selected = group.getByRole('radio', { checked: true });
  const choose = async (mode: string) => {
    await page.tap('[data-action=previous]');
    await page.tap('[data-format=' + mode + ']');
  };
  async function checkOptions(names: string[]) {
    assert.deepEqual(await group.getByRole('radio').allTextContents(), names);
    assert.ok(await group.evaluate(el => {
      const options = Array.from(el.querySelectorAll('button'));
      const row = el.closest('.rules')!.getBoundingClientRect();
      const first = options[0].getBoundingClientRect();
      const last = options.at(-1)!.getBoundingClientRect();
      return Math.abs(first.left + last.right - row.left - row.right) < 1 &&
        options.every(b => b.scrollWidth <= b.clientWidth + 1 && b.clientHeight >= 32 &&
          Math.abs(b.getBoundingClientRect().top - first.top) < 1);
    }), '所有选项应完整显示在同一行并居中');
  }
  try {
    await page.goto(url);
    await closeBulletin(page);
    await page.tap('[data-action=play]');
    await page.tap('[data-action=single]');
    await page.tap('[data-format=tower]');
    await checkOptions(['3v3','5v5']);
    assert.equal(await selected.innerText(), '3v3');
    await group.getByText('5v5').tap();
    assert.equal(await selected.innerText(), '5v5');
    assert.match(await page.innerText('#modePeople'), /9 AI/);
    await choose('bomb');
    assert.equal(await selected.innerText(), '5v5');
    await choose('city');
    await checkOptions(['3v3','5v5']);
    assert.equal(await selected.innerText(), '5v5');
    await selected.press('ArrowLeft');
    assert.equal(await selected.innerText(), '3v3');
    assert.match(await page.innerText('#modePeople'), /5 AI/);
    await page.keyboard.press('ArrowRight');
    assert.equal(await selected.innerText(), '5v5');
    await choose('spy');
    await checkOptions(['5 人','6 人','7 人','8 人','9 人','10 人']);
    assert.equal(await selected.innerText(), '8 人');
    await group.getByText('5 人', {exact:true}).tap();
    assert.equal(await selected.innerText(), '5 人');
    await selected.press('End');
    assert.equal(await selected.innerText(), '10 人');
    await page.keyboard.press('ArrowLeft');
    assert.equal(await selected.innerText(), '9 人');
    for (const [width,height] of [[568,320],[390,844],[320,568]]) {
      await page.setViewportSize({width,height});
      await checkOptions(['5 人','6 人','7 人','8 人','9 人','10 人']);
    }
    await page.setViewportSize({width:844,height:390});
    await choose('freight');
    await checkOptions(['快递员','盗贼','灰色超市']);
    await group.getByText('盗贼').tap();
    assert.equal(await selected.innerText(), '盗贼');
    await group.getByText('灰色超市').tap();
    assert.equal(await selected.innerText(), '灰色超市');
    await page.reload();
    await closeBulletin(page);
    await page.tap('[data-action=play]');
    await page.tap('[data-action=single]');
    await page.tap('[data-format=freight]');
    assert.equal(await selected.innerText(), '灰色超市');
    await choose('duel');
    assert.equal(await group.count(), 0);
    assert.match(await page.innerText('#modePeople'), /1 AI/);
    assert.match(await page.innerText('#soloSize'), /1v1/);
    assert.equal(await page.evaluate(() => localStorage.getItem('lx.size')), '5');
    await choose('solo');
    assert.equal(await group.count(), 0);
    assert.equal(await page.innerText('#soloSize'), '8 人');
    await page.tap('[data-action=previous]');
    await page.tap('[data-action=competitive]');
    await page.tap('[data-format=freight]');
    assert.equal(await group.count(), 0);
    assert.match(await page.innerText('.rules'), /自动分配阵营/);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
