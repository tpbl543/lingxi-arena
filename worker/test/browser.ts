import { chromium, type Browser, type Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { closeBulletin } from '../../frontend/test/bulletin';

const openBrowser = () =>
  chromium.launch(
    process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: process.env.CHROME_CHANNEL || 'chrome' },
  );
const click = (page: Page, key: string) =>
  page
    .locator('[data-action=' + key + ']:visible')
    .first()
    .click();

async function match(browser: Browser, origin: string, assisted: boolean, monitor: (p: Page) => void) {
  const pages = await Promise.all(
    ['蓝队', '红队'].map(async (team) => {
      const p = await (await browser.newContext({ viewport: { width: 1440, height: 960 } })).newPage();
      p.setDefaultTimeout(18000);
      monitor(p);
      // The local peers must be able to establish a channel using host candidates alone.
      await p.addInitScript(() => localStorage.setItem('lx.stun', '0'));
      await p.goto(origin);
      await closeBulletin(p);
      await click(p, 'accounts');
      await p.fill('#gameName', (assisted ? '直连' : '') + team);
      await p.fill('#gamePass', crypto.randomUUID().slice(0, 15));
      await p.click('#accountForm [type=submit]');
      await p.locator('#recoveryCode').waitFor();
      await p.locator('#modal [data-action=back]').last().click();
      await click(p, 'play');
      await click(p, 'multi');
      return p;
    }),
  );
  const [a, b] = pages;
  await click(a, 'host');
  await a.click('[data-format=duel]');
  await a.click('[data-policy=public]');
  if (assisted) await a.check('#assistHost');
  await click(a, 'create');
  const code = await a.locator('.invite strong').innerText();
  if (assisted) await b.check('#assistJoin');
  await b.click('[data-code="' + code + '"]');
  await a.locator('.seats .seat').nth(1).waitFor();
  for (const [i, p] of pages.entries()) {
    await p.click('[data-pick="' + i + '"]');
    await click(p, 'lockRole');
  }
  await a.locator('#battleLine .playerFace').first().waitFor();
  await b.locator('#game').waitFor();
  return pages;
}

export async function testAssisted(origin: string) {
  const browser = await openBrowser();
  try {
    const committed = new Set<Page>();
    let transfers = 0;
    const [a, b] = await match(browser, origin, true, (p) => {
      p.on('websocket', (ws) =>
        ws.on('framereceived', ({ payload }) => {
          if (typeof payload !== 'string') return;
          const notice = JSON.parse(payload);
          if (notice.type === 'commitRTC') committed.add(p);
          if (notice.type === 'transfer') transfers++;
        }),
      );
    });
    assert.equal(committed.size, 2);
    assert.equal(transfers, 0);
    // The DO closes both selection sockets on commit. Only the real WebRTC
    // DataChannel can deliver this chat from the guest to the host.
    await b.keyboard.press('Enter');
    await b.fill('#chatInput', '直连收到');
    await b.press('#chatInput', 'Enter');
    await a
      .locator('#chatLog')
      .getByText('直连收到', { exact: false })
      .first()
      .waitFor({ state: 'attached' });
  } finally {
    await browser.close();
  }
}

export async function testBrowser(
  origin: string,
  endpoint: string,
  admin: string,
  game: string,
  secret: string,
) {
  const browser = await openBrowser();
  try {
    const panel = await browser.newPage();
    panel.setDefaultTimeout(8000);
    await panel.goto(endpoint + '/admin/');
    await panel.fill('#token', admin);
    await panel.click('#login button');
    await panel.waitForSelector('#total');
    await panel.locator('#uptime', {hasText: '游戏服在线'}).waitFor();
    await panel.click('[data-tab=players]');
    await panel.waitForSelector('#users tr');
    await panel.close();
    const passes: string[] = [];
    const [, b] = await match(browser, origin, false, (p) => {
      p.on('websocket', (ws) => {
        if (ws.url() !== game) return;
        ws.once('framesent', ({ payload }) => {
          const message = JSON.parse(payload.toString());
          assert.deepEqual(Object.keys(message).sort(), ['serverRTC', 'ticket', 'type']);
          assert.equal(message.serverRTC, true);
          assert.equal(message.type, 'enter');
          passes.push(message.ticket);
        });
      });
    });
    assert.equal(passes.length, 2);
    const replay = await fetch(endpoint + '/internal/redeem', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + secret },
      body: JSON.stringify({ ticket: passes[0] }),
    });
    assert.equal(replay.status, 403);
    await b.reload();
    await b.locator('#game').waitFor();
    assert.equal(passes.length, 3);
    assert.equal(new Set(passes).size, 3);
    const next = await b.context().newPage();
    next.setDefaultTimeout(15000);
    await next.goto(origin);
    await next.click('#recoverRoom');
    await next.locator('#game').waitFor();
    await b.locator('#netProblem').waitFor();
    const last = await b.context().newPage();
    last.setDefaultTimeout(15000);
    await last.goto(origin);
    await last.click('#releaseRoom');
    await last.click('#confirmRelease');
    await last.locator('#modal').waitFor({state:'hidden'});
    await next.locator('#netProblem').waitFor();
    await last.reload();
    await closeBulletin(last);
    assert.equal(await last.locator('#returnGame').isVisible(), false);
    await checkControls(browser, origin, last);
  } finally {
    await browser.close();
  }
}

