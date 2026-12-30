import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import type { Mode } from '../../shared/protocol';

declare global {
  interface Window {
    lineup: typeof import('./lineup-fixture');
  }
}
const bundle = await build({
  entryPoints: ['frontend/test/lineup-fixture.ts'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'lineup',
  outdir: 'dist',
  loader: { '.ttf': 'dataurl' },
  define: { 'import.meta.env': JSON.stringify({ DEV: false, ARENA_BACKEND: '', ARENA_WORKER_ORIGIN: '', ARENA_CREDENTIAL_ORIGIN: '' }) },
});
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.CHROME_CHANNEL || 'chrome' },
);
try {
  const page = await browser.newPage({ reducedMotion: 'reduce' });
  await page.route('http://localhost/**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><meta charset="utf-8"><div id="game"><div id="battleLine"></div><div id="matchIntro" hidden></div></div>',
    }),
  );
  await page.goto('http://localhost/');
  await page.addStyleTag({ content: bundle.outputFiles.find((f) => f.path.endsWith('.css'))!.text });
  await page.addScriptTag({ content: bundle.outputFiles.find((f) => f.path.endsWith('.js'))!.text });
  const layouts: [Mode, number][] = [
    ['tower', 5],
    ['bomb', 3],
    ['solo', 3],
    ['duel', 2],
    ['spy', 5],
    ['spy', 10],
    ['freight', 5],
    ['gift', 4],
    ['city', 3],
    ['city', 5],
  ];
  for (const [width, height] of [
    [1440, 900],
    [844, 390],
    [390, 844],
    [568, 320],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [mode, size] of layouts)
      for (const wire of [false, true]) {
        try {
          await page.evaluate(({ mode, size, wire }) => window.lineup.intro(mode, size, wire), {
            mode,
            size,
            wire,
          });
          if (process.env.LINEUP_PREVIEW)
            await page.screenshot({
              path: process.env.LINEUP_PREVIEW + '-' + mode + '-' + size + '-' + width + '-' + wire + '.png',
            });
        } catch (cause) {
          throw Error([width, height, mode, size, wire].join(' '), { cause });
        }
      }
  }
  await page.evaluate(() => window.lineup.victory());
  assert.equal(await page.locator('.victorySeal').count(), 0);
  assert.ok(await page.locator('.resultActions').isVisible());
  assert.equal(await page.locator('.mvpBadge, .rankDelta, .standingsEntry').evaluateAll(elements =>
    elements.every(el => getComputedStyle(el).animationName === 'none')), true);
  await page.evaluate(() => document.querySelector('dialog')!.remove());
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => window.lineup.animatedIntro(.1));
  assert.ok(await page.locator('#matchIntro').isHidden());
  assert.equal(await page.locator('#battleLine .playerFace').count(), 2);
  await page.evaluate(() => window.lineup.animatedIntro());
  assert.equal(await page.locator('#matchIntro .starArrival').count(), 1);
  const debut = page.locator('#matchIntro .debut');
  assert.equal(await debut.evaluate((e) => getComputedStyle(e).animationName), 'masterEntry');
  assert.equal(await debut.locator('canvas').evaluate((e) => getComputedStyle(e).animationName), 'starEntry');
  await page.locator('#matchIntro').waitFor({ state:'hidden', timeout:4000 });

  for (const [width, height] of [[1440, 900], [844, 390], [390, 844], [320, 568]]) {
    await page.setViewportSize({width, height});
    await page.evaluate(() => {
      document.documentElement.toggleAttribute('data-wire', innerWidth === 844 || innerWidth === 320);
      window.lineup.victory();
    });
    const word = page.locator('.victoryWord');
    assert.equal(await word.innerText(), 'Victory');
    const position = (t: number) => word.evaluate((el, ms) => {
      const rise = el.getAnimations()[0];
      rise.pause();
      rise.currentTime = ms;
      const box = el.getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    }, t);
    for (const time of [0, 1999]) {
      const [x, y] = await position(time);
      assert.ok(Math.abs(y - height / 2) < 1 && Math.abs(x - width / 2) < 1);
      assert.ok(await page.locator('.resultActions').isHidden());
    }
    if (process.env.LINEUP_PREVIEW)
      await page.screenshot({ path: process.env.LINEUP_PREVIEW + '-victory-' + width + '.png' });
    const [, midY] = await position(2260);
    assert.ok(midY < height / 2 && midY > height * .1);
    await word.evaluate((el) => el.getAnimations()[0].finish());
    await page.locator('.resultActions').waitFor();
    assert.equal(await page.locator('.victorySeal').count(), 0);
    assert.ok((await word.boundingBox())!.y < height * .1);
    const medals = page.locator('#medal .mvpBadge');
    assert.deepEqual(await medals.evaluateAll(nodes => nodes.map(el =>
      [el.getAttribute('data-medal'), getComputedStyle(el).animationName])),
    [['gold','mvpMedalEnter'], ['silver','mvpMedalEnter']]);
    assert.equal(await page.locator('#medal .mvpSelf').count(), 1);
    const rows = page.locator('.matchStandings .standingsEntry');
    const delays = await rows.evaluateAll(nodes => nodes.map(el => {
      const style = getComputedStyle(el);
      return style.animationName === 'standingsArrival' ? parseFloat(style.animationDelay) : 0;
    }));
    assert.equal(delays.length, 8);
    assert.ok(delays.every((t, i) => t > (i ? delays[i - 1] : .36)));
    assert.match(await rows.first().textContent() ?? '', /^#1/);
    assert.ok(await page.locator('dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1), '结算页超宽 ' + width);
    if (process.env.RESULT_PREVIEW) {
      for (const ms of [610, 1650]) {
        await page.evaluate(time => {
          for (const animation of document.querySelector('dialog')!.getAnimations({ subtree: true })) {
            animation.pause();
            animation.currentTime = time;
          }
        }, ms);
        await page.screenshot({path: process.env.RESULT_PREVIEW + '-' + width + '-' + ms + '.png'});
      }
    }
    await page.evaluate(() => document.querySelector('dialog')!.remove());
  }
  for (const width of [320, 1280]) {
    await page.setViewportSize({width, height: 568});
    await page.evaluate(() => window.lineup.victory(true));
    await page.locator('.victoryFinisher').filter({hasText:'大招终结'}).waitFor();
    assert.ok(await page.locator('.victoryFinisher').evaluate(el => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }));
    await page.evaluate(() => document.querySelector('dialog')!.remove());
  }
  for (const basic of [false, true]) {
    const frame = (ms: number, reduced = false) =>
      page.evaluate(args => window.lineup.finishFrame(args.ms, args.basic, args.reduced), { ms, basic, reduced });
    assert.notEqual(await frame(50), await frame(210));
    assert.notEqual(await frame(650), await frame(1120));
    assert.equal(await frame(50, true), await frame(650, true));
  }
  console.log('Lineup, end-of-match finishers and desktop/phone layouts OK');
} finally {
  await browser.close();
}
