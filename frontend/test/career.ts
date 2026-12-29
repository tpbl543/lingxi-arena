import { readFileSync } from 'node:fs';
// Run against the local production build and two independent browser contexts.
import type { Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { startSite } from './site';
import { rankProgress, rankProgressMarkup } from '../src/render/rank-result';
import { closeBulletin } from './bulletin.ts';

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
  await a.locator('#cloudStats .winCount').waitFor();
  await a.click('#career [data-tab="0"]');
  await a.click('[data-character="23"]');
  assert.match(await a.innerText('.personalFeat'),/真假难辨/);
  assert.equal(await a.locator('#closet select').count(),0);
  assert.equal(await a.locator('#closet [data-character]').count(),25);
  assert.equal(await a.locator('#modal').evaluate(el=>el.getBoundingClientRect().width===innerWidth && el.getBoundingClientRect().height===innerHeight),true);
  for (const [width,height] of [[844,390],[390,844],[1360,860]]) {
    await a.setViewportSize({width,height});
    await a.click('[data-character="24"]');
    const summary = a.locator('#career header');
    assert.match(await summary.innerText(), /距离白银还差 100 分/);
    assert.ok(await summary.evaluate(header => {
      const box = header.getBoundingClientRect();
      const bar = header.querySelector('[role=progressbar]')!.getBoundingClientRect();
      return bar.width > 80 && bar.bottom <= box.bottom && bar.top >= box.top;
    }), '段位条完整显示在个人战绩页眉');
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
  await a.click('[data-tab="2"]');
  await a.click('[data-character="6"]');
  await a.locator('.careerBody .careerHeading strong').waitFor();
  await a.click('[data-tab="0"]');
  await a.locator('#closet [data-character="6"][aria-pressed=true]').waitFor();
  await a.keyboard.press('Escape');
  await a.click('[data-tab="1"]');
  await a.fill('#career input','白露');
  await a.click('#career form button');
  await a.locator('[data-remove]').waitFor();
  await a.click('#modal .close');
  for (const p of [a,b]) {
    await click(p,'play');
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
  assert.match(await a.innerText('#earned'),/\+40/);
  const track = a.locator('#earned [role=progressbar]');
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
    await a.waitForTimeout(970);
    await a.locator('#modal').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-duel.png')});
  }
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
  await a.click('[data-action=rematch]');
  await b.click('[data-action=rematch]');
  for (const [page, score] of [[a, '1 ∶ 0'], [b, '0 ∶ 1']] as const) {
    assert.equal(await page.innerText('.seats .draftDuel b'), score);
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
  assert.match(await a.innerText('#earned'),/不计排位/);
  assert.equal(await a.locator('#earned .rankDelta').count(), 0);
  await b.click('[data-action=rematch]');
  await a.click('[data-action=rematch]');
  await a.click('[data-pick="0"]');
  await b.click('[data-pick="23"]');
  await a.locator('#myPick',{hasText:'HP'}).waitFor();
  await a.locator('.picker [data-action=back]').click();
  await b.locator('.picker [data-action=back]').click();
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
    await p.locator('#career header h3').waitFor();
    await p.removeLocatorHandler(recover);
  }));
  await a.click('#career [data-tab="0"]');
  await a.click('#closet [data-character="0"]');
  assert.match(await a.getAttribute('#closet [role=progressbar]','aria-valuetext') ?? '', /^32 熟练度 · Lv.3$/);
  await a.keyboard.press('Escape');
  await a.click('[data-tab="2"]');
  await a.locator('.careerBody .standing', { hasText:'小满' }).waitFor();
  assert.equal(await a.locator('.careerBody .standing[data-place]').first().evaluate(el =>
    getComputedStyle(el).animationName), 'standingsArrival');
  await a.click('[data-tab="4"]');
  assert.equal(await a.locator('.careerBody [data-ladder]').count(), 5);
  assert.match(await a.innerText('.careerBody .accountGrowth'), /累计 10 经验/);
  await a.click('.careerBody [data-ladder=city]');
  assert.match(await a.innerText('#career header'), /迁城之战.*[\s\S]*青铜.*0 分/);
  await a.click('.careerBody [data-ladder=duel]');
  if (process.env.CAREER_PREVIEW) {
    await a.waitForTimeout(700);
    await a.locator('#modal').screenshot({path:process.env.CAREER_PREVIEW.replace('.png','-season.png')});
  }
  assert.match(await a.innerText('#career'),/40 分/);
  await a.click('[data-tab="3"]');
  assert.match(await a.innerText('.rival'),/2 连胜/);
  await a.click('[data-versus="0"]');
  await a.locator('.invite strong').waitFor();
  await b.getByRole('button', { name: '战绩总览' }).click();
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
  console.log('career, ranked duel, unranked rematch, draft, history and invitation ok');
} catch (e) {
  for (const p of browser.contexts().flatMap(ctx => ctx.pages()))
    console.error((await p.locator('#modal').textContent())?.slice(0,260), errors);
  throw e;
} finally {
  await site.stop();
}