// Start each device with only its saved login. No layout data can pass via
// localStorage, sessionStorage or the other browser context.
async function checkControls(browser: Browser, origin: string, desktop: Page) {
  const storageState = await desktop.context().storageState();
  const openControls = async (page: Page) => {
    await click(page, 'settings');
    await page.click('#settingsPanel [data-action=bindings]');
  };
  await openControls(desktop);
  await desktop.check('[name=movement][value=pointer]');
  await desktop.click('[data-add="j"]');
  await desktop.keyboard.press('k');
  await desktop.click('#saveKeys');
  await desktop.locator('#settingsPanel [data-action=settings][aria-pressed=true]').waitFor();
  const phone = await browser.newPage({
    isMobile: true, hasTouch: true, viewport: {width: 844, height: 390}, storageState,
  });
  await phone.goto(origin);
  await closeBulletin(phone);
  await openControls(phone);
  await phone.press('#padSize','End');
  const preview = await phone.locator('[data-pad=move]').boundingBox();
  assert.ok(preview);
  await phone.tap('#savePads');
  await phone.locator('#settingsPanel').waitFor();
  assert.equal(await phone.evaluate(() => localStorage.getItem('lx.controls.touch')),null);
  await phone.reload();
  await closeBulletin(phone);
  await openControls(phone);
  assert.equal(await phone.inputValue('#padSize'),'145');
  await phone.tap('#discardPads');
  await phone.tap('[data-action=closeSettings]');
  await click(phone,'play');
  await click(phone,'single');
  await phone.tap('[data-format=solo]');
  await click(phone,'start');
  await phone.locator('#stick').waitFor();
  await phone.waitForFunction((preview) => {
    const rect = document.querySelector('#stick')!.getBoundingClientRect();
    return Math.abs(rect.x-preview.x)<1 && Math.abs(rect.y-preview.y)<1 && Math.abs(rect.width-preview.width)<1;
  },preview,{timeout:4000});
  await phone.close();
  await desktop.reload();
  await closeBulletin(desktop);
  await openControls(desktop);
  const attackKeys = desktop.locator('[data-bind="j"] kbd');
  assert.deepEqual(await attackKeys.allTextContents(), ['鼠标左键', 'K']);
  assert.ok(await desktop.isChecked('[name=movement][value=pointer]'));
  await desktop.check('[name=movement][value=wasd]');
  assert.deepEqual(await attackKeys.allTextContents(), ['鼠标左键']);
  await desktop.check('[name=movement][value=pointer]');
  await desktop.click('[data-add="stop"]');
  await desktop.keyboard.press('k');
  await desktop.click('[data-reassign]');
  assert.deepEqual(await attackKeys.allTextContents(), ['鼠标左键']);
  assert.equal(await desktop.innerText('[data-bind="stop"] kbd'), 'K');
  await desktop.click('[data-unbind="stop"]');
  await desktop.click('[data-add="stop"]');
  await desktop.click('[data-action-key="move"] b', { button: 'right' });
  assert.match(await desktop.innerText('#keyNote'), /鼠标右键/);
  await desktop.keyboard.press('Escape');
  assert.equal(await desktop.locator('[data-bind="stop"]').count(), 0);
  await desktop.click('#resetKeys');
  await desktop.click('#discardKeys');
  await desktop.click('#settingsPanel [data-action=bindings]');
  assert.deepEqual(await attackKeys.allTextContents(), ['鼠标左键', 'K']);
}
