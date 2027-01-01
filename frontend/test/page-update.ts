import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';

export async function checkPageUpdate(browser: Browser, url: string) {
  for (const home of [true, false]) {
    const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
    try {
      let newer = home;
      const id = '1'.repeat(24);
      await page.route('**/version.json*', route => newer
        ? route.fulfill({ json: { id } }) : route.fulfill({ status: 404 }));
      const prompt = page.locator('#pageUpdate[open]');
      await page.goto(url);
      await closeBulletin(page);
      if (home) {
        const navigation = page.waitForRequest(r => r.isNavigationRequest() && new URL(r.url()).searchParams.get('lxRelease') === id);
        await prompt.locator('.primary').click();
        await navigation;
        continue;
      }
      await page.click('[data-action=single]');
      await page.click('[data-format=duel]');
      await page.click('[data-power="0"]');
      await page.click('[data-action=start]');
      await page.locator('#field').waitFor();
      newer = true;
      const received = page.waitForResponse(r => r.url().includes('version.json') && r.ok());
      await page.evaluate(() => window.dispatchEvent(new Event('online')));
      await received;
      await page.keyboard.down('Period');
      await page.locator('#timeMist').waitFor();
      assert.equal(await prompt.count(), 0);
      await page.locator('.finalCut').waitFor();
      await page.keyboard.up('Period');
      assert.equal(await prompt.count(), 0);
      await prompt.waitFor();
      assert.equal(await page.locator('.finalCut, .victorySeal').count(), 0);
      await prompt.getByText('先看战绩').click();
      await page.click('[data-action=rematch]');
      await prompt.waitFor();
      assert.ok(await page.locator('#modal.records').isVisible());
    } finally {
      await page.close();
    }
  }
}
