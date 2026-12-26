import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import type { Article } from '../../shared/publications';
import { closeBulletin } from './bulletin';

type Version = { id: number; revision: number };
export async function checkAlerts(browser: Browser, url: string, endpoint: string, admin: string) {
  async function publish(content: Article, previous?: Version): Promise<Version> {
    const response = await fetch(endpoint + '/admin/api/publications', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + admin },
      body: JSON.stringify({ kind: 'notice', visible: !previous, content, ...previous }),
    });
    assert.equal(response.status, 200);
    return response.json();
  }
  const errors: string[] = [];
  const page = await browser.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  await page.addInitScript(() => localStorage.setItem('lx.presence', 'hidden'));
  const notice = page.locator('#priorityNotice[open]');
  const close = notice.locator('button');
  const deferred: Article = { title: '空闲再看', body: 'T1 正文', priority: 'T1', action: 'none' };
  const urgent: Article = { title: '立即通知', body: 'T0 正文', priority: 'T0', action: 'none' };
  const click = (action: string) => page.locator('[data-action=' + action + ']:visible').first().click();
  const received = () => page.waitForResponse(r => r.url().includes('publications=notice') && r.ok());
  await page.goto(url);
  await closeBulletin(page);
  await page.locator('#presence', { hasText: '隐身' }).waitFor({ state: 'attached' });
  await click('single');
  await page.click('[data-format=solo]');
  await click('start');
  await page.locator('#game').waitFor();
  const reload = received();
  const later = await publish(deferred);
  await reload;
  await page.waitForTimeout(300);
  assert.equal(await notice.count(), 0);
  const now = await publish(urgent);
  await notice.locator('h2', { hasText: urgent.title }).waitFor();
  assert.ok(await close.isDisabled());
  await page.keyboard.press('Escape');
  assert.ok(await notice.isVisible());
  const start = Date.now();
  await close.click();
  assert.ok(Date.now() - start >= 4700);
  await notice.waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await page.locator('#pauseMenu [data-action=home]').click();
  await notice.locator('h2', { hasText: deferred.title }).waitFor();
  assert.ok(await close.isDisabled());

  // No browser poll: the lobby alarm must promote the scheduled T0 over an open T1.
  const timed = { ...urgent, title: '定时插播', from: Date.now() + 1600 };
  const schedule = await publish(timed);
  await notice.locator('h2', { hasText: timed.title }).waitFor();
  assert.ok(Date.now() >= timed.from);
  await publish(timed, schedule);
  await notice.locator('h2', { hasText: deferred.title }).waitFor();
  await close.click();
  await page.reload();
  await page.locator('#lobby').waitFor();
  await page.waitForTimeout(900);
  assert.equal(await notice.count(), 0);
  assert.equal(await page.locator('#modal.bulletin[open]').count(), 0);
  await click('notice');
  for (const article of [urgent, deferred]) {
    const row = page.locator('#notificationPane .readerItem[data-priority=' + article.priority + ']');
    await row.click();
    assert.equal(await page.innerText('#notificationPane h3'), article.title);
    assert.equal(await page.innerText('.notificationBody'), article.body);
  }
  await page.keyboard.press('Escape');
  await publish(urgent, now);
  await publish(deferred, later);
  // The wardrobe is a separate modal. T1 should wait until it closes.
  await page.click('#openLooks');
  await page.locator('#closet[open]').waitFor();
  const refresh = received();
  const afterCloset = { ...deferred, title: '试穿结束后查看' };
  const pending = await publish(afterCloset);
  await refresh;
  await page.waitForTimeout(750);
  assert.equal(await notice.count(), 0);
  await page.keyboard.press('Escape');
  await notice.locator('h2', { hasText: afterCloset.title }).waitFor();
  await publish(afterCloset, pending);
  await notice.waitFor({ state: 'hidden' });
  await page.close();
  assert.deepEqual(errors, []);
}
