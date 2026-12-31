import { bindMovement } from './movement';
import { isProbe } from '../../shared/protocol.ts';
import { closeBulletin } from './bulletin';
import type { Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { startSite } from './site';
import { Receiver } from '../../shared/lockstep/receiver';
import { isWorldFrame } from '../../shared/snapshot';
import { projectGround } from '../src/render/projection';

const site = await startSite();
const { browser, url } = site;
const errors: string[] = [];
const click = (p: Page, a: string) =>
  p
    .locator('[data-action=' + a + ']:visible')
    .first()
    .click();
async function open(address: string, mobile = false) {
  const page = await browser.newPage(mobile
    ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }
    : { viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(18000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(address);
  if (!new URL(address).hash) await closeBulletin(page);
  await page.locator('#lobby').waitFor();
  await page.locator('#formats').waitFor();
  assert.equal(await page.locator('#powers').isVisible(), false);
  return page;
}
async function assisted(draftsOnly: boolean) {
  // Two clients should find each other even when the backend is idle and AI seats remain.
  const group = await Promise.all([open(url+'?debug=1'), open(url+'?debug=1')]);
  await Promise.all(group.map(async (page,i) => {
    await page.evaluate(() => localStorage.setItem('lx.stun','0'));
    await click(page,'accounts');
    await page.fill('#gameName','casual' + i);
    await page.fill('#gamePass','smoke-' + Date.now());
    await page.click('#accountForm [type=submit]');
    await page.locator('#recoveryCode').waitFor();
    await page.locator('#modal [data-action=back]').last().click();
    await click(page,'casual');
    await page.click('[data-format=solo]');
    const consent = page.getByRole('checkbox',{name:'允许创建/加入 RTC 直连房间'});
    assert.equal(await consent.isChecked(),false);
    await consent.check();
    await click(page,'quick');
    assert.ok(await page.locator('#modal:has(.matchSetup)').evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.width === innerWidth && box.height === innerHeight;
    }));
  }));
  for (const page of group) {
    await click(page,'match');
    await page.locator('#queueStatus',{hasText:'RTC 直连'}).waitFor();
  }
  await Promise.all(group.map(async page => {
    await page.locator('.seats .seat').nth(1).waitFor();
    assert.doesNotMatch(await page.innerText('.seats'), /房主/);
    if (page===group[1]) await page.locator('[data-pick]:enabled').last().click();
    await click(page,'lockRole');
    await page.locator('.seat.current[data-slot=ready]').waitFor();
  }));
  await Promise.all(group.map(async page => {
    await page.waitForSelector('#game');
    await page.click('#debugButton');
    await page.locator('#netDebug',{hasText:'服务器辅助直连'}).waitFor();
    assert.doesNotMatch(await page.innerText('#netDebug'), /房主/);
  }));
  await Promise.all(group.map(p => p.close()));
  console.log('casual assisted RTC with AI ok');

  for (const fallback of [true,false]) {
    const a=await open(url+'?debug=1'), b=await open(url,true);
    let upward = false;
    if (fallback) b.on('websocket', ws => {
      if (ws.url() !== site.game) return;
      const decoder = new Receiver();
      ws.on('framereceived', ({payload}) => {
        if (typeof payload === 'string' || isProbe(payload)) return;
        const frame = decoder.decode(payload);
        // A vertical swipe is vertical on screen, not along the skewed map's Y axis.
        if (frame && isWorldFrame(frame) && frame.shots.some(([, , vx, vy]) =>
          Math.abs(projectGround(vx, vy).x) < 2 && vy < -500))
          upward = true;
      });
    });
    const mode=fallback?'fallback':'direct';
    const outcomes: number[]=[];
    const saved = new Set<number>();
    for (const [i,page] of [a,b].entries()) {
      page.on('response',response=>{
        if(response.request().method()==='POST' && response.request().postDataJSON()?.action==='direct')
          { outcomes.push(response.status()); saved.add(i); }
      });
      await page.evaluate(()=>localStorage.setItem('lx.stun','0'));
      await click(page, 'accounts');
      await page.fill('#gameName', mode + i);
      await page.fill('#gamePass', 'smoke-' + Date.now());
      await page.click('#accountForm [type=submit]');
      await page.locator('#recoveryCode').waitFor();
      await page.locator('#modal [data-action=back]').last().click();
    }

    await bindMovement(a, 'dj');
    if (fallback) await b.evaluate(()=>{
      RTCPeerConnection.prototype.setRemoteDescription=async()=>{throw Error('no route');};
    });
    await click(a,'multi');
    await click(b,'multi');
    await click(a,'host');
    await a.click('[data-format=duel]');
    await a.click('[data-policy=public]');
    await a.check('#assistHost');
    await click(a,'create');
    const code=await a.locator('.invite strong').innerText();
    const card = b.locator('[data-code="'+code+'"]');
    await card.waitFor();
    assert.equal(await card.getAttribute('data-rtc'),'true');
    await b.getByLabel('房间来源').selectOption('competitive');
    assert.equal(await card.count(),0);
    await b.getByLabel('房间来源').selectOption('custom');
    await b.getByLabel('连接方式').selectOption('server');
    assert.equal(await card.count(),0);
    await b.getByLabel('连接方式').selectOption('rtc');
    await b.check('#assistJoin');
    await b.locator('[data-code="'+code+'"]').click();
    await b.locator('.picker #chatInput').waitFor();
    await b.locator('.seats .seat').nth(1).waitFor();
    assert.doesNotMatch(await b.innerText('.seats'), /房主/);
    assert.equal(await b.locator('.picker #chatInput:focus').count(),0);
    assert.ok(await b.locator('.picker').evaluate(dialog => {
      const bounds = dialog.getBoundingClientRect();
      return bounds.width === innerWidth && bounds.height === innerHeight &&
        [...dialog.querySelectorAll('#chatInput,[data-action=lockRole]')].every(el => {
          const rect = el.getBoundingClientRect();
          return rect.top > 0 && rect.bottom <= innerHeight && rect.left >= 0 && rect.right <= innerWidth;
        });
    }), '手机进房应同时显示选角、聊天输入和锁定操作');
    if (draftsOnly) {
      await Promise.all([a.close(), b.close()]);
      console.log('assisted room draft ok');
      return;
    }
    await a.click('[data-pick="0"]');
    await b.click('[data-pick="23"]');
    await click(a,'lockRole');
    await click(b,'lockRole');
    await b.locator('#game').waitFor();
    await a.click('#debugButton');
    assert.match(await a.locator('#netDebug').innerText(),fallback?/WebSocket/:/服务器辅助直连/);
    console.log(mode,'started');
    await b.waitForTimeout(3450);
    const fire = b.locator('[data-input=attack]');
    const rect = await fire.boundingBox();
    assert.ok(rect);
    const cdp = await b.context().newCDPSession(b);
    const finger = {x:rect.x+rect.width/2,y:rect.y+rect.height/2,id:1};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[finger]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{...finger,y:finger.y-55}]});
    await b.locator('[data-input=attack].aiming').waitFor();
    await b.waitForTimeout(850);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await b.locator('[data-input=attack].aiming').waitFor({state:'detached'});
    await cdp.detach();
    if (fallback) assert.ok(upward,'权威快照中的弹道投影后应沿手指方向竖直向上');
    await a.mouse.move(860,480);
    await a.keyboard.down('c');
    await a.mouse.down();
    await a.waitForTimeout(400);
    await a.mouse.up();
    await a.keyboard.up('c');
    if (fallback) {
      await a.keyboard.press('Enter');
      await a.fill('#chatInput','准备出发');
      await a.press('#chatInput','Enter');
      await a.press('#chatInput','Escape');
      await b.locator('#messageFeed',{hasText:'准备出发'}).waitFor();
      await b.locator('#messageFeed div').waitFor({state:'detached',timeout:7000});
      assert.match(await b.textContent('#chatLog') || '',/准备出发/);
    }
    await a.keyboard.down('d');
    await a.waitForTimeout(1500);
    await a.keyboard.up('d');
    await a.keyboard.down('j');
    const again = (p:Page) => p.locator('#modal.records[open] [data-action=rematch]');
    await Promise.all([a,b].map(p => again(p).waitFor({timeout:135000})));
    await a.keyboard.up('j');
    if (!fallback) {
      for (let i=0;i<20 && outcomes.length<2;i++) await a.waitForTimeout(500);
      assert.deepEqual(outcomes,[200,200]);
      assert.equal(saved.size,2);
    }
    await again(a).click();
    await again(b).filter({hasText:'1 / 2'}).waitFor();
    await again(a).click();
    await again(b).filter({hasText:'0 / 2'}).waitFor();
    await again(a).click();
    await again(b).click();
    for (const p of [a,b]) await click(p,'lockRole');
    for (const p of [a,b]) {
      await p.locator('#modal').waitFor({state:'hidden'});
      await p.locator('#battleLine .playerFace').first().waitFor();
      assert.equal(await p.locator('#battleLine .playerFace').count(),2);
    }
    await a.waitForTimeout(3600);
    assert.deepEqual(errors,[]);
    console.log(mode,'rematch ok');
    if (!fallback) {
      await b.reload();
      await closeBulletin(b);
      await b.locator('#accountBtn',{hasText:'direct1'}).waitFor();
      await click(b,'accounts');
      await b.getByRole('button', {name:'战绩总览'}).click();
      await b.getByText(/直连记录.*各方名次一致/).waitFor();
      console.log('both direct reports saved');
    }
    await a.close();
    await b.close();
  }
}
async function quickRematch(draftsOnly: boolean) {
  const players = await Promise.all([open(url), open(url)]);
  const [a,b] = players;
  await Promise.all(players.map(async (p,i) => {
    await click(p,'accounts');
    await p.fill('#gameName','queue' + i);
    await p.fill('#gamePass','smoke-' + Date.now());
    await p.click('#accountForm [type=submit]');
    await p.locator('#recoveryCode').waitFor();
    await p.locator('#modal [data-action=back]').last().click();
    if (p === a) await bindMovement(a, 'dj');
    await click(p,'competitive');
    await p.click('[data-format=duel]');
    await click(p,'quick');
  }));
  await click(a,'match');
  await a.click('[data-pick="0"]');
  await click(a,'lockRole');
  const waiting = a.locator('#queueStatus',{hasText:'还差 1 人'});
  await waiting.waitFor();
  await a.waitForTimeout(5500);
  assert(await waiting.isVisible());
  await click(b,'match');
  await b.click('[data-pick="1"]');
  await b.locator('.seats .seat').nth(1).waitFor();
  assert.doesNotMatch(await b.innerText('.seats'), /房主/);
  assert.match(await b.innerText('.seat.current small'), /你/);
  await click(b,'lockRole');
  await a.locator('#queueStatus',{hasText:'秒后自动开战'}).waitFor();
  await b.click('.picker .roomFooter [data-action=back]');
  await waiting.waitFor();
  if (draftsOnly) {
    await Promise.all(players.map(p => p.close()));
    console.log('competitive room draft ok');
    return;
  }
  await click(b,'quick');
  await click(b,'match');
  await b.click('[data-pick="1"]');
  await click(b,'lockRole');
  await Promise.all(players.map(p => p.waitForSelector('#game')));
  await a.waitForTimeout(3200);
  await a.keyboard.down('d');
  await a.waitForTimeout(2150);
  await a.keyboard.up('d');
  await a.keyboard.down('j');
  await Promise.all(players.map(p => p.locator('.resultActions [data-action=rematch]').waitFor({timeout:135000})));
  await a.keyboard.up('j');
  await Promise.all(players.map(p => click(p,'rematch')));
  for (const [i,p] of players.entries()) {
    await p.locator('#queueStatus').waitFor();
    await p.click('[data-pick="' + i + '"]');
    await click(p,'lockRole');
  }
  await Promise.all(players.map(p => p.waitForSelector('#game')));
  assert.deepEqual(errors,[]);
  console.log('competitive waits for both humans, cancels countdown on leave, and requeues after duel');
}
try {
  const part = process.argv[2];
  if (part && !['--quick','--assisted','--drafts'].includes(part)) throw Error('请选择 --quick、--assisted 或 --drafts');
  if (part !== '--quick') await assisted(part === '--drafts');
  if (part !== '--assisted') await quickRematch(part === '--drafts');
  assert.deepEqual(errors,[]);
} finally {
  await site.stop();
}
