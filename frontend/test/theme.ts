import assert from 'node:assert/strict';
import type { Browser, Page } from 'playwright-core';
import { defaultKeyboard } from '../../shared/controls';
import { closeBulletin } from './bulletin.ts';

async function checkSelection(page: Page, expected: 'theme3D' | 'theme2D' | 'themeToggle') {
  const controls = await page.locator('#theme3D, #theme2D, #themeToggle').evaluateAll((buttons) =>
    buttons.map((button) => [button.id, button.getAttribute('aria-pressed')]).sort(),
  );
  assert.deepEqual(controls, ['theme2D', 'theme3D', 'themeToggle'].map((id) => [id, String(id === expected)]));
}

// Sample the composited page (including the native dialog), never just the field canvas.
async function pixels(page: Page, radius = 0, cx?: number, cy?: number) {
  const png = await page.screenshot();
  return page.evaluate(
    async ({ src, radius, cx, cy }) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(image, 0, 0);
      const data = ctx.getImageData(0, 0, image.width, image.height).data;
      let total = 0;
      let lit = 0,
        inside = 0,
        outside = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i],
          g = data[i + 1],
          b = data[i + 2];
        total += r;
        if (r || g || b) lit++;
        if (r === g && g === b) continue;
        const px = i / 4;
        if (
          radius &&
          Math.hypot((px % image.width) - (cx ?? image.width / 2), Math.floor(px / image.width) - (cy ?? image.height / 2)) <=
            radius + 2
        )
          inside++;
        else outside++;
      }
      return { lit, inside, outside, brightness: total * 4 / data.length };
    },
    { src: 'data:image/png;base64,' + png.toString('base64'), radius, cx, cy },
  );
}

