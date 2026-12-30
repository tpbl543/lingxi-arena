import assert from 'node:assert/strict';
import type { Browser, WebSocketRoute } from 'playwright-core';
import type { PublicRoom } from '../../shared/protocol';
import { closeBulletin } from './bulletin';

export async function checkMatchActivity(browser: Browser, url: string) {
  const page = await browser.newPage({viewport:{width:1360,height:820}});
  page.setDefaultTimeout(5000);
  const base: PublicRoom = {
    code:'ABCDEFGH', mode:'bomb', size:3, level:1, map:0,
    players:2, playing:false, kind:'competitive', rtc:false,
  };
  const rooms: PublicRoom[] = [
    base,
    {...base, code:'ABCDEFAA', playing:true, players:4},
    {...base, code:'ABCDEFBB', size:5, players:1},
    {...base, code:'ABCDEFCC', kind:'custom'},
    {...base, code:'ABCDEFDD', kind:'casual', mode:'solo', rtc:true, players:1},
    {...base, code:'ABCDEFGG', kind:'casual', players:1},
    {...base, code:'ABCDEFEE', mode:'solo', playing:true, players:6},
    {...base, code:'ABCDEFFF', mode:'tower', size:5, players:4},
  ];
  let feed: WebSocketRoute | undefined;
  await page.routeWebSocket('**/rooms', socket => socket.onMessage(raw => {
    if (typeof raw !== 'string') return socket.send(raw);
    const {type} = JSON.parse(raw);
    if (type === 'presence') return socket.send(JSON.stringify({type:'count',count:23}));
    if (type !== 'directory') return;
    feed = socket;
    socket.send(JSON.stringify({type:'directory',version:1,rooms}));
  }));
  try {
    await page.goto(url);
    await closeBulletin(page);
    assert.equal(await page.locator('#skinWall, [data-action=play], .entryBar [data-action=previous]').count(),0);
    await page.locator('.frontBar #presence', {hasText: '23 人在线'}).waitFor();
    assert.ok(await page.locator('.frontBar #accountBtn').isVisible());
    assert.ok(await page.locator('.frontDock .noticeBell').isVisible());
    assert.deepEqual(await page.locator('.frontDock button').evaluateAll(nodes => nodes.map(el => el.getAttribute('data-action'))),
      ['localHistory','notice','tutorialPracticeStart','help','settings']);
    assert.equal(await page.locator('#openLooks, [data-action=festival]').count(),0);
    const modes = () => page.locator('#formats [data-format]').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-format')));
    assert.deepEqual(await modes(), ['dispatch','city','freight','tower','bomb','duel']);
    assert.equal(await page.getAttribute('#competitive','aria-pressed'),'true');
    const bomb = page.locator('#formats [data-format=bomb]');
    await bomb.locator('.seekingCount').waitFor();
    assert.equal(await bomb.locator('.seekingCount b').innerText(),'3');
    assert.equal(await bomb.locator('.playingCount b').innerText(),'4');
    assert.equal(await page.locator('#formats .major').count(), 3);
    assert.equal(await page.locator('[data-action=profileHistory]').count(),0);
    assert.match(await bomb.locator('small').innerText(), /先赢 8 局.*净胜 2 局/s);
    assert.match(await page.innerText('[data-format=dispatch] small'), /15 局抢 8/);
    assert.match(await page.innerText('[data-format=city] small'), /先得 6 分获胜/);
    const checkFit = async () => {
      for (const [width,height] of [[1360,820],[844,390],[390,844],[320,620],[568,320],[768,1024]]) {
        await page.setViewportSize({width,height});
        await page.waitForTimeout(160);
        if (process.env.ARENA_PREVIEW) await page.screenshot({path:'/tmp/arena-home-'+await page.locator('.queueTypes [aria-pressed=true]').getAttribute('id')+'-'+width+'.png'});
        assert.deepEqual(await page.evaluate(() => {
          const controls = Array.from(document.querySelectorAll<HTMLElement>('.entryBar button:not([hidden]),.frontDock button,.queueTypes button,#formats button:not([hidden])'));
          return controls.flatMap(el => {
            const r = el.getBoundingClientRect();
            const label = el.querySelector('.formatName')?.getBoundingClientRect();
            const badge = el.querySelector('.matchCount')?.getBoundingClientRect();
            const fits = label
              ? label.x >= r.x && label.right <= r.right && label.top >= (badge?.bottom ?? r.top) && label.bottom <= r.bottom
              : el.scrollWidth <= el.clientWidth + 1;
            return r.width && r.x >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && fits
              ? [] : [{button: el.dataset.format ?? el.id, left:r.x, right:r.right, width:el.clientWidth, content:el.scrollWidth}];
          });
        }), [], 'Controls must fit at '+width);
      }
      await page.setViewportSize({width:1360,height:820});
    };
    await checkFit();
    await bomb.click();
    assert.match(await page.innerText('.queueHint'),/3v3 2 人等候.*5v5 1 人等候/);
    await page.click('[data-action=previous]');
    await page.click('#casual');
    assert.deepEqual(await modes(), ['solo','gift','spy','city','freight','tower','bomb']);
    assert.equal(await bomb.locator('.seekingCount b').innerText(), '1');
    assert.equal(await bomb.locator('.playingCount').count(), 0);
    await checkFit();
    await page.click('[data-format=spy]');
    const size = page.getByRole('radiogroup', {name:'卧底模式总人数'});
    await size.getByText('5 人',{exact:true}).click();
    assert.match(await page.innerText('.spyTargets'), /真件 5 分胜 · 假件 2 分胜/);
    await size.getByText('10 人',{exact:true}).click();
    assert.match(await page.innerText('.spyTargets'), /真件 4 分胜 · 假件 3 分胜/);
    await page.click('[data-action=previous]');
    const solo = page.locator('#formats [data-format=solo]');
    assert.equal(await solo.locator('.seekingCount b').innerText(),'1');
    assert.equal(await solo.locator('.playingCount').count(),0);
    await solo.click();
    assert.match(await page.innerText('.queueHint'),/RTC 1 人等候/);
    await page.click('[data-action=previous]');
    await page.click('#competitive');
    assert.ok(feed);
    feed.send(JSON.stringify({type:'directoryDelta',version:2,rooms:[{...base,playing:true}],removed:['ABCDEFBB']}));
    await bomb.locator('.playingCount b',{hasText:'6'}).waitFor();
    assert.equal(await bomb.locator('.seekingCount').count(),0);
    await page.click('[data-action=single]');
    assert.equal(await page.locator('.matchCount').count(),0);
    assert.deepEqual(await modes(), ['dispatch','city','freight','tower','bomb','duel','solo','gift','spy']);
    await checkFit();
    await page.click('[data-action=multi]');
    await page.locator('.publicCards').waitFor();
    for (const [width,height] of [[1360,820],[844,390],[390,844],[320,620],[568,320]]) {
      await page.setViewportSize({width,height});
      await page.waitForTimeout(120);
      if (process.env.ARENA_PREVIEW) await page.screenshot({path:'/tmp/arena-rooms-'+width+'.png'});
      assert.ok(await page.locator('.roomBrowser').evaluate(el => {
        const tabs = document.querySelector('.queueTypes')!.getBoundingClientRect();
        const dock = document.querySelector('.frontDock')!.getBoundingClientRect();
        const rooms = el.getBoundingClientRect();
        const actions = el.querySelector('.roomActions')!.getBoundingClientRect();
        return (innerWidth > innerHeight ? tabs.right <= rooms.left : tabs.bottom <= rooms.top) &&
          actions.right <= innerWidth && actions.bottom <= dock.top && el.querySelector('.publicCards')!.clientHeight >= 72;
      }), 'Room browser must fit next to the tabs at '+width);
    }
    await page.click('[data-action=manual]');
    await page.locator('.manualRoutes').waitFor();
    await page.click('.backToRooms');
    await page.click('[data-action=host]');
    await page.locator('.practice #formats').waitFor();
    assert.ok(await page.locator('#multi[aria-pressed=true]').isVisible());
    await page.keyboard.press('Escape');
    await page.locator('.roomBrowser').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#formats').waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await page.locator('#competitive[aria-pressed=true]').isVisible());
    assert.equal(await page.innerText('#presence'),'23 人在线');
  } finally { await page.close(); }
}
