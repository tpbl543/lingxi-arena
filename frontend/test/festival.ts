// Run the production UI against an isolated local Wrangler database.
import type { Page } from 'playwright-core';
import assert from 'node:assert/strict';
import { shop } from '../../shared/festival';
import { emptyPrize } from '../../shared/rewards';
import { grades, skinFor } from '../../shared/skins';
import { CAST, POWERS, skillNotes } from '../../shared/powers';
import { startSite } from './site';
import { closeBulletin } from './bulletin.ts';

const site = await startSite();
const { browser, url } = site;
const click = (p: Page,a: string) => p.locator('[data-action='+a+']:visible').first().click();
const errors: string[] = [];
async function player(name: string) {
  const p = await browser.newPage({viewport:{width:1360,height:860}});
  p.setDefaultTimeout(13000);
  p.on('pageerror',e => errors.push(e.message));
  await p.goto(url);
  await closeBulletin(p);
  await click(p,'accounts');
  await p.fill('#gameName',name);
  await p.fill('#gamePass','test-career-123');
  await p.click('#accountForm [type=submit]');
  await p.locator('#recoveryCode').waitFor();
  await p.locator('#modal [data-action=back]').last().click();
  return p;
}
try {
  const p=await player('星河');
  await click(p,'festival');
  const purse = p.locator('.purse > [data-currency] > span');
  await purse.first().waitFor();
  assert.equal(await p.locator('.productTile[data-index]').count(),shop.length);
  await p.click('[data-index="7"]');
  await p.locator('.productPreview .plume').first().waitFor();
  await p.locator('[data-confirm]',{hasText:'不足'}).waitFor();
  assert.equal(await p.locator('[data-confirm]').isDisabled(),true);
  await p.click('[data-tab=frame]');
  await p.click('[data-slot=frame][data-item="6"]');
  await p.locator('.productPreview .plume').first().waitFor();
  assert.equal(await p.locator('[data-confirm]').count(),0);
  assert.equal(await p.locator('.productTile[aria-pressed=true]').count(),1);
  await p.click('[data-item="10"]');
  assert.match(await p.innerText('.productPreview'), /连续签到 30 天/);
  const rewards = site.backend + '/admin/api/rewards';
  const headers = { authorization: 'Bearer ' + site.adminToken };
  async function grant(player: number, prize: ReturnType<typeof emptyPrize>) {
    const data = { ids:[player], request:crypto.randomUUID(), reason:'商店兑换测试', prize };
    async function call(action:string, fingerprint?:string) {
      const response = await fetch(rewards, {
        method:'POST',headers,body:JSON.stringify({...data,action,fingerprint}),
      });
      assert.equal(response.status,200);
      return response.json();
    }
    await call('send',(await call('preview')).fingerprint);
  }
  await grant(1,{...emptyPrize(),coins:1500,diamonds:100});
  await click(p,'back');
  await click(p,'festival');
  await p.locator('.purse',{hasText:'1500'}).waitFor();
  await p.locator('[data-confirm]:enabled').waitFor();
  if(process.env.FEST_PREVIEW) await p.screenshot({path:process.env.FEST_PREVIEW,animations:'disabled'});
  const balance = async (coins:number,diamonds:number) => {
    assert.deepEqual((await purse.allTextContents()).map(Number), [coins,diamonds,0,0]);
    const { balance:saved } = await (await fetch(rewards+'?ids=1',{headers})).json();
    assert.equal(saved.coins,coins);
    assert.equal(saved.diamonds,diamonds);
  };
  // A second submission of a successful purchase must not deduct funds again.
  async function redeem(index:number,coins:number,diamonds:number) {
    const prize=p.locator('[data-index="'+index+'"]');
    await prize.click();
    await balance(coins + shop[index][2], diamonds + shop[index][3]);
    const paid=p.waitForResponse(r=>r.url().endsWith('/profile') && r.request().postDataJSON()?.action==='buy');
    await p.click('[data-confirm]');
    const response=await paid;
    assert.equal(response.status(),200,await response.text());
    await prize.locator('small',{hasText:'已拥有'}).waitFor();
    const replay=await fetch(site.backend+'/profile',{method:'POST',headers:{origin:url},body:response.request().postData()});
    assert.equal(replay.status,400);
    assert.match((await replay.json()).error,/已拥有/);
    await balance(coins,diamonds);
    assert.equal(await prize.getAttribute('aria-pressed'),'true');
    await p.click('[data-equip]');
    await prize.locator('small',{hasText:'已穿戴'}).waitFor();
  }
  await redeem(0,1420,100);
  await redeem(5,1420,76);
  await redeem(7,940,36);
  await p.locator('.productPreview .plume').first().waitFor();
  await p.locator('.productStage .gilt').waitFor();
  assert.equal(await p.locator('.productStage .ename').getAttribute('data-ink'),'8');
  assert.equal(await p.innerText('.productStage .gilt'),'破晓领航员');
  await p.click('[data-tab=skin]');
  assert.equal(await p.locator('.productTile').count(),CAST.length*3);
  await p.getByRole('button',{name:grades[1],exact:true}).click();
  assert.equal(await p.locator('.productTile').count(),CAST.length);
  const skin = skinFor(0,1)!;
  await p.locator('.productTile',{hasText:skin.name}).click();
  assert.equal(await p.locator('[data-confirm]').count(),2);
  assert.equal(await p.locator('[data-fragment-trial]').count(),0);
  await p.getByRole('button',{name:grades[2],exact:true}).click();
  await p.locator('[data-fragment-trial]:disabled',{hasText:'还差 5 片'}).waitFor();
  assert.equal(await p.locator('.productTile[data-item="2"]').count(),CAST.length);
  await click(p,'back');
  await click(p,'roleGrowth');
  const closet = p.locator('#closet[open]');
  await closet.locator('[data-character="0"]').click();
  await p.emulateMedia({ reducedMotion:'reduce' });
  const preview = async (name: string) => {
    if (process.env.GROWTH_PREVIEW) await p.screenshot({path:process.env.GROWTH_PREVIEW+'/'+name+'.png',animations:'disabled'});
  };
  for (const [width,height] of [[320,640],[390,844],[568,320],[760,360],[844,390],[1360,860]]) {
    await p.setViewportSize({width,height});
    for (const section of ['skills','mastery','profile']) {
      await closet.locator('[data-section='+section+']').click();
      if (section==='skills') {
        assert.equal(await closet.locator('.spellStage button, .spellStage input').count(), 0);
        assert.equal(await closet.locator('[data-skill] canvas').count(), 3);
        assert.ok(await closet.locator('[data-skill]').evaluateAll(nodes => nodes.every(button => {
          const icon = button.querySelector('canvas')!.getBoundingClientRect();
          const name = button.querySelector('span')!.getBoundingClientRect();
          return icon.width >= 24 && (icon.right <= name.left + 1 || icon.bottom <= name.top + 1)
            && button.scrollWidth <= button.clientWidth + 1 && button.scrollHeight <= button.clientHeight + 1;
        })), '招式按钮应同时容纳特效和招式名 ' + width);
      }
      if (section==='mastery') await closet.locator('[data-preview="100"]').click();
      if (section==='profile') await closet.locator('.wardPrint').evaluate((el: HTMLImageElement)=>el.decode());
      assert.ok(await closet.evaluate(el => {
        const rects = Array.from(el.querySelectorAll('.growthPage > *'), item=>item.getBoundingClientRect());
        const card = el.querySelector('.passArt')?.getBoundingClientRect();
        const caption = el.querySelector('.masteryCaption')?.getBoundingClientRect();
        return (!card || !caption || card.bottom <= caption.top+1) &&
          rects.length === 5 && rects.every((box,i) => box.left>=-1 && box.top>=-1 &&
            box.bottom<=innerHeight+1 && box.right<=innerWidth+1 && box.height>=32 &&
            rects.slice(i+1).every(other => box.right<=other.left+1 || other.right<=box.left+1 ||
              box.bottom<=other.top+1 || other.bottom<=box.top+1));
      }), '角色成长布局 '+section+' '+width+'×'+height);
      if (width===760 || width===1360) await preview('growth-'+section+(width===760?'-phone':''));
    }
  }
  await closet.locator('#tierSelect button').nth(1).click();
  await preview('growth-skin');
  await p.emulateMedia({reducedMotion:'no-preference'});
  assert.equal(await closet.locator('[data-confirm],select,details').count(),0);
  await closet.locator('.visitShop').click();
  await closet.locator('.productTile[aria-pressed=true]',{hasText:skin.name}).waitFor();
  await closet.locator('.storeActions [data-confirm]:enabled').waitFor();
  await balance(940,36);
  assert.ok(await p.locator('[data-confirm]').first().isDisabled());
  await p.locator('[data-confirm]').last().click();
  await p.locator('[data-equip]').waitFor();
  await balance(940,36-skin.diamonds);
  await closet.locator('[aria-label=返回角色成长]').click();
  assert.ok((await closet.locator('.growthSkin h3').innerText()).includes(skin.name));
  await closet.locator('.wearNow:enabled').click();
  await closet.locator('.wearNow:disabled',{hasText:'已穿戴'}).waitFor();
  await p.keyboard.press('Escape');
  await click(p,'festival');
  await p.click('[data-tab=tasks]');
  const signCalls: string[] = [];
  p.on('request', request => {
    if (request.url().endsWith('/profile') && request.method() === 'POST')
      signCalls.push(request.postDataJSON().action);
  });
  await p.click('[data-task=sign]');
  await p.locator('[data-task=sign]',{hasText:'今日已签到'}).waitFor();
  assert.ok(await p.locator('[data-task=sign]').isDisabled());
  assert.equal(await p.locator('.rewardWeek>div').count(),7);
  assert.equal(await p.locator('[data-view=daily].pending').count(),0);
  assert.equal(await p.locator('#openLooks.pending').count(),0);
  assert.equal(await p.locator('.frontDock .pending').count(),await p.locator('[data-view=event].pending').count());
  await p.click('[data-view=limited]');
  await p.getByText('当前没有可参加的挑战').waitFor();
  await p.click('[data-view=daily]');
  await balance(945,36-skin.diamonds);
  if (process.env.TASK_PREVIEW) await p.screenshot({path:process.env.TASK_PREVIEW,animations:'disabled'});
  assert.ok(!signCalls.includes('festival'), '每日签到不应再查庆典和年度数据');
  await p.click('[data-tab=featured]');
  await p.locator('[data-index="7"] small', {hasText:'已穿戴'}).waitFor();
  await balance(945,36-skin.diamonds);
  await click(p,'back');
  await click(p,'roleGrowth');
  assert.equal(await closet.locator('[data-character]').count(),CAST.length);
  await closet.locator('[data-character="0"]').click();
  await closet.locator('#tierSelect button').nth(1).click();
  await closet.locator('.wearNow').waitFor();
  await p.keyboard.press('Escape');
  await click(p,'settings');
  await click(p,'accountSettings');
  const frames = p.locator('.accountFrames');
  const worn = p.locator('#accountBtn .medallion .plume').first();
  await frames.locator('button').first().click();
  await frames.locator('[data-frame="9"][aria-pressed=true]').waitFor();
  assert.equal(await frames.locator('[data-frame]').count(),2);
  await frames.locator('[data-frame="0"]').click();
  await frames.locator('[data-frame="0"][aria-pressed=true]').waitFor();
  assert.equal(await worn.count(),0);
  await frames.locator('[data-frame="9"]').click();
  await frames.locator('[data-frame="9"][aria-pressed=true]').waitFor();
  await worn.waitFor({state:'attached'});
  await click(p,'logout');
  await p.locator('.accountIdentity strong',{hasText:'游客'}).waitFor();
  assert.equal(await p.locator('#pickSkin button').count(),1);
  assert.equal(await p.locator('#openLooks,[data-action=festival]').count(),0);
  assert.deepEqual(await p.locator('.frontDock button').evaluateAll(nodes => nodes.map(el => el.getAttribute('data-action'))),
      ['localHistory','notice','tutorialPracticeStart','help','settings']);
  assert.equal(await frames.count(),0);
  assert.equal(await worn.count(),0);
  await p.click('#settingsSignup');
  await p.fill('#gameName','繁星');
  await p.fill('#gamePass','test-career-123');
  await p.click('#accountForm [type=submit]');
  await p.locator('#recoveryCode').waitFor();
  await click(p,'accountSettings');
  await frames.locator('button').first().click();
  await frames.locator('[data-frame="0"][aria-pressed=true]').waitFor();
  assert.equal(await frames.locator('[data-frame]').count(),1);
  assert.equal(await worn.count(),0);
  await click(p,'logout');
  await p.click('#settingsLogin');
  await p.fill('#gameName','星河');
  await p.fill('#gamePass','test-career-123');
  await p.click('#accountForm [type=submit]');
  await worn.waitFor({state:'attached'});
  await p.reload();
  await closeBulletin(p);
  await p.locator('#accountBtn',{hasText:'星河'}).waitFor();
  await worn.waitFor({state:'attached'});
  await click(p,'festival');
  await p.click('[data-index="7"]');
  await p.locator('.productPreview .plume').first().waitFor();
  await p.locator('.productStage .gilt').waitFor();
  assert.equal(await p.locator('.productStage .ename').getAttribute('data-ink'),'8');
  assert.equal(await p.innerText('.productStage .gilt'),'破晓领航员');
  await p.click('[data-tab=tasks]');
  assert.equal(await p.locator('[data-view=skills]').count(),0);
  await click(p,'back');
  await click(p,'roleGrowth');
  await p.emulateMedia({ reducedMotion:'reduce' });
  await p.click('[data-section=skills]');
  const selector = closet.locator('.heroPicker');
  assert.equal(await selector.locator('button').count(),CAST.length);
  const prints=new Set<string>();
  const buttonsArt=new Set<string>();
  for (const {p:power} of CAST) {
    await selector.locator('[data-character="'+power+'"]').click();
    const buttons=closet.locator('[data-skill]');
    assert.equal(await buttons.count(),3);
    for (const [i,[name,,cost,cooldown]] of POWERS[power].skills.entries()) {
      await buttons.nth(i).click();
      assert.equal(await closet.locator('.growthNotes h2').innerText(),name);
      const details = await closet.locator('.growthNotes').innerText();
      assert.ok(details.includes(skillNotes[power][i]) && details.includes(cost+' 体力') && details.includes('冷却 '+cooldown+' 秒'));
      const image = await closet.locator('.spellStage canvas').evaluate(el => (el as HTMLCanvasElement).toDataURL());
      prints.add(image);
      buttonsArt.add(await buttons.nth(i).locator('canvas').evaluate(el=>(el as HTMLCanvasElement).toDataURL()));
    }
  }
  assert.equal(prints.size,75);
  assert.equal(buttonsArt.size,75);
  const skillFrames = () => closet.locator('.spellStage canvas, [data-skill] canvas').evaluateAll(nodes =>
    nodes.map(el => (el as HTMLCanvasElement).toDataURL()));
  await p.emulateMedia({reducedMotion:'no-preference'});
  const before = await skillFrames();
  await p.waitForTimeout(280);
  assert.ok((await skillFrames()).every((image, i) => image !== before[i]), '选中技能与三个按钮都应播放动画');
  if(process.env.CAST_PREVIEW) await p.screenshot({path:process.env.CAST_PREVIEW});
  await p.keyboard.press('Escape');
  await click(p,'festival');
  await p.click('[data-tab=tasks]');
  await p.click('[data-view=year]');
  const download=p.waitForEvent('download');
  await p.click('[data-save]');
  assert.match((await download).suggestedFilename(),/2026.png/);
  await p.click('[data-show]');
  await p.click('.trainShow button');
  await p.click('[data-tab=featured]');
  for(const [width,height] of [[320,640],[390,844],[568,320],[760,360],[844,390],[1360,860]]) {
    await p.setViewportSize({width,height});
    await p.click('[data-tab=skin]');
    assert.ok(await p.locator('.productCaption .storeMoney').evaluateAll(nodes => nodes.every(n => {
      const cost = n.getBoundingClientRect(), tile = n.closest('button')!.getBoundingClientRect();
      return cost.left >= tile.left && cost.right <= tile.right;
    })), '商品价格需完整显示 ' + width);
    if (width===760 && process.env.SHOP_PHONE_PREVIEW) await p.screenshot({path:process.env.SHOP_PHONE_PREVIEW,animations:'disabled'});
    await p.click('[data-tab=frame]');
    await p.click('[data-index="7"]');
    assert.ok(await p.evaluate(()=>{
      const grid = document.querySelector('.productGrid')!.getBoundingClientRect();
      const preview = document.querySelector('.productPreview')!.getBoundingClientRect();
      const tiles = [...document.querySelectorAll('.productTile')].map(b=>b.getBoundingClientRect());
      return grid.height>90 && preview.bottom<=innerHeight && preview.right<=innerWidth &&
        (grid.right <= preview.left || grid.bottom <= preview.top) &&
        tiles.every((tile,i)=>Math.abs(tile.width-tile.height)<2 && tiles.slice(i+1).every(
          next=>next.top>=tile.bottom-1 || next.left>=tile.right-1));
    }), '商店布局 '+width+'×'+height);
  }
  assert.equal(await p.locator('#modal').evaluate(el=>el.scrollWidth<=el.clientWidth+2),true);
  await click(p,'back');
  await p.setViewportSize({width:1360,height:860});
  await click(p,'single');
  await p.click('[data-format=gift]');
  await click(p,'start');
  await p.locator('#game').waitFor();
  await p.locator('#matchIntro .mine .ringArt .plume').first().waitFor({state:'attached'});
  assert.equal(await p.locator('#matchIntro .mine .ename').getAttribute('data-ink'),'8');
  assert.equal(await p.locator('#matchIntro .mine .gilt').textContent(),'破晓领航员');
  await p.waitForTimeout(3700);
  await p.mouse.click(1040, 430, { button: 'right' });
  await p.waitForTimeout(3400);
  if(process.env.TOWN_PREVIEW) await p.screenshot({path:process.env.TOWN_PREVIEW});
  assert.equal(await p.locator('#store').isVisible(),false);
  // Existing skin challenges are still claimable. Only the task tab should
  // advertise this one until a reservation exists.
  const tasks = await player('小满');
  const now = Date.now();
  const id = 1;
  const event = {
    title:'初战告捷', starts:now-1000, ends:now+600000, deadline:now+1200000, mode:'duel',
    games:1, wins:1, gifts:0, hero:0, stock:1, prize:{...emptyPrize(),power:0,skin:1,days:0},
  };
  site.seed(`INSERT INTO reward_events(id,request,created,operator,config,audience,starts,ends,deadline,stock)
    VALUES(${id},'legacy',${now},'test','${JSON.stringify(event)}','[3]',${event.starts},${event.ends},${event.deadline},1)`);
  await tasks.reload();
  await closeBulletin(tasks);
  await tasks.locator('[data-action=festival].pending').click();
  await tasks.click('[data-tab=tasks].pending');
  await tasks.click('[data-view=limited].pending');
  await tasks.locator('.challenges strong',{hasText:'剩余 1 份'}).waitFor();
  assert.equal(await tasks.locator('#openLooks.pending,.challenges button').count(),0);
  site.seed('INSERT INTO reward_progress(event,player,played,won,delivered,reserved) VALUES ('+id+',3,1,1,0,1)');
  await tasks.reload();
  await closeBulletin(tasks);
  await tasks.locator('#openLooks.pending').click();
  await tasks.locator('#closet [data-character="0"].hasReward[aria-pressed=true]').waitFor();
  const claim = tasks.locator('#closet .challenges button');
  await claim.waitFor();
  for (const [width,height] of [[760,360],[1360,860]]) {
    await tasks.setViewportSize({width,height});
    assert.ok(await tasks.locator('.challenges article').evaluate(card => {
      const details = card.querySelector('div')!.getBoundingClientRect();
      const title = card.querySelector('h3')!;
      const button = card.querySelector('button')!.getBoundingClientRect();
      return card.scrollWidth <= card.clientWidth && title.clientHeight < parseFloat(getComputedStyle(title).fontSize)*2 &&
        (details.right <= button.left || details.bottom <= button.top);
    }), '挑战标题和领取按钮必须完整显示 '+width);
    if (process.env.GROWTH_PREVIEW) await tasks.screenshot({
      path:process.env.GROWTH_PREVIEW+'/tasks-reward'+(width===760?'-phone':'')+'.png', animations:'disabled',
    });
  }
  await claim.click();
  await tasks.locator('#openLooks.pending, #closet .hasReward, #closet .challenges').first().waitFor({state:'detached'});
  await tasks.click('#tierSelect button:nth-child(2)');
  await tasks.locator('.wearNow').waitFor();
  await tasks.keyboard.press('Escape');
  await tasks.click('.noticeBell');
  await tasks.locator('.privateBody',{hasText:'初战告捷'}).waitFor();
  await tasks.keyboard.press('Escape');
  await click(tasks,'festival');
  await tasks.click('[data-tab=tasks]');
  await tasks.click('[data-view=limited]');
  await tasks.locator('.challenges strong',{hasText:'已领取'}).waitFor();
  assert.equal(await tasks.locator('[data-view=limited].pending').count(),0);
  await click(tasks,'back');
  await grant(3,{coins:1200,diamonds:80,fragments:5,crystals:20});
  await click(tasks,'festival');
  const balances = tasks.locator('.purse > [data-currency] > span');
  await tasks.locator('.purse [data-currency=fragments] > span',{hasText:'5'}).waitFor();
  assert.deepEqual(await balances.allTextContents(),['1200','80','5','20']);
  assert.deepEqual(await tasks.locator('.purse small').allTextContents(), ['金币','钻石','灵犀碎片','星雪结晶']);
  assert.equal(new Set(await tasks.locator('.purse svg').evaluateAll(nodes=>nodes.map(svg=>svg.innerHTML))).size,4);
  await tasks.click('[data-tab=skin]');
  await tasks.getByRole('button',{name:grades[2],exact:true}).click();
  await tasks.click('.productTile[data-inspect="6"]');
  const exchange = tasks.locator('[data-fragment-trial]');
  await exchange.waitFor();
  for (const [width,height] of [[390,844],[568,320],[760,360],[1360,860]]) {
    await tasks.setViewportSize({width,height});
    assert.ok(await tasks.locator('.purse').evaluate(el => {
      const boxes = [...el.children].map(c=>c.getBoundingClientRect());
      return el.scrollWidth <= el.clientWidth+1 && boxes.every((a,i) => a.left>=0 && a.right<=innerWidth &&
        boxes.slice(i+1).every(b => a.right<=b.left+1 || a.bottom<=b.top+1));
    }), '四种余额清晰分列 '+width);
    assert.ok(await exchange.evaluate(b => b.getBoundingClientRect().bottom <= innerHeight),'兑换按钮可见 '+width);
    if (process.env.GROWTH_PREVIEW) await tasks.screenshot({
      path:process.env.GROWTH_PREVIEW+'/shop-trial-'+width+'.png', animations:'disabled',
    });
  }
  tasks.once('dialog',dialog => dialog.dismiss());
  await exchange.click();
  assert.deepEqual(await balances.allTextContents(),['1200','80','5','20']);
  tasks.once('dialog',dialog => dialog.accept());
  await exchange.click();
  await tasks.locator('.trialUntil').waitFor();
  assert.deepEqual(await balances.allTextContents(),['1200','80','0','20']);
  assert.equal(await exchange.count(),0);
  assert.equal(await tasks.locator('[data-confirm]').count(),2);
  await tasks.click('[data-equip]');
  await tasks.locator('[data-equip]:disabled',{hasText:'已穿戴'}).waitFor();
  await tasks.click('[data-tab=tasks]');
  await tasks.click('[data-view=event]');
  await tasks.locator('.milestones div',{hasText:'奖励发放'}).filter({hasText:'+20'}).waitFor();
  await tasks.close();
  const phone = await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:760,height:360},
    storageState:await p.context().storageState()});
  phone.on('pageerror',e => errors.push(e.message));
  await phone.goto(url);
  await closeBulletin(phone);
  await phone.tap('#openLooks');
  await phone.tap('#closet [data-character="6"]');
  await phone.tap('#tierSelect button:nth-child(3)');
  await phone.tap('#closet .visitShop');
  assert.equal(await phone.innerText('#closet .productInfo h3'),skinFor(6,2)!.name);
  await phone.tap('#closet .close');
  await phone.tap('#closet [data-section=skills]');
  await phone.tap('#closet [data-skill="2"]');
  assert.equal(await phone.innerText('.growthNotes h2'),POWERS[6].skills[2][0]);
  await phone.tap('.growthClose');
  await phone.tap('.frontDock [data-action=festival]');
  await phone.tap('[data-tab=skin]');
  await phone.locator('.productTile').nth(1).tap();
  assert.equal(await phone.innerText('.productInfo h3'),await phone.locator('.productTile').nth(1).locator('b').innerText());
  await phone.keyboard.press('Escape');
  await phone.tap('#lobby [data-action=settings]:visible');
  await click(phone,'accountSettings');
  await click(phone,'logout');
  await click(phone,'closeSettings');
  assert.equal(await phone.locator('.frontDock [data-action=festival]').count(),0);
  await phone.tap('#accountBtn');
  await phone.locator('#gameName').waitFor();
  await phone.close();
  assert.deepEqual(errors,[]);
  console.log('装扮和皮肤兑换、签到、角色成长、重复扣款保护、账号头像框切换与隔离、刷新恢复、年度卡、动画与移动端检查通过');
} catch (e) {
  for (const p of browser.contexts().flatMap(ctx => ctx.pages()))
    console.error((await p.locator('#modal').textContent())?.slice(0,260), errors);
  throw e;
} finally {
  await site.stop();
}
