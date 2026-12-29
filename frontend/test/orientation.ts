import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';

export async function checkOrientation(browser: Browser, url: string) {
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };
  const page = await browser.newPage({ viewport: portrait, hasTouch: true, isMobile: true });
  page.setDefaultTimeout(7000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const guide = page.locator('#orientationGuide[open]');
  async function layout() {
    assert(await page.locator('.horizon').evaluate(el => {
      const transform = (el as SVGSVGElement).getScreenCTM()!;
      const r = el.getBoundingClientRect();
      return Math.abs(r.width / r.height - 16 / 9) < .002 && Math.abs(transform.a - transform.d) < .001;
    }), '城市和人物应按原始比例缩放');
    assert(await page.locator('.frontDock').evaluate(el => {
      const children = [...el.querySelectorAll('button')].map(btn => btn.getBoundingClientRect());
      return children.every((b,i) => b.x >= 0 && b.right <= innerWidth && b.bottom <= innerHeight + .5 &&
        !children.slice(i + 1).some(c => b.x < c.right && b.right > c.x && b.y < c.bottom && b.bottom > c.y));
    }), '底部导航不能重叠或移出屏幕');
  }
  try {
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
    await page.locator('#lobby[aria-busy=false]').waitFor({state:'attached'});
    if (await page.locator('#modal[open]').count()) assert.equal(await guide.count(), 0);
    await closeBulletin(page);
    await guide.waitFor();
    await layout();
    assert.match(await guide.innerText(), /将手机横过来/);
    assert.equal(await guide.locator('.guidePhone').evaluate(n => getComputedStyle(n).animationName), 'guideRotate');
    assert.equal(await guide.locator('.guideExpand').evaluate(n => getComputedStyle(n).animationName), 'guideExpand');
    assert.equal(await page.getAttribute('html', 'data-screen-request'), null);
    await page.setViewportSize(landscape);
    await guide.locator('strong', {hasText:'横屏就绪'}).waitFor();
    await guide.locator('.guideFull').tap();
    await guide.waitFor({state:'detached'});
    assert.equal(await page.getAttribute('html', 'data-screen-request'), 'full/landscape');
    await page.reload();
    await closeBulletin(page);
    await layout();
    assert.equal(await guide.count(), 0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({width:320,height:568});
    await guide.waitFor();
    await layout();
    assert.equal(await guide.evaluate(n => n.getAnimations({subtree:true}).length), 0);
    await guide.locator('.guideSkip').tap();
    await page.setViewportSize(portrait);
    await page.tap('.enterGame');
    await page.tap('#single');
    assert.equal(await guide.count(), 0);
    assert.equal(await page.getAttribute('html', 'data-screen-request'), null);
    await page.evaluate(() => sessionStorage.setItem('manualRotation', '1'));
    await page.reload();
    await closeBulletin(page);
    await guide.waitFor();
    assert.equal(await guide.locator('.guideFull').isVisible(), false);
    await page.setViewportSize({width:568,height:320});
    await guide.waitFor({state:'detached'});
    await layout();
    await page.tap('.enterGame');
    await page.tap('#single');
    assert.equal(await page.getAttribute('#single', 'aria-pressed'), 'true');
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
