import type { Page } from 'playwright-core';
import { defaultKeyboard } from '../../shared/controls';

// Tests of frame-precise key presses opt in to keyboard movement. Keep mouse attack.
export async function bindMovement(page: Page, keys = 'wasdj') {
  await page.click('.frontDock [data-action=settings]');
  await page.click('#settingsPanel [data-action=bindings]');
  for (const key of keys) {
    await page.click('[data-add="' + key + '"]');
    await page.keyboard.press(key);
  }
  await page.click('#saveKeys');
  await page.locator('#saveKeys').waitFor({ state: 'detached' });
  await page.click('#modal [data-action=closeSettings]');
  await page.locator('#modal').waitFor({ state: 'hidden' });
}

// Guest fixtures without account sync can set the same bindings before navigation.
export async function installMovement(page: Page, keys = 'wasdj') {
  const config = defaultKeyboard();
  for (const key of keys) config.keys[key].push(key);
  await page.addInitScript((value) => {
    if (!localStorage.getItem('lx.controls.keyboard'))
      localStorage.setItem('lx.controls.keyboard', JSON.stringify(value));
  }, config);
}
