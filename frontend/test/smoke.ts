import { bindMovement } from './movement';
import { checkPointMovement, checkSharedBindings } from './point-movement';
import { checkTurnstile } from './turnstile';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { isProbe, readInput, type Input } from '../../shared/protocol.ts';
import { basicReach } from '../../shared/ballistics';
import { checkDefaultServer } from './default-server';
import { checkMatchActivity } from './match-activity';
import { checkTheme, checkWireCarrier, checkWireStore } from './theme.ts';
import { closeBulletin, markCelebrationSeen } from './bulletin.ts';
import { checkTraining } from './training.ts';
import { checkRuleChoices } from './rule-choices.ts';
import { checkOrientation } from './orientation';
import { checkTouch } from './touch.ts';
import { checkTerrain } from './terrain';
import { checkPageUpdate } from './page-update';
import { checkEnding } from './ending';
import { checkCityLobby } from './city-lobby';
import { checkAlerts } from './alerts';
import { checkPanel, checkPollSummary } from '../../worker/test/panel';
import { fighterFields, isWorldFrame } from '../../shared/snapshot.ts';
import { CAST, CHARLOTTE, POWERS } from '../../shared/powers.ts';
import { grades, skinFor, skinIndex, traitText } from '../../shared/skins.ts';
// Runs against the actual Pages build on a separate HTTP origin.
import type { BrowserContext, Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { startSite, html } from './site';
import { Receiver } from '../../shared/lockstep/receiver.ts';

import { smokePlan, type PageGroup } from './groups';

const { ui, games, staticOnly } = smokePlan();
if (!staticOnly) {
  execFileSync(process.execPath, ['--import', 'tsx', 'scripts/prepare.ts'], {
    cwd: new URL('../../worker/', import.meta.url), stdio: 'inherit',
  });
}
const site = await startSite({ adminName: '本地管理', adminId: '2' }, staticOnly);
const { browser, backend, url, adminToken } = site;
const errors: string[] = [];
const click = (p: Page, a: string) =>
  p
    .locator('[data-action=' + a + ']:visible')
    .first()
    .click();
async function open(address: string) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  page.setDefaultTimeout(12000);
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(address);
  if (!new URL(address).hash) await closeBulletin(page);
  await page.locator('#lobby').waitFor();
  await page.locator('#formats').waitFor();
  assert.equal(await page.locator('#powers').isVisible(), false);
  return page;
}
const notices = ['最新动态', '尽量保持在线', '游客不能进行快速匹配', '金币争夺战'];

async function checkStartup() {
  const startup = await browser.newPage();
  await startup.addInitScript(markCelebrationSeen);
  await startup.route(/\/profile\?publications=notice&inbox$/, async route => {
    const response = await route.fetch();
    const json = await response.json();
    json.notices.find((v: { action: string }) => v.action === 'group').popup = 'daily';
    await route.fulfill({ response, json });
  });
  await startup.goto(url);
  const preview = startup.locator('#modal.bulletin[open]:has(#dailyNotice)');
  await preview.waitFor();
  assert.equal(await startup.locator('#notificationPane').count(),0);
  for (const [width,height] of [[1366,768],[568,320],[320,568]]) {
    await startup.setViewportSize({width,height});
    assert.ok(await preview.evaluate(el => {
      const box = el.getBoundingClientRect();
      return box.width < innerWidth && box.height < innerHeight && el.scrollWidth <= el.clientWidth + 1 &&
        el.querySelector('.noticeCard b')!.getBoundingClientRect().bottom <= box.bottom;
    }), '基础通知和详情按钮应在小窗内显示');
    if (process.env.ALERT_PREVIEW) await startup.screenshot({path:process.env.ALERT_PREVIEW+'/daily-'+width+'.png'});
  }
  await startup.setViewportSize({width:1366,height:768});
  await preview.getByRole('button',{name:/查看详情/}).click();
  await startup.locator('#modal[open] #notificationPane .groupInvite').waitFor();
  assert.equal(await startup.locator('#serviceNotice').count(), 0);
  await startup.locator('#notificationPane .readerItem').first().click();
  await startup.locator('#notificationPane h3', { hasText: /双旦更新|版本更新/ }).waitFor();
  await startup.reload();
  await startup.locator('#lobby[aria-busy=false]').waitFor();
  assert.equal(await startup.locator('#modal.bulletin[open]').count(), 0);
  assert.equal(await startup.locator('.frontBar [data-action=changelog]').count(), 0);
  await click(startup, 'settings');
  assert.equal(await startup.getAttribute('#theme3D','aria-pressed'), 'true');
  await startup.click('#theme2D');
  await startup.keyboard.press('Escape');
  await click(startup,'settings');
  assert.equal(await startup.getAttribute('#theme2D','aria-pressed'),'true');
  await startup.click('#themeToggle');
  assert.equal(await startup.locator('html[data-wire]').count(), 1);
  await startup.click('#theme3D');
  assert.equal(await startup.locator('html[data-wire]').count(), 0);
  assert.equal(await startup.evaluate(() => localStorage.getItem('lx.originalSkin3D')), '1');
  await startup.keyboard.press('Escape');
  await click(startup, 'single');
  await startup.click('[data-format=solo]');
  await startup.click(`.portrait[data-power="${CHARLOTTE}"]`);
  const pick = startup.locator('#pickSkin button');
  assert.equal(await pick.count(),1);
  await pick.first().click();
  const closet = startup.locator('#closet[open]');
  assert.equal(await closet.locator('#tierSelect button').count(),1);
  assert.equal(await closet.locator('.visitShop,.trialButtons').count(),0);
  assert.equal(await closet.locator('.wardPrint').getAttribute('src'), './looks/a'+skinIndex(CHARLOTTE)+'-0.jpg');
  await closet.locator('[aria-label=选择出战属性] button').nth(2).click();
  assert.equal(await closet.locator('button.wearNow').innerText(),'保存属性');
  await closet.locator('button.wearNow').click();
  await closet.waitFor({state:'hidden'});
  assert.equal(await startup.locator('#pickSkin .pickLabel small').innerText(), traitText[skinFor(CHARLOTTE,3)!.trait]);
  await startup.close();
}

