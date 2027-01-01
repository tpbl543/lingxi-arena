import assert from 'node:assert/strict';
import { build } from 'esbuild';
import type { Browser, Page } from 'playwright-core';
import { allModes } from '../../shared/modes';
import { closeBulletin } from './bulletin';

declare global {
  interface Window {
    cityFixture: typeof import('./city-hud-fixture');
  }
}

// Reuse the release controls in an isolated page with deterministic battle input.
async function checkCapture(page: Page) {
  const controls = await page.locator('#cityHud, #interact').evaluateAll(nodes => nodes.map(n => n.outerHTML).join(''));
  const { outputFiles } = await build({
    entryPoints: ['frontend/test/city-hud-fixture.ts'], bundle: true, write: false,
    format: 'iife', globalName: 'cityFixture', outdir: 'dist',
  });
  await page.goto('about:blank');
  await page.setContent(controls);
  await page.addStyleTag({ content: outputFiles.find(f => f.path.endsWith('.css'))!.text });
  await page.addScriptTag({ content: outputFiles.find(f => f.path.endsWith('.js'))!.text });
  const advance = (frames: number, held = true, spectator = false) =>
    page.evaluate(args => {
      window.cityFixture.advance(args.frames, args.held, args.spectator);
    }, { frames, held, spectator });
  const bar = page.locator('#cityProgress');
  await advance(0, false);
  assert.match(await page.innerText('#cityHold'), /击停即解除/);
  assert.ok(await bar.isHidden());
  await page.evaluate(() => window.cityFixture.disableTower());
  await advance(0, false);
  assert.match(await page.innerText('#cityHold'), /长按夺塔/);
  assert.match(await page.innerText('#interact'), /夺塔/);
  await advance(90);
  assert.ok(await bar.isVisible());
  assert.match(await page.innerText('#cityHold'), /夺塔中/);
  assert.ok(await bar.evaluate(el => el instanceof HTMLProgressElement && Math.abs(el.position - 0.5) < 1e-8));
  await advance(0, true, true);
  assert.ok(await bar.isHidden());
  await advance(1, false);
  assert.equal(await bar.evaluate(el => (el as HTMLProgressElement).value), 0);
  await advance(180);
  assert.ok(await bar.isHidden());
  assert.equal(await page.innerText('#interact'), '放下');
}

