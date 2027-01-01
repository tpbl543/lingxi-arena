import type { Page } from 'playwright-core';

// Keep the New Year store out of lobby flows. festival.ts tests the celebration.
export function markCelebrationSeen() {
  localStorage.setItem('lx.midnight2027', 'seen');
}

export async function closeBulletin(page: Page) {
  await page.evaluate(markCelebrationSeen);
  // A fresh browser sees the daily bulletin. A reload can go directly to the lobby.
  await page.locator('#lobby[aria-busy=false]').waitFor({ state: 'attached' });
  const celebration = page.locator('#modal[open] .trainShow button');
  if (await celebration.count()) await celebration.click();
  else if (!await page.locator('#modal.bulletin[open]').count()) return;
  await page.locator('#modal[open] .close').click();
  await page.locator('#modal').waitFor({ state: 'hidden' });
}