async function checkOffline() {
  // A downloaded HTML file has no looks folder. Exercise the built-in prints
  // independently of local JPEGs, which file: treats as opaque origins.
  const dir = mkdtempSync(join(tmpdir(), 'lingxi-single-'));
  try {
    const file = join(dir, 'index.html');
    copyFileSync(html, file);
    await checkSingleFile(pathToFileURL(file).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  // Decode all 25 published base portraits and verify 25 distinct painted cards.
  const gallery = await open(url);
  await click(gallery, 'single');
  await gallery.click('[data-format=solo]');
  await gallery.locator('.portrait[data-power] canvas').first().waitFor();
  await gallery.evaluate(async () => {
    await Promise.all(Array.from({length:25}, async (_,i) => {
      const img = new Image();
      img.src = './looks/a' + i + '-0.jpg';
      await img.decode();
    }));
  });
  const portraits = await gallery.locator('.portrait[data-power] canvas').evaluateAll(nodes => {
    const signatures = new Set<string>();
    for (const node of nodes) {
      const canvas = node as HTMLCanvasElement;
      const pixels = canvas.getContext('2d')!.getImageData(0,0,canvas.width,canvas.height).data;
      if (!pixels.some((value,i) => i % 4 === 3 && value > 0)) return 0;
      signatures.add(canvas.toDataURL());
    }
    return signatures.size;
  });
  assert.equal(portraits, CAST.length);
  await gallery.close();
}

async function checkSingleFile(address: string) {
  const offline = await open(address);
  await offline.reload();
  await offline.locator('#lobby[aria-busy=false]').waitFor();
  assert.equal(await offline.locator('#modal.bulletin[open]').count(), 0);
  await click(offline, 'notice');
  const titles = offline.locator('#notificationPane .readerItem');
  const detail = offline.locator('#notificationPane .readerDetail');
  await detail.locator('h3', { hasText: /双旦更新|版本更新/ }).waitFor();
  assert.equal(await titles.count(), notices.length);
  for (let i = notices.length - 1; i >= 0; i--) {
    const row = titles.nth(notices.length - 1 - i);
    await row.click();
    assert.equal(await row.getAttribute('aria-pressed'), 'true');
    const body = await detail.innerText();
    assert.ok(body.includes(notices[i]));
    assert.doesNotMatch(body, /断线可重连|主线任务|高级设置/);
    if (i === 2) assert.equal(await detail.locator('p').innerText(), '游客不能进行快速匹配。');
  }
  assert.equal(await detail.locator('[data-action=copyGroup]').count(), 1);
  await titles.filter({ hasText: '在线人数' }).click();
  await detail.locator('[data-action=presence]').click();
  const visibility = offline.locator('#presenceOptions');
  await visibility.locator('[data-visibility=online][aria-pressed=true]').waitFor();
  await visibility.getByText('隐身').click();
  await click(offline, 'closeSettings');
  await click(offline, 'settings');
  assert.equal(await visibility.getByText('隐身').getAttribute('aria-pressed'), 'true');
  await visibility.getByText('在线').click();
  await click(offline, 'closeSettings');
  await click(offline, 'notice');
  await detail.getByRole('button', {name: '查看更新日志'}).click();
  const latest = offline.locator('.releaseLog .readerDetail');
  await latest.locator('h3').waitFor();
  await offline.keyboard.press('Escape');
  await click(offline, 'notice');
  await titles.last().click();
  await titles.first().click();
  await offline.locator('#modal .close').click();
  await click(offline, 'notice');
  await detail.locator('h3').waitFor();
  assert.match(await detail.innerText(), /金币争夺战.*雪夜钟城/);
  await detail.getByRole('button', {name: '查看更新日志'}).click();
  await latest.locator('h3').waitFor();
  assert.equal(await latest.locator('h3').textContent(), '更新公告 7 [12.26 更新 / 1]');
  assert.match(await latest.locator('h3 + p').innerText(), /大家好，昨天晚上/);
  const releases = offline.locator('.releaseLog .readerItem');
  assert.equal(await releases.count(), 7);
  async function releasePage(title: string) {
    const row = releases.filter({ hasText: title });
    await row.click();
    assert.equal(await row.getAttribute('aria-pressed'), 'true');
    assert.equal(await latest.locator('h3').textContent(), title);
    assert.equal(await latest.evaluate(n => n.scrollTop), 0);
    return latest;
  }
  const seventhNotes = await latest.locator('li').allTextContents();
  assert.equal(seventhNotes.length, 38);
  assert.match(seventhNotes[0], /重新设计了游戏主页面/);
  assert.match(seventhNotes[11], /25 分提升至 30 分/);
  assert.match(seventhNotes[22], /操作设置云端同步/);
  assert.match(seventhNotes[33], /跨页面、跨设备重新加入/);
  assert.match(seventhNotes[37], /数据保存机制/);
  assert.deepEqual(await latest.locator('ol ~ p').allTextContents(), [
    '最后，现在大家已经可以直接看到哪个模式有人正在等了。',
    '如果看到有人孤零零地在等匹配，记得进去陪他打一局。',
    '最后仍然希望大家多多贡献日活，记得多玩。',
  ]);
  const sixth = await releasePage('更新公告 6 [12.25 更新 / 1]');
  const currentNotes = await sixth.locator('li').allTextContents();
  assert.equal(currentNotes.length, 34);
  assert.match(currentNotes[2], /金币争夺战/);
  assert.match(currentNotes[12], /头像选择/);
  assert.match(currentNotes[33], /多多贡献日活/);
  const fifth = await releasePage('更新公告 5 [12.23 更新 / 2]');
  const notes = await fifth.locator('li').allTextContents();
  assert.equal(notes.length, 6);
  assert.match(notes[0], /取消了快速匹配的最低真人数限制/);
  assert.match(notes[1], /5–60 秒，默认为 15 秒/);
  assert.match(notes[2], /与你所选角色相同的 AI/);
  assert.match(notes[3], /公开房间和私密房间均支持中途加入/);
  assert.match(notes[4], /统一锁定为普通/);
  assert.equal(notes[5], '最后仍然希望大家多多贡献日活。');
  const balance = await releasePage('更新公告 4 [12.23 更新 / 1]');
  assert.equal(await balance.locator('li').count(), 9);
  assert.match(await balance.locator('li').first().innerText(), /目前一共有 25 个角色/);
  assert.match(await balance.locator('li').nth(4).innerText(), /只有夏天和游侠/);
  assert.match(await balance.locator('li').nth(7).innerText(), /单人游戏和好友直连不受影响/);
  assert.equal(await balance.locator('li').last().textContent(), '最后仍然希望大家多多贡献日活，记得多玩。');
  const third = await releasePage('更新公告 3 [12.22 更新 / 3]');
  assert.equal(await third.locator('li').count(), 7);
  assert.match(await third.locator('li').first().innerText(), /25 组角色与超能力/);
  assert.equal(await third.locator('li').nth(5).textContent(), '明天我们将会给这些超能力进行角色对应。');
  assert.equal(await third.locator('li').last().textContent(), '最后仍然希望大家多多贡献日活。');
  const second = await releasePage('更新公告 2 [12.22 更新 / 2]');
  assert.equal(await second.locator('li').count(), 3);
  assert.match(await second.locator('li').first().innerText(), /从 86% 降到了 18%/);
  await offline.keyboard.press('Escape');
  await click(offline, 'notice');
  await offline.getByRole('button', { name: '更新日志', exact: true }).click();
  await latest.locator('h3').waitFor();
  assert.equal(await offline.locator('.releaseLog .readerItem[aria-pressed=true]').count(), 1);
  const first = releases.last();
  assert.equal(await first.getAttribute('aria-pressed'), 'false');
  await first.press('Enter');
  const release = latest;
  assert.equal(await release.locator('h3').textContent(), '更新公告 1  [12.22 更新 / 1]');
  assert.equal(await release.locator('li').count(), 6);
  assert.match(await release.locator('li').nth(2).innerText(), /使用了国内节点协助建立直连。/);
  await releases.first().press('Enter');
  assert.equal(await first.getAttribute('aria-pressed'), 'false');
  assert.equal(await latest.locator('li').count(), 38);
  await offline.getByRole('button', { name: '关闭通知' }).click();
  assert.equal(await offline.getAttribute('#competitive','aria-pressed'),'true');
  assert.equal(await offline.locator('#formats button:visible').count(), 6);
  assert.ok(await offline.locator('[data-format=city]').isVisible());
  await offline.click('[data-format=city]');
  await offline.locator('[data-action=quick]:disabled', { hasText:'服务器不可用' }).waitFor();
  await click(offline, 'previous');
  await click(offline, 'multi');
  await offline.locator('.roomBrowser').waitFor();
  await click(offline, 'single');
  await click(offline, 'localHistory');
  await offline.waitForSelector('#modal.records[open] #matchHistory');
  assert.ok(await offline.locator('#modal').evaluate(el =>
    el.getBoundingClientRect().width === innerWidth && el.getBoundingClientRect().height === innerHeight));
  await offline.click('#modal [data-action=back]');
  await click(offline, 'single');
  await offline.click('[data-format=solo]');
  await click(offline, 'previous');
  await offline.click('[data-format=solo]');
  assert.equal(await offline.locator('[data-action=quick]').isVisible(), false);
  assert.equal(await offline.locator('#changePage').isVisible(), false);
  assert.equal(await offline.locator('[data-action=edit],input[type=file]').count(), 0);
  assert.equal(await offline.locator('.portrait[data-power]').count(), 25);
  await click(offline, 'accounts');
  const offlineHelp = await offline.locator('#modal').innerText();
  assert.match(offlineHelp, /练习/);
  assert.match(offlineHelp, /好友直连/);
  assert.doesNotMatch(offlineHelp, /HTTPS|服务器|后端|config\.json/);
  await offline.locator('#modal [data-action=back]').last().click();
  for (const { p, alias, ability } of CAST) {
    const portrait = offline.locator('.portrait[data-power="' + p + '"]');
    assert.equal(await portrait.getAttribute('aria-label'), alias + ' · ' + ability);
    await portrait.click();
    assert.equal(await offline.textContent('#callSign'), alias);
    assert.equal(await offline.textContent('#signature'), ability);
    assert.equal(await offline.locator('#detail [role=meter]').count(), 5);
    assert.equal(await offline.locator('#detail [aria-label=攻速]').getAttribute('aria-valuetext'), (1 / POWERS[p].interval).toFixed(2) + ' 次/秒');
    assert.equal(await offline.locator('#detail kbd').count(), 3);
  }
  // 每张版画都有纸白色高光，纯色编号占位图和未加载的空画布均不应通过。
  await offline.waitForFunction(() => {
    const sample = document.createElement('canvas');
    sample.width = sample.height = 48;
    const ctx = sample.getContext('2d')!;
    return [...document.querySelectorAll<HTMLCanvasElement>('.portrait[data-power] canvas')].every(canvas => {
      ctx.clearRect(0, 0, 48, 48);
      ctx.drawImage(canvas, 0, 0, 48, 48);
      const pixels = ctx.getImageData(0, 0, 48, 48).data;
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 235 && pixels[i + 1] > 230 && pixels[i + 2] > 205) return true;
      return false;
    });
  });
  await offline.click('[data-power="23"]');
  assert.equal(await offline.locator('#callSign').innerText(), '乌冬');
  await offline.locator('[data-power="0"]').click({button:'right'});
  await offline.locator('#heroInspect[open] .heroName').waitFor();
  assert.equal(await offline.locator('#heroInspect .moveNote').count(),3);
  await offline.keyboard.press('Escape');
  await offline.locator('#heroInspect').waitFor({state:'hidden'});
  assert.equal(await offline.locator('#callSign').innerText(), '乌冬');
  assert.match(await offline.locator('#detail').innerText(), /千人千面/);
  await offline.click('#detail');
  assert.equal(await offline.textContent('.growthName h2'), '乌冬');
  assert.equal(await offline.locator('.moveLinks button').count(), 3);
  await offline.keyboard.press('Escape');
  await offline.locator('#modal').waitFor({ state: 'hidden' });
  assert.equal(await offline.getAttribute('[data-power="23"]', 'aria-pressed'), 'true');
  await click(offline, 'start');
  await offline.locator('#game').waitFor();
  await offline.waitForSelector('body > #game #field');
  await offline.keyboard.press('ArrowRight');
  assert.equal(await offline.locator('#timeMist').isVisible(), false);
  await offline.keyboard.down('Period');
  await offline.waitForSelector('#timeMist');
  await offline.waitForFunction(()=>document.getElementById('timeMist')?.textContent==='» 3×');
  await offline.keyboard.up('Period');
  await offline.waitForSelector('#timeMist',{state:'hidden'});
  await offline.keyboard.down('Shift');
  await offline.keyboard.down('Period');
  await offline.waitForSelector('#timeMist');
  await offline.keyboard.up('Shift');
  await offline.keyboard.up('Period');
  await offline.waitForSelector('#timeMist',{state:'hidden'});
  await offline.keyboard.down('Tab');
  await offline.waitForSelector('#liveBoard');
  assert.ok(await offline.locator('#liveBoard header').evaluate((header) =>
    header.getBoundingClientRect().bottom <= document.querySelector('#liveBoard table')!.getBoundingClientRect().top));
  assert.match(await offline.locator('#liveBoard').evaluate((el) => getComputedStyle(el).backdropFilter), /blur/);
  await offline.locator('#liveRows tr.mine td').first().click({button:'right'});
  await offline.keyboard.up('Tab');
  assert.equal(await offline.locator('#heroInspect button').count(),1);
  await offline.locator('#heroInspect button').click();
  assert.equal(await offline.innerText('#heroInspect .heroName'),'乌冬');
  await offline.keyboard.press('Escape');
  await offline.waitForSelector('#liveBoard', { state: 'hidden' });
  await offline.keyboard.press('Escape');
  await offline.waitForSelector('#modal[open]');
  assert.match(await offline.locator('#modal').evaluate((el) => getComputedStyle(el, '::backdrop').backdropFilter), /blur/);
  for (const id of ['full', 'resume', 'settings', 'home']) await offline.waitForSelector('#pauseMenu [data-action='+id+']');
  await click(offline, 'help');
  await click(offline, 'handbook');
  const cards = offline.locator('#closet [data-character]');
  assert.equal(await cards.count(), 25);
  assert.equal(await offline.locator('#closet .visitShop,#closet .wearNow').count(),0);
  await offline.click('#closet [aria-expanded=false]');
  for (const { p, alias } of CAST) {
    await offline.click('#closet [data-character="' + p + '"]');
    assert.equal(await offline.textContent('.growthName h2'), alias);
    assert.equal(await offline.locator('.moveLinks button').count(), 3);
    const q = POWERS[p];
    const stats = await offline.locator('.growthStats [role=meter]').evaluateAll(nodes =>
      nodes.map(el => Number(el.getAttribute('aria-valuenow'))));
    assert.deepEqual(stats, [q.health.solo,q.damage, Number((1 / q.interval).toFixed(2)), basicReach(p), q.speed]);
    assert.deepEqual((await offline.locator('.modeHealth b').allTextContents()).map(Number),
      [q.health.solo,q.health.duel,q.health.bomb,q.health.tower]);
    await offline.click('[data-move="0"]');
    assert.ok((await offline.innerText('.growthNotes')).includes(q.playstyle));
    await offline.click('[data-section=profile]');
  }
  await offline.keyboard.press('Escape');
  await offline.locator('#closet').waitFor({state:'hidden'});
  await offline.click('#settingsPanel [data-guide=help]');
  await offline.locator('.help-grid').waitFor();
  assert.equal(await offline.locator('.playerHelp nav [data-guide]').count(), 11);
  await offline.click('[data-guide=city]');
  const cityGuide = offline.locator('.modeBook article:visible');
  assert.match(await cityGuide.innerText(), /潮汐双港.*先得 6 分.*送塔得 2 分.*夺塔得 1 分/s);
  assert.equal(await cityGuide.getByRole('link').count(), 0);
  await offline.click('[data-guide=faq]');
  await offline.locator('.playerHelp details').first().click();
  const serverHelp = offline.locator('.playerHelp details', { hasText: '直连游戏服' });
  await serverHelp.locator('summary').click();
  assert.match(await serverHelp.locator('p').innerText(), /网络地址/);
  await offline.keyboard.press('Escape');
  await click(offline,'settings');
  await click(offline, 'bindings');
  await offline.locator('.bindingGrid').waitFor();
  await click(offline, 'accountSettings');
  await offline.locator('.accountOptions + p', { hasText: '结束本局' }).waitFor();
  assert.equal(await offline.locator('.accountOptions button').count(), 0);
  await click(offline, 'advanced');
  assert.ok(await offline.isDisabled('#serverRTC'));
  await offline.locator('#settingsPanel [data-action=settings]').click();
  assert.equal(await offline.locator('#settingsPanel [data-action=home],#settingsPanel [data-action=full],#settingsPanel [data-action=resume]').count(),0);
  await offline.keyboard.press('Escape');
  await offline.waitForSelector('#pauseMenu');
  await offline.setViewportSize({ width: 844, height: 390 });
  await offline.waitForFunction(() => {
    const title = document.querySelector('#menuTitle')!.getBoundingClientRect();
    const menu = document.querySelector('#modal')!.getBoundingClientRect();
    const exit = document.querySelector('#modal [data-action=home]')!.getBoundingClientRect();
    return title.top >= menu.top && exit.bottom <= menu.bottom;
  });
  await offline.keyboard.press('Escape');
  await offline.waitForSelector('#modal', { state: 'hidden' });
  await offline.close();
}

async function checkLinks() {
  for (const [hash, target] of [
    ['#login', '#accountForm'],
    ['#register', '#accountForm'],
    ['#room=ABCD1234', '[data-action=signIn]'],
    ['#rtc=example', '#rtcOffer'],
  ]) {
    const linked = await open(url + hash);
    await linked.locator('#modal[open]:not(.bulletin) ' + target).waitFor();
    if (target === '#accountForm') {
      const back = linked.locator('#modal [data-action=back]');
      assert.equal(await back.count(), 1, '登录和注册仅保留右上角的关闭按钮');
      await linked.click('#modal .close[data-action=back]');
      await linked.locator(target).waitFor({ state: 'hidden' });
    }
    await linked.close();
  }
  console.log('startup bulletin and direct links ok');
}

async function checkRooms() {
  const directory = await open(url);
  await click(directory, 'single');
  // Lose the server with a public room configured. Reconnecting must preserve private direct play.
  let disconnect!: () => Promise<void>;
  let deny = false;
  await directory.routeWebSocket('**/rooms', (socket) => {
    if (deny) return socket.close();
    const upstream = socket.connectToServer();
    disconnect = () => socket.close().then(() => upstream.close());
  });
  await click(directory, 'multi');
  await directory.locator('.roomStatus.available').waitFor();
  await click(directory, 'host');
  await directory.click('[data-format=tower]');
  await directory.click('[data-policy=public]');
  await directory.locator('[data-action=create]').waitFor();
  assert.equal(await directory.isChecked('#assistHost'),false);
  assert.equal((await directory.locator('label:has(#assistHost)').innerText()).trim(),'使用服务器辅助 RTC 直连');
  deny = true;
  await disconnect();
  await directory.locator('[data-action=prepareDirect]').waitFor();
  assert.ok(await directory.isDisabled('[data-policy=public]'));
  deny = false;
  await click(directory, 'settings');
  await click(directory, 'advanced');
  await directory.click('#checkServer');
  await directory.locator('#backendStatus', { hasText: '服务器在线' }).waitFor();
  await click(directory, 'closeSettings');
  await directory.locator('[data-policy=public]:enabled').waitFor();
  assert.equal(await directory.getAttribute('[data-policy=direct]', 'aria-pressed'), 'true');
  await directory.close();
  console.log('server outage and recovery ok');
}

async function register(profile: Page) {
  await click(profile, 'accounts');
  await profile.fill('#gameName', '本地测试');
  await profile.fill('#gamePass', 'smoke-' + Date.now());
  await profile.click('#accountForm [type=submit]');
  await profile.locator('#recoveryCode').waitFor();
}

let playerStorage: Awaited<ReturnType<BrowserContext['storageState']>>;
async function submitSuggestion(profile: Page) {
  await click(profile, 'suggestions');
  await profile.selectOption('#suggestionCategory', { label: '玩法建议' });
  await profile.fill('#suggestionTitle', '改进大厅');
  await profile.fill('#suggestionContent', '     ');
  await profile.click('#suggestionForm [type=submit]');
  await profile.locator('#suggestionStatus', { hasText: '去掉首尾空白' }).waitFor();
  const suggestionText = '希望能直接查看地图。\n保留 <b>原文</b>';
  await profile.fill('#suggestionContent', suggestionText);
  assert.equal(await profile.innerText('#suggestionCount'), suggestionText.length + ' / 1200');
  await profile.route('**/profile', route =>
    route.request().postDataJSON()?.action === 'suggestion' ? route.abort() : route.continue(),
  );
  await profile.click('#suggestionForm [type=submit]');
  await profile.locator('#suggestionStatus', { hasText: '内容已保留' }).waitFor();
  assert.equal(await profile.inputValue('#suggestionContent'), suggestionText);
  await profile.unroute('**/profile');
  await profile.click('#suggestionForm [type=submit]');
  await profile.locator('#suggestionStatus', { hasText: '提交成功' }).waitFor();
  const selected = profile.locator('#feedbackPane .readerItem[aria-pressed=true]');
  await selected.waitFor();
  assert.match(await selected.innerText(), /待处理.*改进大厅/s);
  assert.equal(await profile.innerText('.suggestionOriginal p'), suggestionText);
  await profile.click('#newSuggestion');
  assert.equal(await profile.inputValue('#suggestionContent'), '');
  assert.equal(await profile.innerText('#suggestionCount'), '0 / 1200');
  await profile.fill('#suggestionTitle', '草稿');
  await profile.click('#feedbackPane .readerItem');
  await profile.click('#newSuggestion');
  assert.equal(await profile.inputValue('#suggestionTitle'), '草稿');
  await profile.click('#feedbackPane .readerItem');
  await profile.getByRole('button',{name:'补充信息'}).click();
  await profile.fill('#suggestionForm textarea', '手机地图 <em>补充</em>');
  await profile.click('#newSuggestion');
  await profile.click('#feedbackPane .readerItem');
  assert.equal(await profile.inputValue('#suggestionForm textarea'), '手机地图 <em>补充</em>');
  await profile.click('#suggestionForm [type=submit]');
  await profile.locator('.suggestionReply.mine p', {hasText:'手机地图 <em>补充</em>'}).waitFor();
  playerStorage = await profile.context().storageState();
  await profile.click('#modal .close');
}

async function checkSignedSkins(profile: Page) {
  for (const [width,height] of [[1440,960],[844,390],[568,320],[390,844],[320,568]]) {
    await profile.setViewportSize({width,height});
    await profile.waitForTimeout(100);
    if (process.env.ARENA_PREVIEW) await profile.screenshot({path:'/tmp/arena-home-account-'+width+'.png'});
    assert.ok(await profile.evaluate(() => {
      const boxes = [...document.querySelectorAll('.frontDock button,.frontStatus,#formats button')].map(el=>el.getBoundingClientRect());
      return boxes.every((r,i)=>r.x>=0 && r.y>=0 && r.bottom<=innerHeight+1 && r.right<=innerWidth+1 &&
        boxes.slice(i+1).every(s => r.left>=s.right-1 || r.right<=s.left+1 || r.top>=s.bottom-1 || r.bottom<=s.top+1));
    }),'登录后模式、底栏和状态链接不重叠 '+width);
  }
  await profile.setViewportSize({width:1440,height:960});
  await click(profile, 'settings');
  await profile.click('#theme2D');
  await profile.keyboard.press('Escape');
  await profile.click('#openLooks');
  const closet = profile.locator('#closet[open]');
  assert.equal(await closet.locator('[data-character]').count(), 25);
  const tiers = closet.locator('#tierSelect button');
  assert.equal(await tiers.count(), 5);
  assert.equal(await closet.locator('select, details').count(),0);
  await closet.locator('[data-character="' + CHARLOTTE + '"]').click();
  const print = closet.locator('img.wardPrint');
  for (const tier of grades.keys()) {
    await tiers.nth(tier).click();
    await print.evaluate((img: HTMLImageElement) => img.decode());
    assert.equal(await print.getAttribute('src'), `./looks/a${skinIndex(CHARLOTTE)}-${tier}.jpg`);
    assert.equal(await tiers.nth(tier).getAttribute('aria-pressed'), 'true');
    assert.equal(await closet.locator('.growthStage canvas, .wardModel, #poseSelect').count(), 0);
    assert.equal(await profile.evaluate(() => localStorage.getItem('lx.originalSkin3D')), '0');
  }
  await closet.locator('article', { hasText: '60,000' }).waitFor();
  assert.equal(await closet.locator('button.wearNow,.visitShop').count(), 0);
  await closet.getByText('查看成长条件').click();
  await closet.locator('[data-preview="100"][aria-pressed=true]').waitFor();
  await closet.locator('.passArt canvas[data-skin=star]').waitFor();
  await profile.keyboard.press('Escape');
  await profile.locator('#openLooks').waitFor();
  await closet.waitFor({state:'hidden'});
  await profile.reload();
  await profile.locator('#lobby[aria-busy=false]').waitFor();
  await profile.click('#openLooks');
  await closet.locator('[data-character="'+CHARLOTTE+'"][aria-pressed=true]').waitFor();
  await profile.keyboard.press('Escape');
  await click(profile,'settings');
  assert.equal(await profile.getAttribute('#theme2D','aria-pressed'),'true');
  await profile.click('#themeToggle');
  assert.equal(await profile.locator('html[data-wire]').count(), 1);
  await profile.click('#theme3D');
  assert.equal(await profile.locator('html[data-wire]').count(), 0);
  assert.equal(await profile.evaluate(() => localStorage.getItem('lx.originalSkin3D')), '1');
  await profile.keyboard.press('Escape');
  await click(profile, 'single');
  await profile.click('[data-format=solo]');
  await profile.click(`.portrait[data-power="${CHARLOTTE}"]`);
  const pick = profile.locator('#pickSkin button');
  assert.equal(await pick.count(), grades.length);
  await pick.nth(1).click();
  assert.equal(await print.getAttribute('src'), await pick.nth(1).locator('img').getAttribute('src'));
  assert.equal(await closet.locator('[data-confirm],.wardModel,select').count(),0);
  await closet.locator('.visitShop').click();
  assert.equal(await closet.locator('.productInfo h3').innerText(),skinFor(CHARLOTTE,1)!.name);
  await closet.locator('.storeActions [data-confirm]').first().waitFor();
  await profile.keyboard.press('Escape');
  await closet.locator('#tierSelect button[aria-pressed=true]').waitFor();
  assert.equal(await print.getAttribute('src'), await pick.nth(1).locator('img').getAttribute('src'));
  await profile.keyboard.press('Escape');
  await closet.waitFor({state:'hidden'});
  await click(profile, 'previous');
  await click(profile, 'competitive');
}

async function checkAccount() {
  const profile = await open(url);
  const statusPage = 'https://stats.uptimerobot.com/Fe71FWAEh6';
  const statusLink = profile.locator('.frontStatus');
  await statusLink.waitFor();
  assert.equal(await statusLink.getAttribute('href'), statusPage);
  assert.equal(await statusLink.getAttribute('target'), '_blank');
  await click(profile, 'suggestions');
  assert.equal(await profile.locator('#suggestionForm').count(), 0);
  await profile.locator('#modal [data-action=signIn]').waitFor();
  await click(profile, 'back');
  await click(profile,'accounts');
  await profile.click('#accountTabs [data-action=login]');
  assert.equal(await profile.locator('#modal [data-action=localHistory]').count(),0);
  await profile.click('#revealPass');
  assert.equal(await profile.getAttribute('#gamePass','type'),'text');
  await profile.click('#accountTabs [data-action=register]');
  assert.equal(await profile.getAttribute('#gamePass','type'),'password');
  await profile.click('#accountTabs [data-action=login]');
  if (process.env.ARENA_PREVIEW) for (const [width,height] of [[1440,960],[844,390],[390,844],[320,568]]) {
    await profile.setViewportSize({width,height});
    await profile.waitForTimeout(150);
    await profile.screenshot({path:'/tmp/arena-home-login-'+width+'.png'});
  }
  await profile.setViewportSize({width:1440,height:960});
  await profile.keyboard.press('Escape');
  await click(profile, 'casual');
  assert.equal(await profile.getAttribute('#casual','aria-pressed'), 'true');
  await click(profile, 'competitive');
  assert.equal(await profile.getAttribute('#competitive','aria-pressed'), 'true');
  for (const casual of [true, false]) {
    await profile.locator('.queueTypes button').nth(Number(casual)).click();
    assert.equal(await profile.locator('#formats button:visible').count(), casual ? 7 : 6);
    assert.ok(await profile.locator('[data-format=city]').isVisible());
    assert.equal(await profile.locator('[data-format=gift]').isVisible(),casual);
    assert.ok(await profile.locator('[data-format=tower]').isVisible());
    assert.equal(await profile.locator('[data-format=spy]').count(), Number(casual));
    assert.equal(await profile.locator('[data-format=duel]').isVisible(), !casual);
  }
  await profile.click('[data-format=tower]');
  assert.equal(await profile.locator('[data-action=start]').isVisible(), false);
  await click(profile, 'quick');
  assert.match(await profile.locator('#modal').innerText(), /联机对战需要登录/);
  await click(profile, 'back');
  await register(profile);
  await profile.evaluate(() => localStorage.setItem('lx.autoRTC','1'));
  await profile.reload();
  await profile.locator('#accountBtn', { hasText: '本地测试' }).waitFor();
  await profile.locator('#lobby[aria-busy=false]').waitFor();
  assert.equal(await profile.locator('#modal.bulletin[open]').count(), 0);
  assert.equal(await profile.locator('.frontDock button:visible').count(),7);
  assert.equal(await profile.locator('.frontDock [data-action=localHistory]').count(),0);
  assert.equal(await profile.innerText('#openLooks'),'角色成长');
  assert.equal(await profile.innerText('.frontDock [data-action=festival]'),'商店');
  await checkSignedSkins(profile);
  await click(profile, 'notice');
  await profile.locator('#notificationPane .readerItem', {hasText:'快速匹配'}).click();
  assert.match(await profile.innerText('.notificationBody'), /游客不能进行快速匹配/);
  assert.equal(await profile.locator('#modal [data-action=signIn]').count(), 0);
  await closeBulletin(profile);
  assert.equal(await profile.locator('[data-action=edit]').count(), 0);
  await click(profile, 'settings');
  await profile.click('#themeToggle');
  await profile.keyboard.press('Escape');
  await checkWireStore(profile);
  await profile.click('#accountBtn');
  await profile.locator('#career .seasonSummary').waitFor();
  assert.ok(await profile.locator('#career [data-tab="4"][aria-pressed=true]').isVisible());
  assert.equal(await profile.locator('#career [data-tab="0"],#career [data-tab="3"]').count(),0);
  assert.match(await profile.innerText('#career header .accountGrowth'), /Lv\.1[\s\S]*还差 100 经验/);
  assert.doesNotMatch(await profile.innerText('#career'), /角色成长/);
  if (process.env.WIRE_PREVIEW) await profile.screenshot({path:process.env.WIRE_PREVIEW+'/ink-season.png'});
  await profile.route('**/profile', async route=>{
    const response=await route.fetch();
    const json=await response.json();
    assert.deepEqual(json.breakdown,[]);
    const row={kills:4,deaths:2,assists:1,damage:600,wins:1};
    const gift={delivered:2,carried:3,dropped:1,points:12};
    const record={...row,mode:'gift',power:0,arena:9,played:Date.now(),verified:1,won:1,rank:1};
    await route.fulfill({response,json:{...json,games:4,wins:2,giftTotals:{...gift,games:1},breakdown:[
      {...row,mode:'solo',power:0,games:1,wins:0},{...row,mode:'bomb',power:1,games:1},
      {...row,mode:'gift',power:0,games:2},
    ], history:[{...record,gift},{...record,legacyDelivered:0}]}});
  },{times:1});
  await profile.getByRole('button', {name:'战绩总览'}).click();
  await profile.waitForSelector('.pickRing');
  assert.equal(await profile.innerText('#cloudStats .winRing .winCount'),'2 / 4');
  assert.equal(await profile.locator('#cloudStats .mvpBadge').count(),2);
  assert.equal(await profile.locator('#modal #changePass,#modal #newCode').count(),0);
  assert.equal(await profile.locator('#career canvas:visible,#career img:visible').count(),0);
  assert.ok(await profile.locator('#career .pickRow').first().innerText());
  if (process.env.WIRE_PREVIEW) await profile.screenshot({path:process.env.WIRE_PREVIEW+'/ink-records.png'});
  assert.equal(await profile.locator('.pickRow b').first().textContent(),'75%');
  await profile.locator('#performanceCharts button').nth(2).click();
  assert.equal(await profile.locator('.pickRow b').textContent(),'100%');
  await profile.locator('#performanceCharts button', {hasText:'金币争夺战'}).click();
  assert.deepEqual(await profile.locator('.recordAvg b').allTextContents(), ['6.0','2.0','1.0','3.0','12.0']);
  assert.doesNotMatch(await profile.innerText('.recordAvg'), /KDA|阵亡|击败/);
  const ledger = await profile.innerText('#matchHistory');
  assert.match(ledger,/拾取 6 枚.*送达 12 分/);
  assert.match(ledger,/送回 0 枚.*未记录拾取数/);
  assert.doesNotMatch(ledger,/击败|阵亡|伤害/);
  await profile.click('#refreshRecords');
  await profile.locator('#cloudStats .winCount',{hasText:'0 / 0'}).waitFor();
  assert.equal(await profile.locator('#matchHistory .recordRow').count(),0);
  await profile.click('#modal .close');
  await profile.click('#openLooks');
  await profile.click('#closet [data-section=mastery]');
  await profile.locator('.masteryArt').waitFor();
  assert.ok(await profile.innerText('.masteryCaption'));
  assert.equal(await profile.locator('#closet .heroPicker button span:visible').count(),25);
  if (process.env.WIRE_PREVIEW) await profile.screenshot({path:process.env.WIRE_PREVIEW+'/ink-mastery.png'});
  await profile.keyboard.press('Escape');
  await profile.locator('#closet').waitFor({state:'hidden'});
  await click(profile, 'settings');
  await profile.click('#themeToggle');
  await profile.keyboard.press('Escape');
  await submitSuggestion(profile);
  await click(profile, 'competitive');
  await profile.click('[data-format=tower]');
  await click(profile, 'quick');
  assert.ok(await profile.locator('#levels').isHidden());
  await profile.getByText('同段优先 · AI 补位').waitFor();
  assert.equal(await profile.getByRole('slider',{name:'最长匹配时间'}).count(),0);
  await click(profile, 'match');
  await profile.locator('#queueStatus', { hasText: '锁定剩余' }).waitFor();
  for (const [width,height] of [[1366,768],[844,390],[390,844],[360,740]]) {
    await profile.setViewportSize({width, height});
    assert.deepEqual(await profile.locator('dialog.picker').boundingBox(), {x:0, y:0, width, height});
    const buttons = await profile.locator('.picker .roomFooter button').evaluateAll(nodes => nodes.map(el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const box = el.getBoundingClientRect(), label = range.getBoundingClientRect();
      return { height:box.height, padding:Math.min(label.left-box.left,box.right-label.right), width:box.width };
    }));
    assert.equal(buttons.length,3);
    assert.ok(buttons.every(btn => btn.height >= 40 && btn.height === buttons[0].height && btn.padding >= 10),
      JSON.stringify({width,buttons}));
  }
  await profile.setViewportSize({width:1440,height:960});
  await click(profile, 'lockRole');
  await profile.locator('#queueStatus', {hasText:'还差 5 人'}).waitFor();
  assert.match(await profile.innerText('.roomSummary'), /AI 入门/);
  assert.match(await profile.innerText('#queueStatus'), /秒后可补 AI/);
  await profile.locator('#queueRange', {hasText:'白银'}).waitFor();
  if (process.env.RANK_PREVIEW) await profile.screenshot({path:process.env.RANK_PREVIEW});
  await profile.click('.picker [data-action=back].secondary');
  await click(profile, 'previous');
  await profile.click('#casual');
  await profile.click('[data-format=solo]');
  const optIn = profile.getByRole('checkbox', {name:'允许创建/加入 RTC 直连房间'});
  assert.equal(await optIn.isChecked(),false);
  await optIn.check();
  assert.ok(await optIn.isChecked());
  await click(profile,'previous');
  await profile.click('[data-format=spy]');
  assert.equal(await profile.locator('.setup .autoRoute').count(),0);
  await click(profile, 'quick');
  await click(profile, 'match');
  await profile.locator('.picker #menuTitle', { hasText: '休闲匹配 · 不计战绩' }).waitFor();
  await profile.click('.picker [data-action=back].secondary');
  await click(profile, 'previous');
  await profile.click('#competitive');
  await profile.click('[data-format=duel]');
  assert.equal(await profile.locator('.setup .autoRoute').count(),0);
  await click(profile, 'quick');
  await click(profile, 'match');
  await profile.locator('#queueStatus', { hasText: '锁定剩余' }).waitFor();
  assert.equal(await profile.locator('.seats .seat').count(), 1);
  assert.match(await profile.innerText('#roomInfo'), /仅限真人/);
  await profile.click('.picker [data-action=back].secondary');
  console.log('quick match draft ok');
  const other = await site.alternative();
  const requests: string[] = [];
  const background: {action: string; token: unknown}[] = [];
  profile.on('request', request => {
    if (!request.url().endsWith('/profile')) return;
    // A renewal or pagehide may reach the original server during navigation.
    // Still fail if any session or credential goes to the new server before signup.
    const body = request.postDataJSON();
    if (request.url() === backend + '/profile' && body?.action === 'pulse') {
      if ('activity' in body) {
        assert.equal(body.leave, false);
        assert.deepEqual(Object.keys(body).sort(), ['action', 'activity', 'leave', 'token']);
        assert.deepEqual(Object.keys(body.activity).sort(), ['game', 'revision']);
        const game = body.activity.game;
        if (game) {
          assert.equal(game.kind, 'practice');
          assert.deepEqual(Object.keys(game).sort(), ['kind', 'mode', 'power']);
        }
      } else assert.deepEqual(Object.keys(body).sort(), ['action', 'leave', 'token']);
      return;
    }
    if (request.url() === other + '/profile' && requests[0] === request.url() &&
        (body?.action === 'collection' || body?.action === 'noticeReads')) {
      assert.deepEqual(Object.keys(body).sort(), ['action', 'name', 'token']);
      background.push({action: body.action, token: body.token});
      return;
    }
    requests.push(request.url());
  });
  await click(profile, 'settings');
  await click(profile, 'advanced');
  await profile.locator('#backendStatus', { hasText: '服务器在线' }).waitFor();
  const serverRTC = profile.getByRole('checkbox', { name: '优先直连游戏服（WebRTC）' });
  assert.ok(await serverRTC.isChecked());
  await serverRTC.uncheck();
  assert.equal(await profile.evaluate(() => localStorage.getItem('lx.serverRTC')), '0');
  assert.equal(await profile.inputValue('#backendAddress'), backend);
  assert.equal(await profile.locator('#backendForm .statusLink').getAttribute('href'),statusPage);
  assert.match(await profile.innerText('#backendRecommended'), /默认服务器/);
  assert.equal(await profile.innerText('#backendReset'), '恢复默认服务器');
  await profile.fill('#backendAddress', 'https://invalid.test/path');
  await profile.click('#backendForm [type=submit]');
  await profile.locator('#backendError').waitFor();
  await profile.fill('#backendAddress', other);
  await Promise.all([profile.waitForEvent('load'), profile.click('#backendForm [type=submit]')]);
  await closeBulletin(profile);
  await click(profile, 'settings');
  await click(profile, 'advanced');
  await profile.locator('#backendStatus', { hasText: '服务器在线' }).waitFor();
  assert.match(await profile.innerText('#backendCurrent'), new RegExp(other));
  assert.equal(await serverRTC.isChecked(), false);
  await serverRTC.check();
  assert.equal(await profile.evaluate(() => localStorage.getItem('lx.serverRTC')), '1');
  assert.deepEqual(requests, []);
  await click(profile, 'closeSettings');
  await click(profile, 'accounts');
  await profile.fill('#gameName', '本地测试');
  await profile.fill('#gamePass', 'another-test-' + Date.now());
  const registration = profile.waitForResponse(res => res.url() === other + '/profile' &&
    res.request().postDataJSON()?.action === 'register');
  // The recovery code can appear before the bulletin fetch triggers noticeReads.
  await Promise.all([
    ...['collection', 'noticeReads'].map(action => profile.waitForRequest(request =>
      request.url() === other + '/profile' && request.postDataJSON()?.action === action)),
    profile.locator('#recoveryCode').waitFor(),
    profile.click('#accountForm [type=submit]'),
  ]);
  const {session} = await (await registration).json();
  assert.deepEqual(requests, [other + '/profile']);
  assert.deepEqual(background.map(r => r.action).sort(), ['collection','noticeReads']);
  assert.ok(typeof session === 'string' && session && background.every(r => r.token === session),
    '收藏和通知必须只使用新服务器刚签发的会话');
  await click(profile, 'back');
  await click(profile, 'settings');
  await click(profile, 'advanced');
  await profile.locator('#backendStatus', { hasText: '服务器在线' }).waitFor();
  await Promise.all([profile.waitForEvent('load'), profile.click('#backendReset')]);
  await closeBulletin(profile);
  await profile.locator('#accountBtn', { hasText: '本地测试' }).waitFor();
  assert.equal(requests.at(-1), backend + '/profile');
  await bindMovement(profile, 'd');
  await click(profile, 'tutorialPracticeStart');
  await profile.locator('#courseTree [role=status]',{hasText:'账号进度已同步'}).waitFor();
  await click(profile,'courseSkip');
  await profile.click('[data-chapter=tower]');
  await profile.keyboard.down('d');
  await profile.locator('#tutorialCoach strong',{hasText:'打开通路'}).waitFor();
  await profile.keyboard.up('d');
  await click(profile,'courseTree');
  await profile.locator('#courseTree [role=status]',{hasText:'账号进度已同步'}).waitFor();
  await profile.evaluate(()=>{for (const key of Object.keys(localStorage)) if(key.startsWith('lx.training.'))localStorage.removeItem(key);});
  await profile.reload();
  await closeBulletin(profile);
  await click(profile,'tutorialPracticeStart');
  await profile.locator('[data-chapter=tower]',{hasText:'1/3'}).waitFor();
  await profile.click('[data-chapter=tower]');
  await profile.locator('#tutorialCoach strong',{hasText:'打开通路'}).waitFor();
  console.log('backend override, account isolation, training sync and reset ok');
  await profile.close();
}

