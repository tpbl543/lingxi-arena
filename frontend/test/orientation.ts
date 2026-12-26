import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';

export async function checkOrientation(browser: Browser, url: string) {
  const portrait = { width: 390, height: 844 };
  const page = await browser.newPage({ viewport: portrait, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(7000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const guide = page.locator('#orientationGuide');
  async function revisit() {
    await page.evaluate(() => localStorage.removeItem('lx.orientationGuide'));
    await page.reload();
    await closeBulletin(page);
    await guide.waitFor();
  }
  async function layout() {
    assert(await guide.evaluate((hint) => {
      const rect = hint.getBoundingClientRect();
      const formats = document.querySelector('#formats')!.getBoundingClientRect();
      const footer = document.querySelector('.entryLinks')!.getBoundingClientRect();
      return !hint.contains(document.activeElement) && rect.top >= formats.bottom &&
        rect.bottom <= footer.top && rect.left >= 0 && rect.right <= innerWidth &&
        hint.scrollWidth <= hint.clientWidth;
    }), '横屏提示应留在模式和底部入口之间，不抢焦点');
  }
  try {
    // The touch suite covers native fullscreen. Record both calls here so the
    // orientation-lock assertion doesn't depend on the automation host's display.
    await page.addInitScript(() => {
      const supported = !sessionStorage.getItem('manualRotation');
      Object.defineProperty(document, 'fullscreenEnabled', { value: supported });
      Object.defineProperty(Element.prototype, 'requestFullscreen', { value: supported
        ? async () => { document.documentElement.dataset.screenRequest = 'full'; } : undefined });
      Object.defineProperty(screen.orientation, 'lock', { value: supported ? async (value: string) => {
        document.documentElement.dataset.screenRequest += '/' + value;
      } : undefined });
    });
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.goto(url);
    await page.locator('#lobby[aria-busy=false]').waitFor({ state: 'attached' });
    if (await page.locator('#modal[open]').count()) assert.equal(await guide.count(), 0);
    await closeBulletin(page);
    await guide.waitFor();
    await layout();
    assert.match(await guide.innerText(), /将手机横过来/);
    assert.equal(await guide.locator('.guidePhone').evaluate((n) => getComputedStyle(n).animationName), 'guideRotate');
    assert.equal(await guide.locator('.guideExpand').evaluate((n) => getComputedStyle(n).animationName), 'guideExpand');
    assert.equal(await page.getAttribute('html', 'data-screen-request'), null);
    await guide.locator('.guideFull').tap();
    await guide.waitFor({ state: 'detached' });
    assert.equal(await page.getAttribute('html', 'data-screen-request'), 'full/landscape');
    await page.reload();
    await closeBulletin(page);
    assert.equal(await guide.count(), 0);

    await page.setViewportSize({ width: 844, height: 390 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await revisit();
    await layout();
    assert.match(await guide.innerText(), /横屏就绪/);
    assert.equal(await guide.evaluate((n) => n.getAnimations({ subtree: true }).length), 0);
    await guide.locator('.guideSkip').tap();
    await guide.waitFor({ state: 'detached' });
    assert.equal(await page.getAttribute('html', 'data-screen-request'), null);

    await page.setViewportSize(portrait);
    await page.evaluate(() => sessionStorage.setItem('manualRotation', '1'));
    await revisit();
    assert.equal(await guide.locator('.guideFull').isVisible(), false);
    await page.tap('[data-action=single]');
    await guide.waitFor({ state: 'detached' });
    assert.equal(await page.getAttribute('[data-action=single]', 'aria-pressed'), 'true');
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
