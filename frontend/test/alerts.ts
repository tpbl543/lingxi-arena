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
  const important = page.locator('#importantNotice[open]');
  const close = notice.locator('button.primary');
  async function checkLayout(label: string) {
    const layout = await notice.evaluate(root => {
      const article = root.querySelector('article')!;
      const [header, title, body, footer, button] = ['header', '#priorityTitle', '.priorityBody', 'footer', 'button']
        .map(selector => root.querySelector(selector)!.getBoundingClientRect());
      const dialog = root.getBoundingClientRect();
      return {
        label: root.querySelector('header')!.textContent,
        gap: title.top - header.bottom,
        bodyGap: body.top - title.bottom,
        overflow: article.scrollWidth - article.clientWidth,
        separateFooter: article.getBoundingClientRect().bottom <= footer.top + 1,
        onScreen: dialog.left > 0 && dialog.top > 0 && dialog.right < innerWidth && dialog.bottom < innerHeight,
        visibleButton: button.top >= footer.top && button.bottom <= Math.min(footer.bottom, innerHeight),
      };
    });
    assert.equal(layout.label, label);
    assert.ok(layout.gap >= 4 && layout.bodyGap >= -1 && layout.overflow <= 1, JSON.stringify(layout));
    assert.ok(layout.onScreen && layout.separateFooter && layout.visibleButton, JSON.stringify(layout));
  }
  const deferred: Article = { title: '空闲再看', body: 'T1 正文', priority: 'T1', action: 'none' };
  const urgent: Article = { title: '游戏服务器临时维护', body: '本局结束后，请返回主页面重新连接。', priority: 'T0', action: 'none' };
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
  assert.equal(await important.count(), 0);
  const now = await publish(urgent);
  await notice.locator('#priorityTitle', { hasText: urgent.title }).waitFor();
  assert.ok(await close.isDisabled());
  await page.keyboard.press('Escape');
  assert.ok(await notice.isVisible());
  const start = Date.now();
  await checkLayout('紧急通知');
  if (process.env.ALERT_PREVIEW) await notice.screenshot({ path: process.env.ALERT_PREVIEW + '/urgent.png' });
  await notice.getByText('查看详情').click();
  assert.equal(await notice.locator('.priorityBody p').innerText(), urgent.body);
  await notice.getByText('收起详情').click();
  assert.ok(await close.isDisabled());
  await close.click();
  assert.ok(Date.now() - start >= 4700);
  await notice.waitFor({ state: 'hidden' });
  await page.keyboard.press('Escape');
  await page.locator('#pauseMenu [data-action=home]').click();
  await important.locator('strong', { hasText: deferred.title }).waitFor();
  assert.ok(await important.evaluate(el => !el.matches(':modal') && !el.contains(document.activeElement)));

  // No browser poll: the lobby alarm must promote the scheduled T0 over an open T1.
  const timed = { ...urgent, title: '定时插播', from: Date.now() + 450 };
  const schedule = await publish(timed);
  await notice.locator('#priorityTitle', { hasText: timed.title }).waitFor();
  assert.ok(Date.now() >= timed.from);
  assert.equal(await important.count(), 0);
  await page.evaluate(() => {
    const toast = document.querySelector('#importantNotice')!;
    let start = 0;
    new MutationObserver((_, observer) => {
      if (toast.hasAttribute('open')) start = performance.now();
      else if (start) {
        toast.setAttribute('data-elapsed', String(performance.now() - start));
        observer.disconnect();
      }
    }).observe(toast, {attributes:true, attributeFilter:['open']});
  });
  await publish(timed, schedule);
  await important.locator('strong', { hasText: deferred.title }).waitFor();
  if (process.env.ALERT_PREVIEW) await page.screenshot({ path: process.env.ALERT_PREVIEW + '/important.png' });
  await important.waitFor({ state:'hidden', timeout:2200 });
  const elapsed = Number(await page.getAttribute('#importantNotice','data-elapsed'));
  assert.ok(elapsed >= 970 && elapsed < 1600, 'T1 应在前台显示 1 秒，实际 ' + elapsed + 'ms');
  await page.reload();
  await page.locator('#lobby').waitFor();
  await page.waitForTimeout(900);
  assert.equal(await notice.count(), 0);
  assert.equal(await important.count(), 0);
  assert.equal(await page.locator('#modal.bulletin[open]').count(), 0);
  await click('notice');
  // The admin test can leave an unread release as the default inbox tab.
  await page.getByRole('button', { name: '全服', exact: true }).click();
  for (const article of [urgent, deferred]) {
    const row = page.locator('#notificationPane .readerItem[data-priority=' + article.priority + ']');
    await row.click();
    assert.equal(await page.innerText('#notificationPane h3'), article.title);
    assert.equal(await page.innerText('.notificationBody'), article.body);
  }
  await page.keyboard.press('Escape');
  await publish(urgent, now);
  await publish(deferred, later);
  await click('accounts');
  await page.fill('#gameName', '重要通知测试');
  await page.fill('#gamePass', 'smoke-' + Date.now());
  await page.click('#accountForm [type=submit]');
  await page.locator('#recoveryCode').waitFor();
  await page.locator('#modal [data-action=back]').last().click();
  // The wardrobe is a separate modal. T1 should wait until it closes.
  await page.click('#openLooks');
  await page.locator('#closet[open]').waitFor();
  const refresh = received();
  const afterCloset = {
    ...deferred,
    title: '服务器维护时间调整及重新连接说明 · ' + 'ABC123'.repeat(10),
    body: '# 维护安排\n\n## **重新连接**说明\n\n' + '请保留游戏页面，等待重新连接。\n\n'.repeat(25),
  };
  const pending = await publish(afterCloset);
  await refresh;
  await page.waitForTimeout(750);
  assert.equal(await notice.count(), 0);
  assert.equal(await important.count(), 0);
  await page.setViewportSize({ width:568, height:320 });
  await page.keyboard.press('Escape');
  await important.locator('strong', { hasText: afterCloset.title }).click();
  await page.locator('#notificationPane .readerDetail h3',{hasText: afterCloset.title}).waitFor();
  await page.waitForTimeout(1100);
  assert.equal(await important.count(),0);
  assert.equal(await page.innerText('#notificationPane .notificationBody strong'),'重新连接');
  const confirm = page.locator('#notificationPane .markRead');
  await confirm.filter({hasText:'标为已读'}).click();
  await confirm.filter({hasText:/^已读$/}).waitFor();
  await page.keyboard.press('Escape');
  await page.reload();
  await closeBulletin(page);
  await click('notice');
  await page.getByRole('button', { name: '全服', exact: true }).click();
  await page.locator('#notificationPane [data-priority=T1]').click();
  await confirm.filter({hasText:/^已读$/}).waitFor();
  await page.keyboard.press('Escape');
  await publish(afterCloset, pending);

  const long = { ...afterCloset, priority: 'T0' as const };
  const longVersion = await publish(long);
  await notice.locator('#priorityTitle', { hasText: long.title }).waitFor();
  await notice.getByText('查看详情').click();
  for (const [width, height] of [[1366, 768], [844, 390], [390, 844], [320, 568], [568, 320]]) {
    await page.setViewportSize({ width, height });
    await checkLayout('紧急通知');
    if (process.env.ALERT_PREVIEW) {
      await notice.screenshot({ path: process.env.ALERT_PREVIEW + '/urgent-' + width + '.png' });
    }
    await notice.locator('article').evaluate(el => { el.scrollTop = el.scrollHeight; });
    assert.ok(await notice.locator('article').evaluate(el => el.scrollTop > 0));
    await checkLayout('紧急通知');
    await notice.locator('article').evaluate(el => { el.scrollTop = 0; });
  }
  await publish(long, longVersion);
  await notice.waitFor({ state: 'hidden' });
  await page.close();
  assert.deepEqual(errors, []);
}