async function checkPersonalInbox() {
  const player = await browser.newPage({storageState: playerStorage, viewport:{width: 844, height: 390}, hasTouch:true});
  player.setDefaultTimeout(12000);
  player.on('pageerror', e => errors.push(e.message));
  await player.goto(url);
  await closeBulletin(player);
  const badge = (n: number) => player.locator('.noticeBell b[data-personal="' + n + '"]');
  await badge(7).waitFor();
  await player.tap('.noticeBell');
  const list = player.locator('#notificationPane .readerItem');
  const body = player.locator('.privateBody');
  const read = player.locator('#notificationPane .markRead');
  async function confirmRead(action: 'readNotification' | 'readNotice') {
    const [response] = await Promise.all([
      player.waitForResponse(r => r.url() === backend + '/profile' &&
        r.request().method() === 'POST' && r.request().postDataJSON().action === action),
      read.tap(),
    ]);
    assert.equal(response.status(), 200, action + ' HTTP ' + response.status());
  }
  await body.waitFor();
  assert.equal(await list.count(), 7);
  assert.equal(await list.filter({ hasText: '奖励到账' }).count(), 3);
  assert.match(await body.innerText(), /批量赠送.*3 金币.*85 → 88/s);
  assert.equal(await badge(7).count(),1,'仅选中不应标为已读');
  for (const [i, title] of ['批量赠送','发放测试','组队活动','活动奖励','仅本地测试','已更新地图说明'].entries()) {
    await list.filter({hasText:title}).first().tap();
    if (title === '组队活动') {
      assert.equal(await body.textContent(), '组队活动 <b>明天</b> 开始。');
      assert.equal(await body.locator('b').count(), 0);
    }
    await confirmRead('readNotification');
    await badge(6-i).waitFor();
    await read.filter({hasText:/^已读$/}).waitFor();
    assert.ok(await read.isDisabled());
  }
  await player.getByRole('button',{name:'查看原建议'}).tap();
  const feedback = player.locator('#feedbackPane');
  await feedback.locator('#suggestionDetail').waitFor();
  assert.deepEqual(await feedback.locator('.suggestionReply:not(.mine) p').allTextContents(),
    ['已更新地图说明。','收到 <em>建议</em>，已记录。']);
  assert.equal(await feedback.locator('.suggestionReply p em').count(),0);
  assert.equal(await feedback.locator('.readerItem').count(),1);
  assert.equal(await feedback.locator('.suggestionOriginal h3').textContent(), '改进大厅');
  assert.equal(await feedback.evaluate(el => el.clientWidth >= el.scrollWidth &&
    el.querySelector('.readerRail')!.getBoundingClientRect().right <=
    el.querySelector('.readerDetail')!.getBoundingClientRect().left), true);
  await feedback.getByRole('button',{name:'补充信息'}).tap();
  await feedback.locator('textarea').fill('手机已确认。');
  await feedback.getByRole('button',{name:'发送补充'}).tap();
  await feedback.locator('.suggestionReply.mine p',{hasText:'手机已确认。'}).waitFor();
  await player.reload();
  await closeBulletin(player);
  await badge(1).waitFor();
  await player.tap('.noticeBell');
  await body.waitFor();
  await list.filter({hasText:'已记录'}).first().tap();
  assert.match(await body.innerText(), /已记录/);
  await confirmRead('readNotification');
  await badge(1).waitFor({state:'detached'});
  await player.locator('.noticeTab', {hasText:'全服'}).tap();
  await player.locator('#notificationPane .readerItem[data-priority=basic]').first().tap();
  await confirmRead('readNotice');
  await read.filter({hasText:/^已读$/}).waitFor();
  assert.ok(await read.isDisabled());
  await player.reload();
  await closeBulletin(player);
  await player.tap('.noticeBell');
  await player.locator('.noticeTab',{hasText:'全服'}).tap();
  await player.locator('#notificationPane .readerItem[data-priority=basic]').first().tap();
  await read.filter({hasText:/^已读$/}).waitFor();
  assert.ok(await read.isDisabled());
  await player.close();
}

