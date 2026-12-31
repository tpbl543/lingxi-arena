import type { Page } from 'playwright-core';

export async function closeBulletin(page: Page) {
  // Keep the scheduled New Year store takeover out of unrelated lobby flows.
  // The celebration itself is exercised from the event page in festival.ts.
  await page.evaluate(() => localStorage.setItem('lx.midnight2027', 'seen'));
  // A fresh browser sees the daily bulletin. A reload can go directly to the lobby.
  await page.locator('#lobby[aria-busy=false]').waitFor({ state: 'attached' });
  const celebration = page.locator('#modal[open] .trainShow button');
  if (await celebration.count()) await celebration.click();
  else if (!await page.locator('#modal.bulletin[open]').count()) return;
  await page.locator('#modal[open] .close').click();
  await page.locator('#modal').waitFor({ state: 'hidden' });
}
