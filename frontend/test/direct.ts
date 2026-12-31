import { parseSignal } from '../src/rtc/signaling';
import { closeBulletin } from './bulletin.ts';
import { installMovement } from './movement';
import { siteEntry } from '../scripts/site';
import { chromium, type Page } from 'playwright-core';
import assert from 'node:assert/strict';

import { smokePlan } from './groups';

const { games, skipRematch } = smokePlan(true);
const browser = await chromium.launch(
  process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH }
    : { channel: process.env.CHROME_CHANNEL || 'chrome' },
);
const errors: string[] = [];
const { TEST_TURN_URL, TEST_TURN_USER, TEST_TURN_PASSWORD } = process.env;
const url = siteEntry.href;
const click = (p: Page, id: string) =>
  p
    .locator('[data-action=' + id + ']:visible')
    .first()
    .click();
async function open(mode: string, host = false) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  p.setDefaultTimeout(9000);
  p.on('pageerror', (e) => {
    if (!errors.length) console.log(e.stack?.slice(0, 350));
    errors.push(e.message);
  });
  p.on('websocket', () => errors.push('unexpected WebSocket'));
  p.on('request', (req) => {
    if (req.url().startsWith('http')) errors.push('external HTTP');
  });
  if (mode === 'solo' && host) await p.addInitScript(() => localStorage.setItem('lx.theme', 'wire'));
  await installMovement(p, host ? 'j' : 'd');
  await p.goto(url);
  await closeBulletin(p);
  await click(p, 'multi');
  await p.locator('.roomStatus', {hasText: '服务器不可用'}).waitFor();
  if (host) {
    await click(p, 'host');
    await p.click('[data-format=' + mode + ']');
    assert.ok(await p.isDisabled('[data-policy=public]'));
    await click(p, 'prepareDirect');
  } else {
    await click(p, 'manual');
    assert.ok(await p.isDisabled('[data-action=online]'));
    await click(p, 'direct');
  }
  assert.ok(await p.isChecked('#useStun'));
  assert.equal(await p.inputValue('#stunGroup'), 'cn');
  await p.uncheck('#useStun');
  if (TEST_TURN_URL) {
    assert.ok(TEST_TURN_USER && TEST_TURN_PASSWORD);
    await p.click('#relayOptions summary');
    await p.check('#useTurn');
    await p.fill('#turnUrls', TEST_TURN_URL);
    await p.fill('#turnUser', TEST_TURN_USER);
    await p.fill('#turnPass', TEST_TURN_PASSWORD);
    await p.check('#relayOnly');
    assert.equal(
      await p.evaluate(
        (secret) => JSON.stringify([localStorage, sessionStorage]).includes(secret),
        TEST_TURN_PASSWORD,
      ),
      false,
    );
    if (mode === 'solo' && host) {
      await p.click('#iceCheck');
      await p.locator('#iceResult', { hasText: '中继可用' }).waitFor();
    }
  } else if (mode === 'solo' && host) {
    await p.click('#iceCheck');
    assert.match(await p.innerText('#iceResult'), /局域网/);
    await p.click('#relayOptions summary');
    await p.check('#useTurn');
    await click(p, 'rtcHost');
    assert.match(await p.innerText('#iceResult'), /TURN 地址/);
    await p.uncheck('#useTurn');
  }
  return p;
}
async function text(p: Page) {
  try {
    await p.waitForSelector('#rtcCopy:enabled');
  } catch (e) {
    console.log(
      await p
        .locator('body')
        .innerText()
        .then((x) => x.slice(-240)),
    );
    throw e;
  }
  return p.inputValue('#rtcOut');
}
async function handshake(a: Page, b: Page) {
  await click(a, 'rtcInvite');
  const offer = await text(a);
  assert.ok(offer.startsWith('#rtc='));
  await b.fill('#rtcOffer', offer);
  await click(b, 'rtcJoin');
  const answer = await text(b);
  if (TEST_TURN_URL) {
    for (const { sdp } of [parseSignal(offer, 'offer'), parseSignal(answer, 'answer')]) {
      assert.ok(sdp.includes(' typ relay') && !/ typ (host|srflx)/.test(sdp));
      assert.ok(!sdp.includes(TEST_TURN_PASSWORD!));
    }
  }
  await a.fill('#rtcAnswer', offer);
  await a.click('#rtcAccept');
  await a.getByText('请粘贴好友返回的完整回执。').waitFor();
  await a.fill('#rtcAnswer', answer);
  await a.click('#rtcAccept');
  await b.waitForSelector('#castPicks');
  await a.waitForSelector('#exchange', { state: 'detached' });
}
try {
  for (const mode of games) {
    console.time('RTC ' + mode);
    const a = await open(mode, true),
      b = await open(mode);
    await click(a, 'rtcHost');
    await handshake(a, b);
    for (const p of [a,b]) {
      await p.locator('.seats .seat').nth(1).waitFor();
      assert.doesNotMatch(await p.innerText('.picker'), /房主/);
      assert.match(await p.innerText('.seat.current small'), /你/);
      assert.equal(await p.innerText('#draftWardrobe'), '属性');
      assert.ok(await p.locator('#modal.picker').evaluate(dialog => {
        const rect = dialog.getBoundingClientRect();
        return Math.abs(rect.width-innerWidth) < 1 && Math.abs(rect.height-innerHeight) < 1;
      }), '直连选角应占满屏幕');
      assert.ok(await p.locator('.picker #chatInput').isVisible());
      assert.equal(await p.locator('.picker #chatInput:focus').count(), 0);
    }
    if (mode === 'duel') {
      assert.equal(await b.locator('.seats .seat').count(), 2);
      assert.equal(await b.locator('[data-action=switchTeam]').count(), 0);
    }
    await b.fill('#chatInput', '朋友开黑');
    await b.press('#chatInput', 'Enter');
    await a.locator('#chatLog').getByText('朋友开黑', { exact: false }).first().waitFor({ state: 'attached' });
    await a.click('[data-pick="0"]');
    await b.click(mode === 'solo' ? '[data-pick="24"]' : '[data-pick="23"]');
    if (mode === 'solo') {
      const c = await open(mode);
      await handshake(a, c);
      await c.click('[data-pick="4"]');
      await click(c,'lockRole');
    }
    await click(a, 'lockRole');
    await click(b, 'lockRole');
    await b.waitForSelector('#game');
    if (mode === 'dispatch') {
      await b.locator('#postalMap').waitFor();
      await b.keyboard.press('m');
      await b.locator('#postalMap').waitFor({ state: 'hidden' });
      await b.keyboard.press('b');
      await b.locator('#store').waitFor();
      await click(b, 'ready');
    }
    if (['bomb', 'tower', 'freight'].includes(mode)) {
      if (mode === 'bomb') {
        await b.click('[data-buy="1"]');
        await b.locator('#balance',{hasText:'300'}).waitFor();
        assert.ok(await a.isDisabled('#refundBuy'));
        await b.click('#refundBuy');
        await b.locator('#balance',{hasText:'850'}).waitFor();
      }
      await click(a, 'ready');
      await click(b, 'ready');
      if (mode === 'bomb') {
        await b.waitForSelector('#store[hidden]', {state:'attached'});
        await b.keyboard.press('b');
        await b.click('[data-buy="1"]');
        await b.locator('#balance',{hasText:'300'}).waitFor();
        await b.click('#refundBuy');
        await b.locator('#balance',{hasText:'850'}).waitFor();
        await b.keyboard.press('b');
      }
    }
    if (mode === 'solo') {
      await a.keyboard.press('F8');
      assert.equal(await a.locator('html[data-black]').count(), 1);
    }
    await b.keyboard.down('d');
    await b.waitForTimeout(mode === 'solo' ? 3700 : 600);
    await b.keyboard.up('d');
    assert.ok(await b.isVisible('#game'));
    assert.ok(await a.isVisible('#game'));
    assert.deepEqual(errors, []);
    if (mode === 'city') {
      await b.locator('#cityHud').waitFor();
      await b.keyboard.down('Tab');
      await b.locator('#liveStats', {hasText:'部署 / 俘获 / 抢回'}).waitFor();
      assert.equal(await b.innerText('#liveExtra'), '目标分');
      await b.keyboard.up('Tab');
    }
    if (mode === 'gift') {
      await b.keyboard.down('Tab');
      await b.locator('#liveStats', { hasText: '拾取 / 送回 / 掉落' }).waitFor();
      assert.equal(await b.innerText('#liveExtra'), '送达分');
      await b.keyboard.up('Tab');
    }
    if (mode === 'solo') {
      await b.keyboard.press('e');
      await b.keyboard.press('q');
      await b.keyboard.press('r');
      await b.waitForTimeout(950);
      await b.keyboard.press('Enter');
      await b.fill('#chatInput', '房主黑屏时转发');
      await b.press('#chatInput', 'Enter');
      await a
        .locator('#chatLog')
        .getByText('房主黑屏时转发', { exact: false })
        .first()
        .waitFor({ state: 'attached' });
      await a.keyboard.press('F8');
      await a.keyboard.down('Tab');
      await a.locator('#liveRows [data-slot="1"] td').first().click({button:'right'});
      await a.keyboard.up('Tab');
      await a.locator('#heroInspect button',{hasText:'本局屏蔽发言'}).click();
      assert.doesNotMatch(await a.textContent('#chatLog') ?? '',/房主黑屏时转发/);
      await b.close();
      await a.keyboard.press('Escape');
      const d = await open(mode);
      await handshakeResume(a, d);
    }
    if (mode === 'duel' && !skipRematch) {
      await a.keyboard.down('j');
      const again = (p: Page) => p.locator('#modal.records[open] [data-action=rematch]');
      await Promise.all([a, b].map(async p => {
        const word = p.locator('.finalCut.struck strong');
        await word.waitFor({ timeout: 135000 });
        assert.match(await word.innerText(), /^(被 )?KO$/);
        assert.ok(await again(p).isHidden());
      }));
      await Promise.all([a,b].map(p => again(p).waitFor({ timeout: 135000 })));
      await a.keyboard.up('j');
      for (const page of [a, b]) {
        for (const medal of ['gold', 'silver']) {
          const card = page.locator('#medal .' + medal);
          const portrait = card.locator('canvas');
          await portrait.waitFor();
          const art = await portrait.boundingBox();
          const name = await card.locator('span').boundingBox();
          assert.ok(art && name && art.width > 0 && art.x + art.width <= name.x, medal + ' 头像与姓名分开显示');
        }
      }
      const scores = await Promise.all([a,b].map(p => p.innerText('#medal .duelSeries b')));
      assert.match(scores[0], /^(1 ∶ 0|0 ∶ 1)$/);
      assert.equal(scores[1], scores[0].split(' ∶ ').reverse().join(' ∶ '));
      await again(b).click();
      await again(a).filter({ hasText: '1 / 2' }).waitFor();
      await again(a).click();
      for (const [index, p] of [a,b].entries()) {
        assert.equal(await p.innerText('.draftDuel b'), scores[index]);
        await click(p,'lockRole');
      }
      for (const [index, p] of [a,b].entries()) {
        await p.locator('#modal').waitFor({ state: 'hidden' });
        assert.equal(await p.innerText('#battleLine .duelSeries b'), scores[index]);
        assert.match(await p.innerText('#battleLine .duelSeries small'), /第 2 局/);
        await p.waitForSelector('#battleLine .playerFace');
        assert.equal(await p.locator('#battleLine .playerFace').count(), 2);
      }
      assert.deepEqual(errors, []);
    }
    console.timeEnd('RTC ' + mode);
    for (const c of browser.contexts()) await c.close();
  }
} finally {
  await browser.close();
}
async function handshakeResume(a: Page, b: Page) {
  // The dialog lists seats at open time. WebRTC can take several seconds to notice a closed tab.
  const deadline = Date.now() + 45000;
  await click(a, 'rtcInvite');
  while (!(await a.locator('#rtcSlot option').count()) && Date.now() < deadline) {
    await a.click('#rtcCancel');
    await a.waitForTimeout(1000);
    await click(a, 'rtcInvite');
  }
  await b.fill('#rtcOffer', await text(a));
  await click(b, 'rtcJoin');
  await a.fill('#rtcAnswer', await text(b));
  await a.click('#rtcAccept');
  await b.waitForSelector('#game');
}