async function checkPolls() {
  const path = backend + '/admin/api/publications';
  const headers = { authorization:'Bearer ' + adminToken };
  const content = { title:'投票测试', body:'选择一项', action:'poll', options:['红色','蓝色'], popup:'open', repeatRead:true };
  const publish = async (edition?: object, article: object = content) => {
    const response = await fetch(path, { method:'POST', headers,
      body:JSON.stringify({ kind:'notice', content:article, visible:!edition, ...edition }) });
    assert.equal(response.status, 200);
    return response.json();
  };
  const page = await open(url);
  await click(page, 'accounts');
  await page.fill('#gameName', '投票玩家');
  await page.fill('#gamePass', 'smoke-' + Date.now());
  await page.click('#accountForm [type=submit]');
  await page.locator('#recoveryCode').waitFor();
  const copy = { title:'复制测试', body:'请复制', action:'copy', copy:'<b>纯文本</b>', popup:'once' };
  const inboxPoll = { ...content, title:'详情投票', popup:undefined, repeatRead:undefined };
  const inboxVersion = await publish(undefined, inboxPoll);
  const copyVersion = await publish(undefined, copy);
  const poll = await publish();
  const log = async () => (await fetch(path + '?id=' + poll.id + '&votes', {headers})).json();
  const guest = await browser.newPage({viewport:{width:667,height:375}});
  guest.setDefaultTimeout(12000);
  await guest.addInitScript(markCelebrationSeen);
  try {
    await guest.goto(url);
    await guest.locator('#dailyNotice .noticePoll [data-action=signIn]').waitFor();
    assert.ok(await guest.getByRole('button',{name:'红色'}).isDisabled());
    await guest.click('#modal .close');
    const text = guest.locator('#modal[open] #dailyNotice .copyText strong');
    assert.equal(await text.textContent(), copy.copy);
    assert.equal(await text.locator('b').count(), 0);
    await guest.click('#modal .close');
    await guest.reload();
    await guest.locator('#dailyNotice .noticePoll [data-action=signIn]').waitFor();
    await guest.click('#modal .close');
    await guest.locator('#modal').waitFor({state:'hidden'});
    await page.reload();
    const popup = page.locator('#modal[open] #dailyNotice');
    await popup.getByRole('button', {name:'红色'}).click();
    await popup.getByRole('button', {name:'蓝色'}).click();
    assert.deepEqual((await log()).entries, []);
    const receipt = page.waitForResponse(r => r.url() === backend + '/profile' && r.request().method() === 'POST' &&
      r.request().postDataJSON().action === 'readNotice' && r.request().postDataJSON().id === poll.id);
    await popup.locator('.pollConfirm').click();
    assert.ok((await receipt).ok());
    await popup.locator('.chosen', {hasText:'100%'}).waitFor();
    assert.equal(await popup.locator('.pollResult').count(), 2);
    const refresh = popup.getByRole('button',{name:'刷新结果'});
    const compact = () => refresh.evaluate(el => el.clientWidth < el.parentElement!.clientWidth / 2 &&
      getComputedStyle(el).textDecorationLine.includes('underline') &&
      !getComputedStyle(el).fontFamily.includes('ImpactSC') && getComputedStyle(el).fontWeight === '400');
    assert.ok(await compact());
    if (process.env.POLL_PREVIEW) await popup.screenshot({path:process.env.POLL_PREVIEW+'/player.png'});
    await refresh.click();
    await popup.locator('.chosen').waitFor();
    const { entries } = await log();
    assert.equal(entries.length, 1);
    assert.equal(entries[0].name, '投票玩家');
    assert.equal(entries[0].choice, 1);
    await checkPollSummary(browser, backend, adminToken, poll.id);
    await popup.locator('.noticeCard').click();
    await page.locator('#notificationPane .pollResult.chosen').waitFor();
    const pane = page.locator('#notificationPane');
    const read = pane.locator('.markRead:disabled',{hasText:'已读'});
    await read.waitFor();
    const item = pane.locator('.readerItem',{hasText:inboxPoll.title});
    await item.click();
    await pane.getByRole('button',{name:'红色'}).click();
    assert.equal(await item.getAttribute('aria-description'),'未读');
    await pane.locator('.pollConfirm').click();
    await read.waitFor();
    assert.equal(await item.getAttribute('aria-description'),'已读');
    assert.equal(await pane.locator('.pollResult').count(),2);
    await page.setViewportSize({width:667,height:375});
    await page.reload();
    await popup.locator('.pollResult.chosen').waitFor();
    assert.equal(await popup.locator('.pollConfirm').count(), 0);
    assert.ok(await compact());
    assert.ok(await popup.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  } finally {
    await guest.close();
    await page.close();
    await publish(poll);
    await publish(copyVersion, copy);
    await publish(inboxVersion, inboxPoll);
  }
}

async function checkAdmin() {
  // The panel expects a regular player with a suggestion before the admin registers as #2.
  if (ui.has('account')) {
    // Reuse the fixture, but give this independent suite its own minute's request budget.
    site.seed('DELETE FROM throttle');
  } else {
    const profile = await open(url);
    await register(profile);
    await profile.locator('#modal [data-action=back]').last().click();
    await submitSuggestion(profile);
    await profile.close();
  }
  const owner = await open(url);
  await click(owner, 'accounts');
  await owner.fill('#gameName', '本地管理');
  const originalPass = 'smoke-' + Date.now();
  await owner.fill('#gamePass', originalPass);
  await owner.click('#accountForm [type=submit]');
  await owner.locator('#recoveryCode').waitFor();
  await owner.locator('#modal [data-action=back]').last().click();
  const logGuest = await open(url);
  await logGuest.setViewportSize({ width: 667, height: 375 });
  assert.equal(await logGuest.locator('.noticeBell b').count(), 0);
  await checkPanel(browser,backend,adminToken);
  await logGuest.locator('.noticeBell b', { hasText: '1' }).waitFor();
  await click(logGuest, 'notice');
  await logGuest.locator('.releaseLog .readerItem.unread').waitFor();
  assert.equal(await logGuest.locator('.releaseLog .readerTools').evaluate(n => n.scrollWidth <= n.clientWidth), true);
  await logGuest.locator('#menuTitle .markAllRead').click();
  await logGuest.locator('.noticeBell b').waitFor({ state:'detached' });
  await logGuest.reload();
  await closeBulletin(logGuest);
  await click(logGuest, 'notice');
  await logGuest.locator('.noticeTab', { hasText: '更新日志' }).click();
  await logGuest.locator('.releaseLog .markRead:disabled:not(.pending)').waitFor();
  await logGuest.close();
  await checkPersonalInbox();
  await click(owner,'notice');
  await owner.locator('.noticeTab', { hasText:'个人' }).click();
  await owner.locator('#notificationPane .readerItem', {hasText:'组队活动'}).click();
  await owner.locator('.privateBody', {hasText:'组队活动'}).waitFor();
  assert.equal(await owner.locator('#notificationPane .readerItem').count(), 3);
  const readTab = async () => {
    const button = owner.locator('#menuTitle .markAllRead');
    await button.click();
    await owner.locator('#notificationPane .markRead:disabled:not(.pending)').waitFor();
    assert.equal(await owner.locator('#notificationPane .readerItem.unread').count(), 0);
    assert.ok(await button.isDisabled());
  };
  await readTab();
  assert.match(await owner.innerText('.privateBody'), /组队活动/);
  await owner.locator('.noticeTab.pending', {hasText:'全服'}).waitFor();
  await owner.locator('.noticeTab', { hasText:'全服' }).click();
  await owner.locator('#notificationPane h3',{hasText:'本地发布notice'}).waitFor();
  assert.equal(await owner.innerText('.notificationBody p'),'回归测试<em>纯文本</em>');
  assert.equal(await owner.locator('.notificationBody em').count(),0);
  await readTab();
  const logs = owner.locator('.noticeTab', {hasText:'更新日志'});
  await owner.locator('.noticeTab.pending', {hasText:'更新日志'}).waitFor();
  await logs.click();
  await owner.locator('.releaseLog h3',{hasText:'本地发布release'}).waitFor();
  assert.equal(await owner.locator('.releaseLog .readerDetail em').count(),0);
  assert.deepEqual(await owner.locator('.releaseLog .readerDetail li').allTextContents(), ['调整一', '调整二']);
  assert.equal(await owner.innerText('.releaseLog .readerDetail ol + p'), '下次见');
  assert.equal(await owner.innerText('.releaseLog td:last-child'), '12');
  assert.equal(await owner.locator('.releaseLog .readerItem.unread').count(), 1);
  await readTab();
  await owner.locator('.noticeBell b').waitFor({ state:'detached' });
  await owner.locator('.releaseLog .markRead:disabled:not(.pending)').waitFor();
  assert.equal(await logs.getAttribute('aria-description'), '暂无未读');
  await owner.keyboard.press('Escape');
  await click(owner,'notice');
  await logs.click();
  await owner.locator('.releaseLog .markRead:disabled:not(.pending)').waitFor();
  assert.equal(await owner.locator('.releaseLog .readerItem.unread').count(), 0);
  await owner.keyboard.press('Escape');
  console.log('admin panel and publication history ok');
  await click(owner, 'single');
  await owner.click('[data-format=solo]');
  await owner.click('[data-power="0"]');
  await click(owner, 'edit');
  assert.equal(await owner.getByLabel('人物名').inputValue(), CAST[0].alias);
  assert.equal(await owner.getByLabel('超能力名').inputValue(), CAST[0].ability);
  await owner.fill('#nameInput', '');
  await owner.fill('#abilityInput', '测试能力');
  await owner.click('#keepCard');
  await owner.locator('#signature', { hasText: '测试能力' }).waitFor();
  assert.equal(await owner.textContent('#callSign'), CAST[0].alias);
  await click(owner, 'edit');
  await owner.click('#resetCard');
  await owner.click('#keepCard');
  await owner.locator('#signature', { hasText: CAST[0].ability }).waitFor();
  await owner.click('[data-power="23"]');
  await click(owner, 'edit');
  await owner.fill('#nameInput', '新乌冬');
  await owner.fill('#abilityInput', '影分身');
  const buffer = await owner.locator('#sample').screenshot();
  await owner.setInputFiles('#pickFile', { name: 'test.png', mimeType: 'image/png', buffer });
  await owner.locator('#framing').waitFor();
  await owner.click('#keepCard');
  await owner.locator('#callSign', { hasText: '新乌冬' }).waitFor();
  const guest = await open(url);
  await click(guest, 'single');
  await guest.click('[data-format=solo]');
  await guest.click('[data-power="23"]');
  await guest.locator('#callSign', { hasText: '新乌冬' }).waitFor();
  const warm=guest.waitForResponse(r=>r.url().includes('/cards?manifest=1'));
  const fetched:string[]=[];
  guest.on('request',r=>{if(r.url().includes('/cards?ids='))fetched.push(r.url())});
  await guest.reload();
  assert.equal((await warm).status(),204);
  await closeBulletin(guest);
  await click(guest, 'single');
  await guest.click('[data-format=solo]');
  await guest.click('[data-power="23"]');
  await guest.locator('#callSign',{hasText:'新乌冬'}).waitFor();
  assert.equal(fetched.length,0);
  assert.equal(await guest.locator('#signature').textContent(), '影分身');
  assert.equal(await guest.locator('[data-action=edit]').count(), 0);
  await click(owner, 'edit');
  await owner.click('#resetCard');
  await owner.click('#keepCard');
  await owner.locator('#signature', { hasText: /^分身$/ }).waitFor();
  await guest.evaluate(() => window.dispatchEvent(new Event('online')));
  await guest.locator('#signature', { hasText: /^分身$/ }).waitFor();
  await click(owner, 'accounts');
  await owner.getByRole('button', {name:'战绩总览'}).click();
  await owner.locator('#cloudStats').waitFor();
  assert.equal(await owner.locator('#changePass,#managePlayers,#newCode,[data-action=logout]').count(), 0);
  await owner.click('#modal .close');
  await click(owner, 'settings');
  await click(owner, 'accountSettings');
  await owner.locator('.accountIdentity strong', { hasText: '本地管理' }).waitFor();
  await owner.click('#managePlayers');
  await owner.locator('#playerAdmin span', { hasText: '本地测试' }).waitFor();
  await owner.click('#modal [data-action=accountSettings]');
  owner.once('dialog', dialog => dialog.accept());
  await owner.click('#newCode');
  const oldCode = await owner.inputValue('#recoveryCode');
  assert.ok(oldCode);
  await owner.click('#modal [data-action=accountSettings]');
  await owner.click('#changePass');
  const nextPass = originalPass + '-new';
  await owner.fill('#accountForm [name=current]', originalPass);
  await owner.fill('#accountForm [name=pass]', nextPass);
  await owner.fill('#accountForm [name=repeat]', nextPass);
  await owner.click('#accountForm [type=submit]');
  assert.notEqual(await owner.inputValue('#recoveryCode'), oldCode);
  await owner.click('#modal [data-action=accountSettings]');
  await click(owner, 'logout');
  await owner.locator('.accountIdentity strong', { hasText: '游客' }).waitFor();
  assert.equal(await owner.locator('[data-action=edit],#changePass,#managePlayers,#newCode').count(), 0);
  await owner.click('#settingsLogin');
  await owner.fill('#gameName', '本地管理');
  await owner.fill('#gamePass', nextPass);
  await owner.click('#accountForm [type=submit]');
  await owner.locator('.accountIdentity strong', { hasText: '本地管理' }).waitFor();
  await click(owner, 'logout');
  await click(owner, 'closeSettings');
  await guest.close();
  await owner.close();
  console.log('editor, guest sync, reset and logout ok');
  console.log('registration and restore ok');
}

// A receipt lasts one second. Read the confirmed balance and activate the visible
// refund button in the same frame, before a slow 3D frame can expire the receipt.
async function checkArmorRefund(page: Page) {
  const receipt = await page.waitForFunction(() => {
    const balance = document.querySelector<HTMLElement>('#balance');
    const button = document.querySelector<HTMLButtonElement>('#refundBuy');
    if (!balance?.getClientRects().length || balance.innerText !== '300' || !button || button.disabled) return;
    const { x, y, width, height } = button.getBoundingClientRect();
    if (!width || !height || !button.contains(document.elementFromPoint(x + width / 2, y + height / 2))) return;
    const label = button.innerText;
    button.click();
    return label;
  });
  assert.match((await receipt.jsonValue()) ?? '', /550/);
  await page.locator('#balance', { hasText: '850' }).waitFor();
  assert.ok(await page.isDisabled('#refundBuy'));
}

async function checkGames() {
  for (const mode of games) {
    console.time(mode);
    const a = await open(url + '?debug=1'),
      b = await open(url);
    let frames = 0,
      restored = false,
      latest: import('../../shared/protocol').Frame | undefined;
    const transfers = new Set<string>();
    const sent: Input[] = [];
    b.on('websocket', (ws) => {
      const isGame = ws.url() === site.game;
      let serial = 0;
      if (isGame) ws.once('framesent', ({payload}) => {
        const hello = JSON.parse(payload.toString());
        assert.deepEqual(Object.keys(hello).sort(), ['serverRTC', 'ticket', 'type']);
        assert.equal(hello.serverRTC, true);
        assert.equal(hello.type, 'enter');
        assert.ok(typeof hello.ticket === 'string' && hello.ticket.length > 0);
        transfers.add(hello.ticket);
      });
      const decoder = new Receiver();
      ws.on('framesent', ({ payload }) => {
        if (typeof payload === 'string' && !payload.startsWith('~') && JSON.parse(payload).type === 'resume') restored = true;
        if (mode === 'solo' && isGame && typeof payload !== 'string' && !isProbe(payload)) {
          const input = readInput(payload, ++serial);
          assert.ok(input);
          sent.push(input);
        }
      });
      ws.on('framereceived', ({ payload }) => {
        if (typeof payload === 'string' || isProbe(payload)) return;
        assert.ok(isGame, '战斗指令必须直接经游戏连接下发');
        latest = decoder.decode(payload);
        if (!latest) errors.push('lost baseline');
        frames++;
      });
    });
    const extra = mode === 'tower' || mode === 'bomb' ? await open(url) : undefined;
    for (const [i, page] of (extra ? [a,b,extra] : [a,b]).entries()) {
      await click(page, 'accounts');
      await page.fill('#gameName', mode + i);
      await page.fill('#gamePass', 'smoke-' + Date.now());
      await page.click('#accountForm [type=submit]');
      await page.locator('#recoveryCode').waitFor();
      await page.locator('#modal [data-action=back]').last().click();
    }
    if (mode === 'solo') {
      await click(b, 'settings');
      await click(b, 'bindings');
      await b.check('[name=castMode][value=click]');
      await b.click('#saveKeys');
      await b.locator('#saveKeys').waitFor({state:'detached'});
      await click(b, 'closeSettings');
      // 延迟超过心跳间隔，验证首包始终带入场票，刷新返房同样适用。
      for (const page of [a, b]) {
        await page.route('**/profile', async route => {
          if (route.request().postDataJSON()?.action === 'admit') await page.waitForTimeout(1250);
          await route.continue();
        });
      }
    }
    if (mode === 'tower') {
      await click(b, 'settings');
      await b.click('#themeToggle');
      await click(b, 'closeSettings');
    }
    for (const page of [a,b]) {
      await click(page, 'multi');
    }
    await click(a, 'host');
    await a.click('[data-format=' + mode + ']');
    if (mode === 'tower' || mode === 'duel') await a.click('[data-policy=public]');
    if (extra) await a.click('[data-level="2"]');
    await click(a, 'create');
    const code = await a.locator('.invite strong').innerText();
    if (mode === 'tower' || mode === 'duel') {
      const card = b.locator('[data-code="' + code + '"]');
      await card.waitFor();
      assert.match(await card.innerText(), mode === 'duel' ? /1v1 单挑/ : /推塔/);
      assert.match(await card.innerText(), mode === 'duel' ? /1 \/ 2 人/ : /1 \/ 6 人/);
      await card.click();
    } else {
      await click(b, 'manual');
      await click(b, 'online');
      await b.fill('#roomCode', code);
      await click(b, 'join');
    }
    if (mode === 'solo') {
      for (const { p, alias, ability } of CAST) {
        const labels = a.locator('[data-pick="' + p + '"] span');
        assert.deepEqual(await labels.allTextContents(), [alias, ability]);
        assert.ok(await labels.evaluateAll(nodes => nodes.every(node => node.scrollWidth <= node.clientWidth)));
      }
    }
    await a.locator('.seats .seat').nth(1).waitFor();
    assert.equal(await a.locator('.seats .seat').count(), 2);
    assert.equal(await a.locator('.seat canvas').count(), 2);
    await b.locator('.seats .seat').nth(1).waitFor();
    assert.match(await b.innerText('.seat:not(.current) small'), /房主/);
    assert.match(await b.innerText('.seat.current small'), /你/);
    if (mode === 'duel') {
      assert.equal(await b.locator('[data-action=switchTeam]').count(), 0);
      assert.equal(await a.locator('.seats .seat').count(), 2);
    }
    if (mode === 'tower') {
      await b.locator('[data-pick="4"]').click({button:'right'});
      await b.locator('#heroInspect .heroName').waitFor();
      await b.keyboard.press('Escape');
      assert.ok(await b.isVisible('#castPicks'));
    }
    await a.click('[data-pick="0"]');
    await b.click('[data-pick="' + (mode === 'solo' ? CHARLOTTE : 23) + '"]');
    await click(a,'lockRole');
    await b.locator('.seat[data-slot=ready] b').waitFor();
    if (mode === 'tower') {
      await b.locator('[data-pick="0"]:disabled canvas').click({button:'right',force:true});
      await b.locator('#heroInspect[open] .heroName').waitFor();
      await b.keyboard.press('Escape');
    }
    await click(b,'lockRole');
    await b.locator('#queueStatus',{hasText:'秒后自动开战'}).waitFor();
    await b.locator('#game').waitFor();
    await a.locator('#battleLine .playerFace').first().waitFor();
    if (mode==='bomb') {
      await a.locator('[data-buy="1"]').hover();
      assert.match(await a.innerText('#itemPreview'),/受到伤害/);
      assert.equal(await a.innerText('#balance'),'850');
      await a.click('[data-buy="1"]');
      await checkArmorRefund(a);
    }
    if (mode === 'dispatch') {
      await b.locator('#postalMap').waitFor();
      assert.equal(await b.locator('#postalMap canvas').count(), 2);
      await b.keyboard.press('b');
      await b.locator('#store').waitFor();
      await click(b, 'ready');
    }
    if (mode === 'bomb' || mode === 'tower' || mode === 'freight') await click(b, 'ready');
    await a.locator('#debugButton').waitFor();
    assert.equal(await b.locator('#debugButton').isVisible(), false);
    await a.click('#debugButton');
    await a.locator('#netDebug').waitFor();
    await b.reload();
    await b.locator('#game').waitFor();
    assert.ok(restored);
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
      assert.match(await b.locator('#liveRows .mine td').nth(1).innerText(), /^\d+ \/ \d+ \/ \d+$/);
      await b.keyboard.up('Tab');
    }
    assert.equal(transfers.size, 2, '开战、重连都必须另领一次性对局票');
    if (mode === 'tower') {
      const before = frames;
      await b.keyboard.press('F8');
      assert.equal(await b.locator('html[data-black]').count(), 1);
      await b.waitForTimeout(650);
      assert.ok(frames > before, 'room snapshots continue during blackout');
      await b.keyboard.press('F8');
    }
    if (extra) {
      await click(extra, 'multi');
      if (mode === 'tower') {
        await extra.click('[data-code="' + code + '"][data-playing=true]');
      } else {
        await click(extra, 'manual');
        await click(extra, 'online');
        await extra.fill('#roomCode', code);
        await click(extra, 'join');
      }
      await extra.locator('#liveChoices').waitFor();
      if (mode==='bomb') {
        await click(extra,'watch');
        await extra.locator('#game.spectating').waitFor();
        await extra.locator('#watchState', { hasText: '旁观 · 禁言' }).waitFor();
        await extra.locator('#battleLine .watching').waitFor();
        assert.ok(await extra.locator('#fastHold').isHidden());
        await extra.keyboard.press('Enter');
        assert.ok(await extra.locator('#chat').isHidden());
      } else {
        await extra.locator('[data-takeover]').first().click({button:'right'});
        await extra.locator('#heroInspect .heroName').waitFor();
        await extra.locator('#heroInspect .galleryBack').click();
        assert.ok(await extra.isVisible('#liveChoices'));
        await extra.locator('[data-takeover]').first().click();
        await extra.locator('#game').waitFor();
        async function checkBoard(page: typeof b, mine: number) {
          await page.keyboard.down('Tab');
          await page.locator('#liveRows .mine td', { hasText: '你 · tower' + mine }).waitFor();
          for (const nickname of ['tower0', 'tower1', 'tower2'])
            await page.locator('#liveRows td', { hasText: nickname }).waitFor();
          await page.keyboard.up('Tab');
        }
        await checkBoard(b, 1);
        async function mute(label: string) {
          await b.keyboard.down('Tab');
          await b.locator('#liveRows td',{hasText:'tower0'}).click({button:'right'});
          await b.keyboard.up('Tab');
          await b.locator('#heroInspect button',{hasText:label}).click();
        }
        await mute('本局屏蔽发言');
        await a.keyboard.press('Enter');
        await a.fill('#chatInput','仅自己可见');
        await a.press('#chatInput','Enter');
        await a.locator('#chatLog',{hasText:'仅自己可见'}).waitFor({state:'attached'});
        await a.waitForTimeout(900);
        assert.doesNotMatch(await b.innerText('#chatLog'),/仅自己可见/);
        assert.doesNotMatch(await b.innerText('#messageFeed'),/仅自己可见/);
        await mute('取消屏蔽发言');
        await a.fill('#chatInput','恢复可见');
        await a.press('#chatInput','Enter');
        await b.locator('#messageFeed',{hasText:'恢复可见'}).waitFor();
        assert.match(await b.innerText('#chatLog'),/恢复可见/);
        await extra.reload();
        await extra.locator('#game').waitFor();
        await checkBoard(extra, 2);
      }
      await extra.close();
    }
    await a.close();
    const start = frames;
    await b.mouse.click(790, 340, {button:'right'});
    if (mode === 'freight') {
      assert.match(await b.locator('#freightPanel').innerText(), /盗贼/);
      await b.locator('#frAct').waitFor();
    }
    const until = Date.now() + 7000;
    while (!(frames - start >= 5 && (latest?.state.time ?? 0) > 0.4) && Date.now() < until)
      await b.waitForTimeout(100);
    assert.ok(latest && latest.state.time > 0.4, 'Server clock must advance through countdown');
    assert.ok(frames - start >= 5);
    assert.equal(latest.people[0][latest.people[0][0]===null?2:fighterFields.indexOf('human')], false);
    assert.equal(latest.people[1][fighterFields.indexOf('human')], true);
    assert.ok(await b.locator('#game').isVisible());
    if (mode === 'bomb') {
      await b.keyboard.press('b');
      await b.click('[data-buy="1"]');
      await checkArmorRefund(b);
      await b.keyboard.press('b');
    }
    if (mode === 'solo') {
      sent.length = 0;
      await b.keyboard.press('q');
      await b.keyboard.press('z');
      await b.keyboard.press('e');
      await b.waitForTimeout(160);
      assert.deepEqual(sent.flatMap(input => input.keys), [], '账号重连后点击模式的预览和取消都不发技能');
      await b.mouse.down();
      await b.waitForTimeout(350);
      await b.mouse.up();
    } else await b.keyboard.press('q');
    const seen = () => latest && isWorldFrame(latest) && (mode === 'solo'
      ? latest.beasts.some(v => v.owner === 1 && v.beast === 'wolf')
      : latest.doubles.some(v => v.owner === 1));
    const deadline = Date.now() + 3000;
    while (!seen() && Date.now() < deadline) await b.waitForTimeout(50);
    assert.ok(seen(), mode + ' 同步狼王或分身');
    if (mode === 'solo') {
      assert.deepEqual(sent.flatMap(input => input.keys), ['e']);
      assert.ok(sent.find(input => input.casts.e));
      assert.ok(sent.every(input => !input.attack), '按住确认键不应附带普攻');
    }
    await b.keyboard.press(mode === 'solo' ? 'q' : 'e');
    if (mode === 'solo') await b.mouse.click(790, 340);
    await b.waitForTimeout(200);
    assert.deepEqual(errors, []);
    console.timeEnd(mode);
    await b.close();
  }
}