export async function checkTheme(browser: Browser, url: string, loginUrl?: string) {
  const page = await browser.newPage({ viewport: { width: 1120, height: 720 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(6000);
  const click = (id: string) =>
    page
      .locator('[data-action=' + id + ']:visible')
      .first()
      .click();
  const flag = (name: string) => page.locator('html').evaluate((el, n) => el.hasAttribute('data-' + n), name);
  const mono = async () => {
    const { lit, outside } = await pixels(page);
    assert.ok(lit > 1000);
    assert.equal(outside, 0);
  };
  const lens = async (key: string, radius: number, cx = 560, cy = 360) => {
    await page.mouse.move(cx, cy);
    await page.keyboard.down(key);
    assert.equal(
      await page.locator('html').evaluate((el) => el.style.getPropertyValue('--lens-size')),
      radius + 'px',
    );
    const { inside, outside } = await pixels(page, radius, cx, cy);
    assert.ok(inside > 1000);
    assert.equal(outside, 0);
    await page.keyboard.up(key);
    await mono();
  };
  await page.goto(url);
  await closeBulletin(page);
  await click('settings');
  const checkBlackout = async (mode: 'theme3D' | 'theme2D') => {
    await page.keyboard.press('Backquote');
    assert.ok(!(await flag('observe')));
    await page.keyboard.down('F8');
    await page.keyboard.down('F8');
    await page.keyboard.up('F8');
    assert.ok(await flag('black'));
    assert.equal((await pixels(page)).lit, 0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('F8');
    assert.ok(!(await flag('black')));
    await checkSelection(page, mode);
    assert.ok((await pixels(page)).lit > 1000);
  };
  await checkSelection(page, 'theme3D');
  await checkBlackout('theme3D');
  assert.ok(await page.isVisible('#panHint'));
  assert.match(await page.innerText('#panHint'), /鼠标中键/);
  assert.ok(await page.isHidden('#themeRadius'));
  const backgrounds = await page.locator('#battleModes button').evaluateAll(
    buttons => buttons.map(button => getComputedStyle(button).backgroundColor),
  );
  assert.notEqual(backgrounds[0], backgrounds[1]);
  await page.click('#theme2D');
  await checkSelection(page, 'theme2D');
  await checkBlackout('theme2D');
  assert.ok(await page.isHidden('#panHint'));
  assert.ok(await page.isHidden('#wireTone'));
  await page.click('#themeToggle');
  await checkSelection(page, 'themeToggle');
  await mono();
  const dark = await pixels(page);
  assert.ok(dark.brightness > 15 && dark.brightness < 110);
  await page.click('#wireTone');
  assert.ok(await flag('wire-light'));
  const light = await pixels(page);
  assert.equal(light.outside, 0);
  assert.ok(light.brightness > 145);
  assert.equal(await page.locator('#themeToggle').innerText(), '黑白线稿');
  assert.equal(await page.locator('#modal').evaluate((el) => getComputedStyle(el).opacity), '1');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#lobby').evaluate((el) => getComputedStyle(el).opacity), '1');
  assert.equal(await page.locator('#accountBtn').innerText(), '注册 / 登录');
  const mode = await page.locator('#formats [data-format=city]').boundingBox();
  assert.ok(mode);
  await lens('Backquote', 110, mode.x + mode.width / 2, mode.y + mode.height / 2);
  await click('help');
  await click('handbook');
  const print = page.locator('#closet[open] .wardPrint');
  assert.equal(await page.locator('#closet select').count(), 0);
  await print.evaluate((image: HTMLImageElement) => image.decode());
  await mono();
  assert.match(await print.evaluate(el => getComputedStyle(el).filter), /inkContours/);
  assert.match(await page.locator('#tierSelect img').first().evaluate(el => getComputedStyle(el).filter), /inkContours/);
  const box = await print.boundingBox();
  assert.ok(box);
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.mouse.move(cx, cy);
  await page.keyboard.down('Backquote');
  await page.waitForFunction(() => !!document.querySelector('.wardPrint')?.getAttribute('style')?.includes('portraitLens'));
  const revealed = await pixels(page, 110, cx, cy);
  assert.ok(revealed.inside > 2000);
  assert.equal(revealed.outside, 0);
  await page.keyboard.up('Backquote');
  await mono();
  await page.click('#closet [data-move="2"]');
  await page.locator('.spellStage canvas').waitFor();
  await mono();
  await page.click('#closet [data-section=mastery]');
  await page.locator('.masteryArt .portraitArt').waitFor();
  await mono();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click('settings');
  await page.keyboard.down('Backquote');
  // Moving between controls and replacing the modal both fire descendant blur/leave.
  await page.hover('#themeRadius');
  await page.focus('#themeRadius');
  await page.hover('#themeToggle');
  assert.ok(await flag('observe'));
  await page.keyboard.press('Escape');
  await page.locator('#modal').waitFor({ state: 'hidden' });
  await click('settings');
  await page.mouse.move(560, 360);
  assert.ok(await flag('observe'));
  const preview = await pixels(page, 110);
  assert.ok(preview.lit > 1000);
  assert.equal(preview.outside, 0);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.ok(!(await flag('observe')));
  await page.keyboard.up('Backquote');
  await page.keyboard.down('Backquote');
  await page.click('#settingsPanel [data-action=bindings]');
  const rows = page.locator('.bindingRow');
  assert.deepEqual((await rows.evaluateAll(nodes => nodes.slice(-2).map(n => n.getAttribute('data-action-key')))), ['lens', 'blackout']);
  await page.click('[data-bind="lens"][data-index="0"]');
  await page.keyboard.up('Backquote');
  assert.ok(!(await flag('observe')), '录入新键时也要响应原观察键松开');
  await page.keyboard.press('Backslash');
  await page.click('[data-add="lens"]');
  await page.keyboard.press('k');
  await page.click('[data-add="blackout"]');
  await page.keyboard.press('F4');
  assert.ok(!(await flag('black')));
  await page.click('#saveKeys');
  await page.keyboard.down('k');
  await page.keyboard.down('Backslash');
  await page.keyboard.up('k');
  assert.ok(await flag('observe'));
  await page.keyboard.up('Backslash');
  assert.ok(!(await flag('observe')));
  await page.keyboard.press('F4');
  assert.ok(await flag('black'));
  await page.keyboard.press('F4');
  assert.ok(!(await flag('black')));
  await page.press('#themeRadius', 'End');
  await page.reload();
  await page.waitForSelector('#wireUI', { state: 'attached' });
  assert.ok(await flag('wire-light'));
  await page.waitForSelector('#lobby[aria-busy=false]');
  assert.equal(await page.locator('#modal.bulletin[open]').count(), 0);
  await click('notice');
  await page.locator('#notificationPane h3', { hasText: /双旦更新|版本更新/ }).waitFor();
  await lens('Backslash', 200);
  await page.keyboard.press('Escape');
  await page.locator('#modal').waitFor({ state: 'hidden' });
  await mono();
  await click('notice');
  await page.locator('.noticeTab', { hasText:'更新日志' }).click();
  await page.locator('.releaseLog li').first().waitFor();
  await mono();
  await lens('Backslash', 200);
  await page.keyboard.press('Escape');
  await page.locator('#modal').waitFor({ state: 'hidden' });
  await page.keyboard.down('Backslash');
  await click('single');
  await page.click('[data-format=duel]');
  assert.ok(await flag('observe'));
  await page.keyboard.up('Backslash');
  await mono();
  await click('maps');
  await mono();
  await page.click('[data-map="1"]');
  await page.locator('[data-power="24"]').click({ button: 'right' });
  await page.locator('#heroInspect[open] .heroName').waitFor();
  for (const selector of ['#splash canvas', '#heroInspect canvas', '.portrait canvas'])
    assert.match(await page.locator(selector).first().evaluate(el => getComputedStyle(el).filter), /inkContours/);
  await mono();
  await lens('Backslash', 200);
  await page.keyboard.press('Escape');
  await page.locator('#heroInspect').waitFor({state:'hidden'});
  await page.click('[data-power="24"]');
  assert.equal(await page.textContent('#signature'), '君临百兽');
  await mono();
  await click('start');
  await page.waitForSelector('#game');
  assert.equal(await page.innerText('#battleLine .duelSeries b'), '0 ∶ 0');
  assert.match(await page.innerText('#battleLine .duelSeries small'), /第 1 局/);
  await click('suggestions');
  await page.locator('#modal[open] [data-action=resume]').first().waitFor();
  await mono();
  await page.keyboard.press('Escape');
  await page.locator('#modal').waitFor({ state: 'hidden' });
  assert.ok(await page.isVisible('#game'));
  assert.equal(await page.isVisible('#storyHud'), false);
  await page.waitForTimeout(3300);
  await page.keyboard.press('q');
  await page.keyboard.press('e');
  await page.keyboard.down('r');
  await mono();
  await page.keyboard.up('r');
  await page.waitForTimeout(650);
  await mono();
  await lens('Backslash', 200);
  await page.keyboard.down('Backslash');
  await page.keyboard.press('F8');
  assert.ok(await flag('black'));
  assert.ok(!(await flag('observe')));
  const field = () => page.locator('#field').evaluate((el) => (el as HTMLCanvasElement).toDataURL());
  const frozen = await field();
  await page.keyboard.up('Backslash');
  await page.keyboard.press('Escape');
  await page.mouse.click(560, 360);
  await page.waitForTimeout(200);
  assert.equal(await pixels(page).then((p) => p.lit), 0);
  assert.ok(frozen === (await field()));
  await page.keyboard.press('F8');
  await mono();
  assert.ok(!(await page.isVisible('#modal')));
  await page.keyboard.press('Escape');
  await click('settings');
  await page.keyboard.press('Escape');
  await click('home');
  await click('single');
  await page.click('[data-format=tower]');
  await click('start');
  await page.waitForSelector('#store:not([hidden])');
  await page.waitForSelector('#store [data-buy] svg path', { state: 'attached' });
  assert.ok(await page.locator('#refundBuy').isHidden());
  assert.ok(await page.locator('#confirmBuy').isHidden());
  assert.match(await page.locator('#game').evaluate(el => getComputedStyle(el, '::before').backdropFilter), /blur/);
  await page.click('[data-buy="2"]');
  const undo = page.locator('.gearTile:has([data-buy="2"]) #refundBuy:enabled');
  await undo.waitFor();
  assert.match(await undo.innerText(), /撤回.*420/s);
  assert.ok(await undo.evaluate(button => {
    const box = button.getBoundingClientRect(), tile = button.parentElement!.getBoundingClientRect();
    return Math.abs(tile.right - box.right) < 6 && Math.abs(tile.top - box.top) < 6;
  }));
  await undo.click();
  await page.locator('#balance', { hasText: '500' }).waitFor();
  assert.ok(await page.locator('#refundBuy').isHidden());
  assert.equal(await page.locator('#store').evaluate((el) => getComputedStyle(el).opacity), '1');
  await mono();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await click('settings');
  await page.click('#themeToggle');
  await checkSelection(page, 'theme2D');
  assert.ok(!(await flag('wire')));
  assert.ok(!(await flag('wire-light')));
  assert.equal(await page.locator('#wireUI').count(), 0);
  assert.ok((await pixels(page)).outside > 1000);
  if (loginUrl) {
    await page.addInitScript(() => localStorage.setItem('lx.theme', 'wire'));
    await page.goto(loginUrl);
    await closeBulletin(page);
    await page.click('#accountBtn');
    await page.click('#accountTabs [data-action=login]');
    assert.equal(await page.locator('#modal').evaluate((el) => getComputedStyle(el).opacity), '1');
    assert.equal(await page.locator('label[for=gamePass]').innerText(), '游戏密码');
    await page.fill('#gameName', '无色');
    await page.focus('#gamePass');
    await page.keyboard.type('test`pass');
    assert.equal(await page.inputValue('#gamePass'), 'test`pass');
    assert.ok(!(await flag('observe')));
    await mono();
    await page.keyboard.press('F8');
    assert.equal((await pixels(page)).lit, 0);
    await page.keyboard.press('F8');
    await mono();
    assert.equal(await page.inputValue('#gameName'), '无色');
  }
  assert.deepEqual(errors, []);
  await page.close();

  const touch = await browser.newPage({ hasTouch: true, viewport: { width: 844, height: 390 } });
  await touch.addInitScript(() => localStorage.setItem('lx.theme', 'wire'));
  await touch.goto(url);
  await closeBulletin(touch);
  await touch.locator('[data-action=settings]:visible').first().click();
  await checkSelection(touch, 'themeToggle');
  assert.equal(await touch.locator('#themeMode, #themeRadius, #wireUI').count(), 0);
  assert.equal(await touch.evaluate(() => localStorage.getItem('lx.theme')), 'wire');
  await touch.tap('#wireTone');
  assert.ok(await touch.locator('html[data-wire-light]').count());
  await touch.tap('#theme2D');
  await checkSelection(touch, 'theme2D');
  assert.equal(await touch.locator('html[data-wire], html[data-wire-light]').count(), 0);
  await touch.tap('#theme3D');
  await checkSelection(touch, 'theme3D');
  await touch.tap('#themeToggle');
  await checkSelection(touch, 'themeToggle');
  assert.equal(await touch.locator('#wireUI').count(), 0);
  await touch.tap('#settingsPanel [data-action=bindings]');
  await touch.press('#padSize', 'Home');
  await touch.tap('#discardPads');
  await touch.tap('#settingsPanel [data-action=bindings]');
  assert.equal(await touch.inputValue('#padSize'),'100');
  await touch.press('#padSize','Home');
  const center=await touch.locator('[data-pad=move]').boundingBox();
  assert.ok(center);
  const x=center.x+center.width/2, y=center.y+center.height/2;
  const drag=await touch.context().newCDPSession(touch);
  // Set the handle down before lifting. A one-frame fling can swallow the next tap in Chrome.
  await drag.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y - 2 }] });
  for (const dx of [20, 45, 65, 70]) {
    await touch.waitForTimeout(32);
    await drag.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y - 2 }] });
  }
  await touch.waitForTimeout(120);
  await drag.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await drag.detach();
  await touch.tap('#savePads');
  await touch.tap('#settingsPanel [data-action=bindings]');
  assert.equal(await touch.inputValue('#padSize'),'75');
  const moved=await touch.locator('[data-pad=move]').boundingBox();
  assert.ok(moved && moved.x>center.x+55);
  await touch.tap('[data-pad=attack]');
  assert.equal(await touch.inputValue('#padSize'),'100');
  await touch.tap('#resetPads');
  await touch.tap('#savePads');
  assert.deepEqual(await touch.evaluate(() => JSON.parse(localStorage.getItem('lx.controls.touch')!).layout),{});
  await touch.close();
}

