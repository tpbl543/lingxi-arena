import { readFileSync } from 'node:fs';
// Run against the local production build and two independent browser contexts.
import type { Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { startSite } from './site';
import { rankProgress, rankProgressMarkup } from '../src/render/rank-result';
import { closeBulletin } from './bulletin.ts';
import { bindMovement } from './movement';
import { competitiveModes, modeNames } from '../../shared/modes';

const site = await startSite();
const { browser, url } = site;
const click = (p: Page,a: string) => p.locator('[data-action='+a+']:visible').first().click();
const errors: string[] = [];
async function player(name: string) {
  const p = await browser.newPage({viewport:{width:1360,height:860}});
  p.setDefaultTimeout(13000);
  p.on('pageerror',e => errors.push(e.message));
  await p.goto(url + '?debug=1');
  await closeBulletin(p);
  await click(p,'accounts');
  await p.fill('#gameName',name);
  await p.fill('#gamePass','test-career-123');
  await p.click('#accountForm [type=submit]');
  await p.locator('#recoveryCode').waitFor();
  await p.locator('#modal [data-action=back]').last().click();
  return p;
}
async function round(a: Page, b: Page) {
  for (const p of [a,b]) await click(p,'lockRole');
  await a.locator('#game').waitFor();
  await b.locator('#game').waitFor();
  await a.waitForTimeout(3200);
  await a.keyboard.down('d');
  await a.waitForTimeout(2150);
  await a.keyboard.up('d');
  await a.keyboard.down('j');
  await Promise.all([a, b].map(async p => {
    const word = p.locator('.finalCut.struck strong');
    await word.waitFor({timeout:32000});
    assert.equal(await word.textContent(), p === a ? 'KO' : '被 KO');
    assert.ok(await p.locator('.resultActions').isHidden());
    assert.ok(await p.locator('.skipCut').evaluate(el => el.getBoundingClientRect().width < innerWidth / 3));
    if (process.env.CAREER_PREVIEW) {
      await p.waitForTimeout(235);
      await p.screenshot({path:process.env.CAREER_PREVIEW.replace('.png', p === a ? '-ko.png' : '-knocked-out.png')});
    }
    // Capturing the preview can take longer than the KO hold on a slow GPU.
    if (p === b && (!process.env.CAREER_PREVIEW || await word.isVisible())) await p.keyboard.press('Escape');
  }));
  await a.locator('.resultActions').waitFor({timeout:32000});
  await a.keyboard.up('j');
  await b.locator('.resultActions').waitFor();
  await a.locator('#menuTitle.winnerTitle').waitFor();
  assert.equal(await b.locator('.winnerTitle,.victorySeal').count(),0);
  await a.locator('.victorySeal').waitFor({state:'detached'});
  await a.locator('#earned',{hasText:'熟练度'}).waitFor();
  console.log(await a.innerText('#earned'));
}
try {
  const a = await player('小满'), b = await player('白露');
  await click(a,'accounts');
  const season = a.locator('#career .seasonSummary');
  const account = a.locator('#career header .accountGrowth');
  await season.waitFor();
  assert.doesNotMatch(await a.innerText('#career nav'), /角色成长|宿敌/);
  assert.match(await account.innerText(), /Lv\.1[\s\S]*还差 100 经验/);
  assert.equal(await a.locator('#career [data-ladder]').count(), competitiveModes.length);
  assert.equal(await a.locator('#modal').evaluate(el=>el.getBoundingClientRect().width===innerWidth && el.getBoundingClientRect().height===innerHeight),true);
  for (const mode of competitiveModes) {
    await a.click('#career [data-ladder='+mode+']');
    assert.equal(await season.locator('h3').innerText(), modeNames[mode]);
    assert.equal(await a.locator('.duelRivals').count(), mode === 'duel' ? 1 : 0);
  }
  assert.match(await season.innerText(), /距离白银还差 100 分/);
  for (const [width,height] of [[844,390],[568,320],[390,844],[320,568],[1360,860]]) {
    await a.setViewportSize({width,height});
    const fits = await a.locator('#career').evaluate(root => {
      const [list, panel, header, xp, bar, current] = [
        '.ladderPicks', '.seasonSummary', 'header', '.accountGrowth',
        '.seasonSummary [role=progressbar]', '[data-ladder=duel]',
      ].map(selector => root.querySelector(selector)!.getBoundingClientRect());
      return root.scrollWidth <= root.clientWidth + 1 && list.right <= panel.left &&
        xp.left >= header.left && xp.right <= header.right + 1 && header.bottom <= list.top &&
        bar.width > 80 && bar.right <= panel.right && bar.bottom <= panel.bottom &&
        current.top >= list.top - 1 && current.bottom <= list.bottom + 1;
    });
    assert.ok(fits, '等级、左侧模式列表和右侧段位条应完整显示 ' + width + '×' + height);
    if (process.env.CAREER_PREVIEW) await a.locator('#modal').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-empty-'+width+'.png')});
  }
  await a.click('#career [data-tab="5"]');
  await a.locator('#cloudStats .winCount').waitFor();
  assert.equal(await season.isVisible(), false);
  await a.click('#modal .close');
  await a.click('#openLooks');
  await a.click('#closet [data-section=mastery]');
  await a.click('[data-character="23"]');
  assert.match(await a.innerText('.personalFeat'),/真假难辨/);
  assert.equal(await a.locator('#closet select').count(),0);
  assert.equal(await a.locator('#closet [data-character]').count(),25);
  for (const [width,height] of [[844,390],[390,844],[1360,860]]) {
    await a.setViewportSize({width,height});
    await a.click('[data-character="24"]');
    assert.ok(await a.locator('#closet').evaluate(el=>{
      const cards=Array.from(el.querySelectorAll('[data-character]'),b=>b.getBoundingClientRect());
      return el.scrollWidth<=el.clientWidth+1 && cards.every((b,i)=>cards.slice(i+1).every(other=>
        b.right<=other.left+1 || other.right<=b.left+1 || b.bottom<=other.top+1 || other.bottom<=b.top+1));
    }));
  }
  for (let power=0;power<25;power++) {
    await a.click('[data-character="'+power+'"]');
    await a.click('[data-preview="100"]');
    await a.locator('.passArt canvas[data-skin=star]').waitFor();
  }
  await a.click('[data-character="23"]');
  if (process.env.CAREER_PREVIEW) await a.locator('#closet').screenshot({path:process.env.CAREER_PREVIEW});
  await a.click('[data-preview="5"]');
  await a.locator('.stars').waitFor();
  await a.click('[data-preview="100"]');
  await a.locator('.passArt.legend .featMark').waitFor();
  if (process.env.CAREER_PREVIEW) {
    await a.waitForTimeout(850);
    await a.locator('#closet').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-legend.png')});
    await a.setViewportSize({width:390,height:844});
    await a.locator('#closet').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-phone.png')});
    await a.setViewportSize({width:1360,height:860});
  }
  await a.keyboard.press('Escape');
  await click(a,'accounts');
  await a.click('[data-tab="2"]');
  await a.click('#career [data-character="6"]');
  await a.locator('.careerBody .careerHeading strong').waitFor();
  assert.equal(await a.locator('#closet[open]').count(), 0);
  await a.click('[data-tab="1"]');
  await a.fill('#career input','白露');
  await a.click('#career form button');
  await a.locator('[data-remove]').waitFor();
  await a.click('#modal .close');
  await bindMovement(a, 'dj');
  for (const p of [a,b]) {
    await click(p,'competitive');
    await p.click('[data-format=duel]');
    await click(p,'quick');
  }
  await click(a,'match');
  await a.locator('#queueStatus').waitFor();
  await click(b,'match');
  await a.click('[data-pick="0"]');
  await b.click('[data-pick="1"]');
  await a.click('#draftWardrobe');
  assert.equal(await a.locator('#closet .compactCloset .growthName h2').count(),1);
  assert.equal(await a.locator('#closet .visitShop,#closet .growthList,#closet select').count(),0);
  await a.locator('#tierSelect button').nth(1).click();
  await a.locator('.growthAction button:disabled').waitFor();
  await a.keyboard.press('Escape');
  await round(a,b);
  const bundle = a.locator('#menuTitle .creditBundle b').first();
  await bundle.waitFor();
  assert.match(await bundle.innerText(), /^\+\d+$/);
  assert.match(await a.innerText('#earned'),/\+40/);
  assert.deepEqual(await a.locator('#menuTitle [data-currency]').evaluateAll(nodes => nodes.map(n => n.getAttribute('data-currency'))),
    ['coins', 'diamonds', 'fragments', 'crystals']);
  assert.equal(await a.locator('#earned .resultWallet').count(), 0);
  assert.ok(await a.locator('#menuTitle .resultWallet').evaluate(el => {
    const box = el.getBoundingClientRect();
    return box.left > innerWidth / 2 && box.right <= innerWidth && box.top < innerHeight * .2;
  }));
  assert.match(await a.innerText('#earned .resultXp'), /账号经验.*\+10/s);
  const track = a.locator('#earned .resultRank [role=progressbar]');
  assert.equal(await track.getAttribute('aria-valuenow'), '40');
  assert.match(await a.innerText('#earned'), /距离白银还差 60 分/);
  const gain = a.locator('#earned .rankDelta[data-change=gain]');
  assert.equal(await gain.innerText(), '+40');
  assert.equal(await gain.evaluate(el => getComputedStyle(el).animationName), 'rankGainArrival');
  assert.equal(await b.locator('#earned .rankDelta[data-change=gain]').count(), 0);
  for (const [page, medal] of [[a, 'gold'], [b, 'silver']] as const) {
    assert.equal(await page.locator('#medal section.mvpSelf .mvpBadge[data-medal=' + medal + '] svg').count(), 1);
    assert.equal(await page.locator('.matchStandings .standingsEntry').count(), 2);
  }
  assert.equal(await a.innerText('#medal .duelSeries b'),'1 ∶ 0');
  assert.equal(await b.innerText('#medal .duelSeries b'),'0 ∶ 1');
  if (process.env.CAREER_PREVIEW) {
    await a.screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-credit.png')});
    await a.waitForTimeout(1000);
    await a.locator('#modal').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-duel.png')});
    for (const [width,height] of [[844,390],[320,660],[1360,860]]) {
      await a.setViewportSize({width,height});
      assert.ok(await a.locator('#menuTitle').evaluate(title => {
        const money = title.querySelector('.resultWallet')!.getBoundingClientRect();
        return money.left >= 0 && money.right <= innerWidth && title.scrollWidth <= title.clientWidth + 1;
      }));
      await a.screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-result-'+width+'.png')});
    }
  }
  await bundle.waitFor({state:'detached'});
  assert.ok(Number(await a.innerText('#menuTitle [data-currency=coins]>span')) > 0);
  // Sample the real promotion animation on the results panel, without
  // requiring three more matches or changing a player's score.
  const [full, reset, final] = await a.locator('#earned').evaluate((panel, html) => {
    panel.insertAdjacentHTML('beforeend', html);
    const preview = panel.lastElementChild!;
    const fill = preview.querySelector('i')!;
    const animation = fill.getAnimations()[0];
    const { delay, duration } = animation.effect!.getTiming();
    animation.pause();
    const values = [.5, .6, 1].map(part => {
      animation.currentTime = delay! + Number(duration) * part;
      return new DOMMatrix(getComputedStyle(fill).transform).a;
    });
    preview.remove();
    return values;
  }, rankProgressMarkup(rankProgress(105, 70), true));
  assert.ok(full === 1 && reset === 0 && Math.abs(final - .05) < .001);
  assert.equal(await a.locator('.resultActions [data-action=requeue], .resultActions [data-action=rotate]').count(), 0);
  await a.click('[data-action=rematch]');
  await a.locator('#queueStatus').waitFor();
  assert.match(await a.innerText('#menuTitle'), /^竞技匹配\s+搜索范围/);
  assert.equal(await a.locator('.draftDuel').count(), 0);
  assert.ok(await b.locator('.resultActions').isVisible());
  await b.click('[data-action=rematch]');
  for (const [page, score] of [[a, '1 ∶ 0'], [b, '0 ∶ 1']] as const) {
    assert.equal(await page.innerText('.seats .draftDuel b'), score);
    assert.match(await page.innerText('#menuTitle'), /^竞技匹配(?:\s|$)/);
    assert.ok(await page.locator('.seats .seat').first().evaluate(el => el.classList.contains('current')));
  }
  if (process.env.CAREER_PREVIEW) await b.locator('#modal').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-draft.png')});
  await round(a,b);
  assert.equal(await a.innerText('#battleLine .duelSeries b'),'1 ∶ 0');
  assert.equal(await a.innerText('#medal .duelSeries b'),'2 ∶ 0');
  assert.match(await a.innerText('#medal .duelSeries small'),/第 2 局.*你已连胜 2 局/);
  assert.equal(await b.innerText('#medal .duelSeries b'),'0 ∶ 2');
  if (process.env.CAREER_PREVIEW) {
    await a.waitForTimeout(970);
    await a.locator('#modal').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-streak.png')});
  }
  assert.match(await a.innerText('#earned'),/距离白银还差 20 分/);
  assert.equal(await a.locator('#earned .rankDelta[data-change=gain]').count(), 1);
  await b.click('[data-action=rematch]');
  await a.click('[data-action=rematch]');
  await a.click('[data-pick="0"]');
  await b.click('[data-pick="23"]');
  await a.locator('#myPick',{hasText:'HP'}).waitFor();
  await a.getByRole('button', { name: '取消匹配' }).click();
  await b.getByRole('button', { name: '取消匹配' }).click();
  await Promise.all([a,b].map(async p => {
    // A reload may still offer the last seat while the two draft exits sync.
    // Defer recovery to open the career page, even if the seat already expired.
    const recover = p.locator('#recoverRoom');
    await p.addLocatorHandler(recover, async () => {
      await p.getByRole('button', { name: '稍后处理', exact: true }).click();
      await p.locator('#modal').waitFor({ state: 'hidden' });
    }, { times: 1 });
    await p.reload();
    await closeBulletin(p);
    await click(p,'accounts');
    await p.locator('#career .seasonSummary').waitFor();
    await p.removeLocatorHandler(recover);
  }));
  await a.click('#modal .close');
  await a.click('#openLooks');
  await a.click('#closet [data-section=mastery]');
  await a.click('#closet [data-character="0"]');
  assert.match(await a.getAttribute('#closet [role=progressbar]','aria-valuetext') ?? '', /^32 熟练度 · Lv.3$/);
  await a.keyboard.press('Escape');
  await click(a,'accounts');
  await a.click('[data-tab="2"]');
  await a.click('#career [data-character="0"]');
  await a.locator('.careerBody .standing', { hasText:'小满' }).waitFor();
  assert.equal(await a.locator('.careerBody .standing[data-place]').first().evaluate(el =>
    getComputedStyle(el).animationName), 'standingsArrival');
  await a.click('[data-tab="4"]');
  assert.match(await account.innerText(), /Lv\.1[\s\S]*还差 80 经验/);
  assert.equal(await account.locator('[role=progressbar]').getAttribute('aria-valuenow'),'20');
  await a.click('#career [data-ladder=city]');
  assert.match(await season.innerText(), /迁城之战[\s\S]*青铜[\s\S]*0 分/);
  assert.equal(await a.locator('.duelRivals').count(), 0);
  await a.click('#career [data-ladder=duel]');
  await a.locator('.rival').waitFor();
  if (process.env.CAREER_PREVIEW) {
    await a.waitForTimeout(700);
    await a.locator('#modal').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-season.png')});
  }
  assert.match(await season.innerText(), /80 分[\s\S]*排位场次\s*2 场/);
  assert.match(await a.innerText('.rival'),/白露[\s\S]*2 胜\s*0 负\s*0 平/);
  await a.click('[data-versus="0"]');
  await a.locator('.invite strong').waitFor();
  await b.getByRole('button', { name: '赛季战绩' }).click();
  await b.click('[data-accept="0"]');
  await a.locator('.seats .seat').nth(1).waitFor();
  await a.click('[data-pick="6"]');
  await b.click('[data-pick="7"]');
  for(const p of [a,b]) await click(p,'lockRole');
  await b.locator('#game').waitFor();
  await b.locator('#battleLine .duelSeries .duelHistory',{hasText:'0 ∶ 2'}).waitFor();
  assert.equal(await b.innerText('#battleLine .duelSeries b'), '0 ∶ 0');
  assert.match(await b.innerText('#battleLine .duelSeries small'),/第 1 局/);
  await a.keyboard.press('Escape');
  await a.click('#pauseMenu [data-action=settings]');
  await a.click('#settingsPanel [data-action=advanced]');
  const download = a.waitForEvent('download');
  await a.click('#exportDebug');
  const raw = readFileSync(await (await download).path(), 'utf8');
  const log: { entries: { traffic?: {ws?: { txBytes:number; rxBytes:number }} }[] } = JSON.parse(raw);
  assert.ok(log.entries.some(e => e.traffic?.ws?.txBytes));
  assert.ok(log.entries.some(e => e.traffic?.ws?.rxBytes));
  assert.doesNotMatch(raw, /小满|白露|admission|ticket|token|https?:|wss?:|test-career/i);
  assert.deepEqual(errors,[]);
  console.log('career, ranked duel, independent ranked requeue, draft, history and invitation ok');
} catch (e) {
  for (const p of browser.contexts().flatMap(ctx => ctx.pages()))
    console.error((await p.locator('#modal').textContent())?.slice(0,260), errors);
  throw e;
} finally {
  await site.stop();
}