const checks: Record<PageGroup, () => Promise<void>> = {
  default: () => checkDefaultServer(browser),
  startup: checkStartup,
  activity: () => checkMatchActivity(browser, url),
  theme: async () => { await checkTheme(browser, html.href, url); await checkWireCarrier(browser, html.href); },
  training: async () => {
    await checkTraining(browser, html.href);
    await checkPointMovement(browser, html.href);
    await checkSharedBindings(browser, html.href);
  },
  slider: () => checkRuleChoices(browser, url),
  orientation: () => checkOrientation(browser, url),
  touch: () => checkTouch(browser, url),
  terrain: () => checkTerrain(browser, url),
  ending: async () => { await checkEnding(browser, url); await checkPageUpdate(browser, url); },
  'city-lobby': () => checkCityLobby(browser, url),
  offline: checkOffline,
  links: checkLinks,
  rooms: checkRooms,
  account: checkAccount,
  admin: checkAdmin,
  turnstile: () => checkTurnstile(browser, url),
  polls: checkPolls,
  alerts: () => checkAlerts(browser, url, backend, adminToken),
};

try {
  // Keep fixture order stable, particularly player registration before admin and games.
  for (const name of Object.keys(checks) as PageGroup[]) {
    if (!ui.has(name)) continue;
    console.time(name);
    await checks[name]();
    assert.deepEqual(errors, []);
    console.timeEnd(name);
  }
  await checkGames();
} finally {
  await site.stop();
}
