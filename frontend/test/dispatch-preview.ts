import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const browser = await chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader'],
});
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 780 }, offline: true });
  const errors: string[] = [];
  p.on('pageerror', (e) => {
    console.error(e.stack?.slice(0, 300));
    errors.push(e.message);
  });
  p.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') console.log(msg.text().slice(0, 150));
  });
  p.on('request', (req) => {
    if (/^https?:/.test(req.url())) errors.push('external request');
  });
  p.setDefaultTimeout(10000);
  const shot = async (id: string) => {
    if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/' + id + '.png' });
  };
  await p.goto(pathToFileURL('frontend/dist/dispatch.html').href, { timeout: 60000 });
  await p.waitForTimeout(800);
  await shot('lobby');
  assert.equal(await p.locator('#powers button').count(), 25);
  await p.getByRole('button', { name: '玩法说明' }).click();
  await p.locator('#settingsPanel.playerHelp #guide-dispatch').waitFor();
  await p.getByRole('button', { name: '关闭帮助' }).click();
  await p.locator('#powers button').nth(2).click();
  await p.locator('button[data-action=start]').click();
  await p.locator('#postalMap').waitFor();
  await shot('map');
  await p.keyboard.press('m');
  await p.locator('#postalMap').waitFor({ state: 'hidden' });
  await p.waitForTimeout(1700);
  await shot('field');
  await p.locator('body[data-model-ready=true]').waitFor({ state: 'attached', timeout: 16000 });
  console.log('3D ready');
  await p.keyboard.press('b');
  await p.locator('#store').waitFor();
  await p.keyboard.press('b');
  await p.locator('#store').waitFor({ state: 'hidden' });
  await p.waitForFunction(() => !document.querySelector<HTMLButtonElement>('#postFake')?.disabled, null, {
    timeout: 40000,
  });
  await p.keyboard.press('v');
  await p.getByText('假件已用').waitFor();
  await p.mouse.click(920, 390, { button: 'right' });
  await p.waitForTimeout(700);
  await p.keyboard.press('g');
  await shot('play');
  await p.keyboard.press('m');
  await p.locator('#postalMap').waitFor();
  await p.evaluate(() => localStorage.setItem('lx.dispatch.theme', 'wire'));
  await p.reload({ timeout: 60000 });
  await p.locator('html[data-wire]').waitFor({ state: 'attached' });
  await p.getByText('5v5', { exact: true }).click();
  await p.locator('button[data-action=start]').click();
  await p.locator('#postalMap').waitFor();
  await shot('wire');
  await p.keyboard.press('m');
  await p.keyboard.down('Backquote');
  await p.locator('html[data-observe]').waitFor({ state: 'attached' });
  await p.keyboard.up('Backquote');
  await p.keyboard.press('F8');
  await p.locator('html[data-black]').waitFor({ state: 'attached' });
  await p.keyboard.press('F8');
  await p.locator('html[data-black]').waitFor({ state: 'detached' });
  await p.keyboard.press('Escape');
  await p.locator('#pauseMenu').waitFor();
  assert.deepEqual(errors, []);
  console.log('Offline dispatch preview passed');
} finally {
  await browser.close();
}