export async function checkCityLobby(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(12000);
  const picture = async (name: string) => {
    if (process.env.CITY_SHOTS) await page.screenshot({ path: process.env.CITY_SHOTS + '/' + name + '.png' });
  };
  try {
    await page.goto(url);
    await closeBulletin(page);
    await page.click('#lobby [data-action=help]');
    const guide = page.locator('#settingsPanel.playerHelp');
    assert.equal(await guide.locator('nav [data-guide]').count(), 11);
    for (const mode of ['freight', 'tower', 'bomb', 'duel', 'solo', 'gift', 'spy', 'dispatch', 'city']) {
      await guide.locator('[data-guide=' + mode + ']').click();
      const article = guide.locator('.modeBook article:visible');
      assert.equal(await article.count(), 1);
      assert.equal(await article.getAttribute('id'), 'guide-' + mode);
      assert.ok((await article.locator('h4').count()) >= 3);
    }
    await picture('mode-help');
    await guide.locator('#guide-city .cityMap svg').waitFor();
    assert.equal(await guide.locator('#guide-city a').count(), 0);
    assert.equal(await guide.locator('[data-guide=city]').getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    await page.locator('#settingsPanel').waitFor({state:'hidden'});
    await page.click('[data-action=single]');
    const modeGuide = page.getByRole('button', { name: '玩法说明' });
    for (const mode of allModes) {
      await page.click('[data-format=' + mode + ']');
      const map = page.locator('#mapPick');
      assert.equal(await map.isDisabled(), ['city', 'dispatch', 'gift'].includes(mode));
      if (mode === 'tower') {
        await map.click();
        await page.click('[data-map="1"]');
      }
      const selection = await map.innerText();
      await modeGuide.click();
      await guide.locator('#guide-' + mode).waitFor();
      assert.equal(await guide.locator('[aria-pressed=true]').getAttribute('data-guide'), mode);
      if (mode === 'dispatch') {
        assert.match(await guide.locator('#guide-dispatch').innerText(), /同号门.*传件.*退件与截获.*超时.*拖动视野/s);
        await picture('post-help');
      }
      await page.locator('[data-action=closeSettings]').click();
      assert.equal(await map.innerText(), selection);
      await page.click('[data-action=previous]');
    }
    await page.click('[data-format=city]');
    assert.match(await page.innerText('#mapPick'),/潮汐双港/);
    await modeGuide.click();
    await guide.locator('#guide-city .cityMap svg').waitFor();
    assert.equal(await guide.locator('[data-guide=city]').getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    await page.locator('#pickSkin .pickLabel').waitFor();
    await page.getByRole('radio', {name:'5v5'}).click();
    assert.match(await page.innerText('#modePeople'),/9 AI/);
    await picture('selection');
    await page.click('[data-action=start]');
    await page.locator('#cityHud').waitFor();
    await page.locator('#cityHud button:enabled').waitFor();
    await page.keyboard.press('f');
    await page.locator('#cityHud span',{hasText:'放下'}).waitFor();
    await picture('carrying');
    await page.keyboard.press('f');
    await page.locator('#cityHud span',{hasText:'搬塔'}).waitFor();
    await page.keyboard.press('Escape');
    await page.click('#pauseMenu [data-action=settings]');
    await page.click('#themeToggle');
    await page.click('[data-action=closeSettings]');
    await page.click('#pauseMenu [data-action=resume]');
    await page.keyboard.press('F8');
    assert.ok(await page.locator('html[data-black]').count());
    await page.keyboard.press('F8');
    assert.equal(await page.locator('html[data-black]').count(),0);
    assert.deepEqual([...errors], []);
  } finally { await page.close(); }
  const post = await browser.newPage({ viewport: { width: 1360, height: 820 } });
  try {
    post.on('pageerror', e => errors.push(e.message));
    post.setDefaultTimeout(12000);
    await post.addInitScript(() => localStorage.setItem('lx.theme', 'wire'));
    await post.goto(url);
    await closeBulletin(post);
    await post.click('[data-action=single]');
    assert.equal(await post.locator('#formats [data-format]').first().getAttribute('data-format'), 'dispatch');
    await post.click('[data-format=dispatch]');
    assert.match(await post.innerText('#mapPick'), /零点邮区/);
    await post.click('[data-action=modeGuide]');
    await post.locator('html[data-wire] #guide-dispatch').waitFor();
    await post.keyboard.press('Escape');
    await post.click('[data-action=start]');
    await post.locator('html[data-wire] #postalMap').waitFor();
    assert.equal(await post.locator('#postalMap canvas').count(), 2);
    await post.keyboard.press('m');
    await post.keyboard.down('Backquote');
    await post.locator('html[data-observe]').waitFor({ state: 'attached' });
    await post.keyboard.up('Backquote');
    await post.keyboard.press('F8');
    await post.locator('html[data-black]').waitFor({ state: 'attached' });
    await post.keyboard.press('F8');
    await post.locator('#postal').waitFor();
    assert.equal(await post.locator('html[data-black], html[data-observe]').count(), 0);
    assert.deepEqual([...errors], []);
  } finally { await post.close(); }
  const mobile=await browser.newPage({viewport:{width:844,height:390},hasTouch:true});
  try {
    mobile.on('pageerror',e=>errors.push(e.message));
    mobile.setDefaultTimeout(12000);
    await mobile.addInitScript(origin => {
      if (location.origin === origin) localStorage.setItem('lx.theme', 'wire');
    }, new URL(url).origin);
    await mobile.goto(url);
    await closeBulletin(mobile);
    await mobile.tap('[data-action=single]');
    await mobile.tap('[data-format=dispatch]');
    for (const [width,height] of [[568,320],[844,390]]) {
      await mobile.setViewportSize({width,height});
      assert.ok(await mobile.locator('.mapActions').evaluate(row => {
        const [map, guide] = Array.from(row.children, child => child.getBoundingClientRect());
        return map.right <= guide.left && guide.right <= innerWidth && guide.bottom <= innerHeight &&
          Math.abs(map.top - guide.top) < 3 && row.parentElement!.scrollWidth <= row.parentElement!.clientWidth + 1;
      }), '地图与玩法说明在横屏下应并排显示 ' + width);
      if (process.env.CITY_SHOTS) await mobile.screenshot({path:process.env.CITY_SHOTS+'/guide-'+width+'.png'});
    }
    await mobile.tap('[data-action=modeGuide]');
    await mobile.locator('#guide-dispatch').waitFor();
    assert.match(await mobile.innerText('#guide-dispatch'), /「穿门」.*「拒收」.*左摇杆/s);
    await mobile.tap('[data-action=closeSettings]');
    await mobile.tap('[data-action=previous]');
    await mobile.tap('[data-format=city]');
    await mobile.tap('[data-power="6"]');
    await mobile.tap('[data-action=start]');
    await mobile.locator('#interact').waitFor();
    await mobile.tap('#interact');
    await mobile.locator('#interact',{hasText:'放下'}).waitFor();
    for(const key of ['q','e','r','t'])assert.ok(await mobile.isVisible('#pad [data-input='+key+']'));
    const ultimate = mobile.locator('#pad [data-input=r]');
    assert.equal(await ultimate.textContent(), '大招\n虚空\n漩涡');
    assert.ok(await ultimate.evaluate(el => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth));
    assert.match(await mobile.innerText('#pad [data-input=t]'), /觉醒\s*\d+%/);
    if(process.env.CITY_SHOTS)await mobile.screenshot({path:process.env.CITY_SHOTS+'/touch.png'});
    await mobile.tap('#interact');
    await mobile.locator('#interact',{hasText:'搬塔'}).waitFor();
    await checkCapture(mobile);
    assert.deepEqual([...errors], []);
  } finally {await mobile.close()}

}
