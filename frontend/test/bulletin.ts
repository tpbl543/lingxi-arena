import type { Page } from 'playwright-core';

export async function closeBulletin(page: Page) {
  // A fresh browser sees the daily bulletin. A reload can go directly to the lobby.
  await page.locator('#lobby[aria-busy=false]').waitFor({ state: 'attached' });
  if (!await page.locator('#modal.bulletin[open]').count()) return;
  await page.locator('#modal.bulletin[open] .close').click();
  await page.locator('#modal').waitFor({ state: 'hidden' });
}