export async function checkWireCarrier(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.setDefaultTimeout(7000);
  try {
    // This tutorial route uses two right-click destinations.
    const controls = defaultKeyboard('pointer');
    await page.addInitScript(value => {
      localStorage.setItem('lx.theme', 'wire');
      localStorage.setItem('lx.controls.keyboard', JSON.stringify(value));
    }, controls);
    await page.goto(url);
    await closeBulletin(page);
    await page.click('[data-action=tutorialPracticeStart]');
    await page.click('[data-action=courseSkip]');
    await page.click('[data-chapter=bomb]');
    await page.locator('#tutorialCoach strong', { hasText:'接手炸药包' }).waitFor();
    const field = page.locator('#field');
    await field.evaluate((node: HTMLCanvasElement) => {
      const c = node.getContext('2d')!;
      const paint = c.fillText.bind(c);
      c.fillText = (text, x, y, width) => {
        if (x === 72 && y === 35) node.dataset.bag = text;
        if (x === 176 && y === 35) node.dataset.task = text;
        paint(text, x, y, width);
      };
    });
    const status = (value: string) => page.locator('#field[data-bag="' + value + '"]').waitFor();
    await status('未带包');
    await field.click({button:'right', position:{ x: 920, y: 360 }});
    await status('已带包');
    if (process.env.WIRE_PREVIEW) await page.screenshot({path:process.env.WIRE_PREVIEW + '/wire-bag.png'});
    await field.click({button:'right', position:{ x: 830, y: 360 }});
    await page.locator('#field[data-task="按住 F 安放"]').waitFor();
    await page.keyboard.down('f');
    await status('A 点已安放');
    await page.keyboard.up('f');
    assert.equal((await pixels(page)).outside, 0);
  } finally {
    await page.close();
  }
}

export async function checkWireStore(page: Page) {
  await page.click('.frontDock [data-action=festival]');
  await page.click('[data-tab=skin]');
  const art = page.locator('.productStage img');
  await art.evaluate((image: HTMLImageElement) => image.decode());
  assert.equal((await pixels(page)).outside, 0);
  assert.match(await art.evaluate(el => getComputedStyle(el).filter), /inkContours/);
  const bounds = await art.boundingBox();
  assert.ok(bounds);
  const shopX = bounds.x + bounds.width / 2, shopY = bounds.y + bounds.height / 2;
  await page.mouse.move(shopX, shopY);
  await page.keyboard.down('Backquote');
  await page.waitForFunction(() => !!document.querySelector('.productStage img')?.getAttribute('style')?.includes('portraitLens'));
  const underLens = await pixels(page, 110, shopX, shopY);
  assert.ok(underLens.inside > 2000);
  assert.equal(underLens.outside, 0);
  await page.keyboard.up('Backquote');
  assert.equal(await page.locator('[id^=portraitLens]').count(), 0);
  await page.keyboard.press('Escape');
}
