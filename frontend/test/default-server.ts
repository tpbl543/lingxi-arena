import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';
import { siteEntry } from '../scripts/site';

// Exercise the unmodified Pages artifact. Intercept every connection, including
// WebSockets, so a regression cannot send a request to a real deployment.
export async function checkDefaultServer(browser: Browser) {
  const config = JSON.parse(readFileSync(new URL('../public/config.json', import.meta.url), 'utf8'));
  if (!config.backend) return; // Explicit offline-only build.
  const worker = new URL(config.backend).origin;
  const old = config.credentialOrigin ? new URL(config.credentialOrigin).origin : undefined;
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const url = 'https://pages.test/lingxi-arena/';
  const other = 'https://custom.test';
  const legacyKey = 'lx.backend./lingxi-arena/';
  const html = readFileSync(siteEntry);
  const targets: string[] = [];
  const restores: string[] = [];
  let configs = 0;
  await page.route('**/*', (route) => {
    const request = new URL(route.request().url());
    if (request.href === url) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    if (request.pathname.endsWith('/config.json')) {
      configs++;
      return route.fulfill({ json: { backend: old || other } });
    }
    if (request.pathname === '/cards' || request.pathname === '/profile') targets.push(request.origin);
    if (request.pathname === '/profile' && route.request().postDataJSON()?.action === 'history') {
      restores.push(request.origin);
      return route.fulfill({ status: 401, json: { error: '请重新登录' }, headers: { 'access-control-allow-origin': '*' } });
    }
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  await page.routeWebSocket('**/*', (socket) => {
    targets.push(new URL(socket.url()).origin.replace(/^wss:/, 'https:'));
    socket.onMessage((raw) => {
      if (typeof raw !== 'string') return socket.send(raw);
      const type = JSON.parse(raw).type;
      if (type === 'directory') socket.send(JSON.stringify({ type, version: 1, rooms: [] }));
    });
  });
  await page.addInitScript(
    ({ legacyKey, old }) => {
      if (old && !sessionStorage.seeded) {
        localStorage.setItem(legacyKey, old + ':443/');
        sessionStorage.seeded = '1';
      }
    },
    { legacyKey, old },
  );
  async function inspect(expected: string) {
    await closeBulletin(page);
    await page.locator('[data-action=settings]:visible').first().click();
    await page.click('#settingsPanel [data-action=advanced]');
    await page.locator('#backendStatus', { hasText: '服务器在线' }).waitFor();
    assert.equal(await page.innerText('#backendRecommended'), '默认服务器 · ' + worker);
    assert.equal(await page.inputValue('#backendAddress'), expected);
    assert.equal(await page.isDisabled('#backendReset'), expected === worker);
    assert.equal(configs, 0);
    assert.deepEqual([...new Set(targets)], [expected]);
    targets.length = 0;
  }
  async function apply(button: string) {
    await Promise.all([page.waitForEvent('load'), page.click(button)]);
  }
  try {
    await page.goto(url);
    await inspect(worker);
    assert.equal(await page.evaluate((key) => localStorage.getItem(key), legacyKey), null);
    if (config.workerOrigin) {
      await page.evaluate(({ legacyKey, origin }) => {
        localStorage.setItem(legacyKey, origin);
        localStorage.setItem('lx.account.v3.' + origin + '/profile', JSON.stringify({ name: '测试迁移', key: 'b'.repeat(64) }));
      }, { legacyKey, origin: config.workerOrigin });
      await page.reload();
      await inspect(worker);
      assert.deepEqual(restores, [worker]);
      assert.equal(await page.evaluate((key) => localStorage.getItem(key), legacyKey), null);
    }
    await page.fill('#backendAddress', other);
    await apply('#backendForm [type=submit]');
    await inspect(other);
    await page.reload();
    await inspect(other);
    await page.fill('#backendAddress', old || 'https://unsaved.test');
    await apply('#backendReset');
    await inspect(worker);
    for (let i = 0; i < 3; i++) {
      await page.reload();
      await inspect(worker);
    }
    await page.evaluate(({ legacyKey, other }) => localStorage.setItem(legacyKey, other), {
      legacyKey,
      other,
    });
    await page.reload();
    await inspect(other);
    await page.fill('#backendAddress', worker + '/');
    await apply('#backendForm [type=submit]');
    await inspect(worker);
  } finally {
    await page.close();
  }
}
