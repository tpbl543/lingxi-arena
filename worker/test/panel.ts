import { modeNames } from '../../shared/modes';
import type { Browser } from 'playwright-core';
import assert from 'node:assert/strict';
export async function checkPanel(browser: Browser, address: string, token: string) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(address + '/admin/');
    await page.fill('#token', token);
    await page.click('#login button');
    await page.waitForSelector('#total');
    assert.ok(Number(await page.innerText('#dau')) >= 1);
    await page.click('[data-tab=monitor]');
    await page.locator('#healthCards article',{hasText:'整机内存'}).waitFor();
    assert.equal(await page.locator('#healthCards progress').count(),4);
    await page.locator('#healthPoint',{hasText:'事件循环'}).waitFor();
    assert.match(await page.innerText('#healthDetails'),/进程常驻内存/);
    assert.match(await page.innerText('#healthTime'),/最近心跳/);
    await page.click('#healthRefresh');
    await page.click('[data-tab=history]');
    await page.waitForSelector('#historyFilters');
    await page.selectOption('#historyFilters [name=mode]', 'duel');
    await page.fill('#historyFilters [name=q]','未参战玩家');
    await page.click('#historyFilters [type=submit]');
    await page.locator('#historyRows',{hasText:'暂无符合条件的对局'}).waitFor();
    await page.click('#historyFilters [type=reset]');
    assert.equal(await page.inputValue('#historyFilters [name=mode]'),'');
    assert.equal(await page.locator('[data-tab=network]').count(),0);
    await page.click('[data-tab=monitor]');
    await page.click('#addServer');
    await page.fill('#serverEditor [name=label]','本地二服');
    await page.fill('#serverEditor [name=url]','wss://node.example.org');
    await page.click('#serverEditor [type=submit]');
    await page.locator('#serverSecret').waitFor();
    assert.match(await page.inputValue('#serverSecret'),/^GAME_SECRET=lxg_[a-f0-9]{64}$/);
    await page.click('#closeServer');
    await page.locator('#fleetList [aria-pressed=true]',{hasText:'本地二服'}).waitFor();
    assert.ok(!(await page.inputValue('#serverSecret')));
    await page.locator('#healthState',{hasText:'离线'}).waitFor();
    assert.equal(await page.innerText('#instanceUrl'),'wss://node.example.org/rooms');
    assert.ok(await page.isHidden('#gameUpdates'));
    await page.click('#showVersions');
    await page.locator('#gameRollout', { hasText:'离线' }).waitFor();
    assert.ok(await page.isHidden('#resourcePanel') && await page.isHidden('#network'));
    assert.ok(await page.isDisabled('#checkUpdate'));
    await page.click('[data-server="1"]');
    await page.locator('#gameRules', { hasText:'规则版本' }).waitFor();
    assert.ok(await page.isDisabled('#toggleUpdates'));
    const active = 'a45c71d8e6f3'.padEnd(64, 'a'), previous = 'b179e35d87ce'.padEnd(64, 'b');
    const failed = 'c0628d7f54a1'.padEnd(64, 'c');
    const at = Date.UTC(2027, 0, 1, 7, 12, 13);
    const managed = { active, state:'ready', accepting:true, draining:1, pending:2,
      history:[{at:at+5000, id:active, from:active, state:'ready'}, {at, id:active, from:previous, state:'ready'},
        {at:at-2500, id:active, state:'starting'}, {at:at-5000, id:failed, state:'failed'},
        {at:at-12000, id:previous, from:active, state:'rollback'}] };
    await page.route('**/admin/api/servers', async route => {
      const payload = await (await route.fetch()).json();
      Object.assign(payload.servers[0], { managed, target:active });
      const history = Array.from({ length:200 }, (_, i) => ({ ...managed.history[0], at:at - i * 1000 }));
      payload.servers[1].lastVersion = { managed: { ...managed, history }, rules:17, received:at };
      await route.fulfill({ json:payload });
    }, {times: 2});
    await page.click('#refreshVersions');
    await page.locator('#versionSync', {hasText:'已是最新'}).waitFor();
    assert.doesNotMatch(await page.innerText('#gameUpdates'), /目标版本/);
    assert.equal(await page.getAttribute('#gameVersion','title'), active);
    assert.equal(await page.innerText('#lastUpdate'), '2027-01-01 15:12:13');
    assert.match(await page.innerText('#gameHistory'), /2027-01-01 15:12:13.*更新成功[\s\S]*更新失败/);
    assert.deepEqual(await page.locator('#gameHistory td:nth-child(2)').allTextContents(), [
      'a45c71d8e6f3','b179e35d87ce→a45c71d8e6f3','b179e35d87ce→a45c71d8e6f3',
      'b179e35d87ce→c0628d7f54a1','a45c71d8e6f3→b179e35d87ce',
    ]);
    assert.equal(await page.locator('#rollbackGame').count(), 0);
    if (process.env.ADMIN_PREVIEW) await page.screenshot({ animations:'disabled', path:process.env.ADMIN_PREVIEW + '/versions.png' });
    await page.click('[data-server="2"]');
    await page.locator('#currentLabel',{hasText:'上次在线版本'}).waitFor();
    assert.equal(await page.innerText('#gameRules'), '规则版本 17');
    assert.equal(await page.locator('#gameHistory tr').count(), 200);
    assert.ok(await page.locator('#gameUpdates .scroll').evaluate(node => node.scrollHeight > node.clientHeight));
    assert.equal(await page.innerText('#versionSync'), '暂无法确认');
    assert.equal(await page.innerText('#lastUpdate'), '暂无记录');
    await page.click('#showNetwork');
    await page.waitForSelector('#rates article');
    assert.ok(await page.isHidden('#gameUpdates'));
    await page.fill('#budget','2424');
    await Promise.all([page.waitForResponse(res=>res.url().includes('/api/network?server=') && res.request().method()==='POST'),
      page.click('#saveBudget')]);
    await page.locator('#rates',{hasText:'2,424'}).waitFor();
    await page.locator('#fleetList button',{hasText:'家庭游戏服'}).click();
    await page.locator('#instanceUrl',{hasText:'127.0.0.1'}).waitFor();
    await page.waitForSelector('#rates article');
    assert.equal(await page.locator('#trafficTrend div').count(),24);
    assert.equal(await page.inputValue('#budget'),'1000');
    if (process.env.ADMIN_PREVIEW) await page.screenshot({animations:'disabled',path:process.env.ADMIN_PREVIEW + '/server-monitor.png'});
    assert.match(await page.innerText('#rates'), /RTC/);
    await page.click('#showRtc');
    assert.equal(await page.getAttribute('#showRtc', 'aria-pressed'), 'true');
    assert.equal(await page.locator('#trafficTrend div').count(), 24);
    assert.doesNotMatch(await page.innerText('#usage'), /WS /);
    await page.click('#showWs');
    assert.equal(await page.getAttribute('#showWs', 'aria-pressed'), 'true');
    assert.doesNotMatch(await page.innerText('#usage'), /RTC 广播/);
    // This isolated admin smoke test runs without live matches.
    const match = crypto.randomUUID(), ended = Date.UTC(2027, 1, 8, 13, 45, 23);
    const totals = { up: 1200, down: 300, rx: 20, tx: 2 };
    await page.route('**/admin/api/network', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ json: {
        ...await response.json(),
        modes: [{ name: 'gift', ...totals }],
        rooms: [
          { room: match, mode: 'gift', firstHour: Math.floor(ended / 3600000), ended, status: null, ...totals },
          { room: 'anonymous', mode: 'tower', firstHour: Math.floor(ended / 3600000), ended: null, status: null, ...totals },
        ],
      } });
    }, { times: 1 });
    await page.route(
      (url) => url.pathname === '/admin/api/history' && url.searchParams.get('match') === match,
      (route) => route.fulfill({ json: {
        games: [{ uuid: match, ended, mode: 'gift', source: 'quick', seconds: 70, members: [
          { slot: 0, player: 1, name: '玩家', team: 0, verified: 1, won: 1,
            gift: { delivered: 2, carried: 3, dropped: 1, points: 12 } },
        ] }],
        more: false,
      } }),
      { times: 1 },
    );
    await page.click('#refreshTraffic');
    await page.locator('#byMode', { hasText: '金币争夺战' }).waitFor();
    assert.match(await page.innerText('#byRoom'), /02-08 21:45:23/);
    assert.equal(await page.locator('#byRoom button').count(), 1);
    await page.locator('#byRoom button', { hasText: '金币争夺战' }).click();
    await page.locator('#historyRows details[open] .historyDetail', { hasText: match }).waitFor();
    assert.equal(await page.inputValue('#historyFilters [name=q]'), match);
    const coinTable = page.locator('#historyRows details[open] table');
    assert.deepEqual((await coinTable.locator('th').allTextContents()).slice(5), ['拾取','送回','掉落','未送回','送达分']);
    assert.deepEqual((await coinTable.locator('td').allTextContents()).slice(5), ['6','2','1','3','12']);
    await page.click('[data-tab=suggestions]');
    const suggestion = page.locator('#suggestionRows tr', { hasText: '改进大厅' });
    await suggestion.waitFor();
    assert.match(await suggestion.innerText(), /本地测试.*玩法建议/s);
    const originalText = '希望能直接查看地图。\n保留 <b>原文</b>';
    assert.equal(await suggestion.locator('.suggestionPreview span').textContent(), originalText);
    assert.doesNotMatch(await suggestion.innerText(), /主页面/);
    const order = page.locator('#statusOrder');
    assert.equal(await order.innerText(), '状态更新时间');
    assert.equal(await suggestion.locator('td').nth(5).innerText(), '—');
    assert.equal(await suggestion.locator('b').count(), 0);
    const composer = page.locator('#notificationComposer');
    const recipients = composer.locator('#notificationRecipients li');
    const send = composer.locator('button[type=submit]');
    const reply = suggestion.getByRole('button', { name: /回复建议/ });
    await page.check('#awaitingFollowUp');
    await page.locator('#awaitingFollowUp:enabled').waitFor();
    assert.match(await reply.innerText(), /玩家补充/);
    await page.uncheck('#awaitingFollowUp');
    await page.locator('#awaitingFollowUp:enabled').waitFor();
    const detail = page.locator('#suggestionDetail');
    await suggestion.locator('.suggestionPreview').click();
    assert.match(await detail.locator('p').innerText(), /主页面/);
    assert.equal(await detail.locator('.suggestionBody').innerText(), originalText);
    assert.equal(await detail.locator('b').count(), 0);
    await detail.getByRole('button', { name: '查看对话并回复' }).click();
    assert.equal(await composer.locator('#replyHistory li:first-child div').innerText(), originalText);
    assert.match(await composer.locator('#replyHistory').innerText(), /手机地图 <em>补充<\/em>/);
    assert.match(await recipients.innerText(), /本地测试 #\d+/);
    assert.ok(await composer.locator('[name=title]').isHidden());
    assert.match(await composer.locator('#replyHistory').innerText(), /改进大厅/);
    for (const text of ['收到 <em>建议</em>，已记录。', '已更新地图说明。']) {
      await composer.locator('[name=body]').fill(text);
      await send.click();
      await composer.locator('#replyHistory li', { hasText: text }).waitFor();
      assert.equal(await composer.locator('[name=body]').inputValue(), '');
    }
    await page.click('#closeNotification');
    await page.click('#refreshSuggestions');
    await page.locator('#suggestionStatus', { hasText: '已显示 1 条' }).waitFor();
    assert.equal(await suggestion.count(), 1);
    assert.match(await reply.innerText(), /回复 · 3/);
    await reply.click();
    assert.match(await composer.locator('#replyHistory').innerText(), /收到 <em>建议<\/em>.*已更新地图说明。/s);
    assert.equal(await composer.locator('#replyHistory em, #replyHistory b').count(), 0);
    await page.keyboard.press('Escape');
    await page.click('#newSuggestion');
    const longTitle = '后台录入' + '标题'.repeat(28);
    const longContent = '建议优化玩法说明\n' + 'A'.repeat(840) + '\n补充'.repeat(32) + '\n结尾';
    await page.fill('#suggestionEditor input',longTitle);
    await page.fill('#suggestionEditor textarea',longContent);
    await page.selectOption('#suggestionEditor [name=status]', 'planned');
    await page.click('#suggestionEditor button');
    const note = page.locator('#suggestionRows tr', { hasText: '后台录入' });
    await note.waitFor();
    assert.match(await note.innerText(), /管理员/);
    assert.doesNotMatch(await note.innerText(), /管理台/);
    assert.equal(await note.locator('td').nth(5).innerText(), '—');
    assert.equal(await note.getByRole('button', {name:/回复建议/}).count(), 0);
    const heights = await page.locator('#suggestionRows tr').evaluateAll(rows => rows.map(row => row.getBoundingClientRect().height));
    assert.equal(heights.length, 2);
    assert.ok(heights.every(h => Math.abs(h - 48) <= 1), '长短建议应保持相同的紧凑行高');
    const preview = note.locator('.suggestionPreview');
    assert.ok(await preview.evaluate(button => Array.from(button.children).every(el => {
      const style = getComputedStyle(el);
      return style.textOverflow === 'ellipsis' && style.whiteSpace === 'nowrap' &&
        style.overflow === 'hidden' && el.scrollWidth > el.clientWidth;
    })), '超长标题与正文各自单行省略');
    assert.ok(await page.locator('#suggestions .scroll').evaluate(el => el.scrollWidth <= el.clientWidth));
    if (process.env.ADMIN_PREVIEW) await page.screenshot({animations:'disabled',path:process.env.ADMIN_PREVIEW + '/suggestions.png'});
    await preview.click();
    if (process.env.ADMIN_PREVIEW) await page.screenshot({animations:'disabled',path:process.env.ADMIN_PREVIEW + '/suggestion-detail.png'});
    assert.equal(await detail.locator('h2').innerText(), longTitle);
    assert.equal(await detail.locator('.suggestionBody').innerText(), longContent);
    assert.ok(await detail.locator('.primary').isHidden());
    assert.ok(await detail.locator('.suggestionBody').evaluate(el =>
      el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth));
    await page.keyboard.press('Escape');
    await page.click('#suggestionFilter [value=planned]');
    await suggestion.waitFor({state:'detached'});
    await page.click('#suggestionFilter [value=new]');
    await suggestion.waitFor();
    assert.equal(await note.count(),1);
    await note.locator('select').selectOption('completed');
    await note.waitFor({state:'detached'});
    await page.click('#suggestionFilter [value=completed]');
    await note.waitFor();
    assert.equal(await note.locator('select').inputValue(),'completed');
    assert.match(await note.locator('td').nth(5).innerText(), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/);
    await suggestion.locator('select').selectOption('planned');
    await page.locator('#refreshSuggestions:enabled').waitFor();
    const first = page.locator('#suggestionRows tr').first();
    for (const [direction, author] of [['descending','本地测试'], ['ascending','管理员'], ['none','管理员']]) {
      await order.click();
      await page.locator('#refreshSuggestions:enabled').waitFor();
      assert.equal(await page.locator('#suggestions th[aria-sort]').getAttribute('aria-sort'), direction);
      assert.ok((await first.locator('td').nth(2).innerText()).includes(author));
    }
    await page.click('[data-tab=stats]');
    await page.waitForSelector('#modeRows tr');
    assert.equal(await page.locator('#modeRows tr').count(), Object.keys(modeNames).length);
    assert.equal(await page.locator('#modeRows tr', {hasText:modeNames.city}).count(), 1);
    await page.click('[aria-label="仅查看爆破"]');
    assert.equal(await page.locator('#modeRows tr').count(), 1);
    await page.check('#modePicker input[value=solo]');
    await page.selectOption('#metric', 'seconds');
    assert.equal(await page.locator('#modeRows tr').count(), 2);
    assert.equal(await page.innerText('#barTitle'), '已知时长占比');
    await page.click('#allModes');
    await page.click('#daily');
    await page.waitForFunction(() => document.getElementById('point')?.textContent?.includes('活跃账号'));
    assert.match(await page.inputValue('#month'), /^\d{4}-\d{2}$/);
    assert.equal(await page.locator('#dailyActivity').count(), 0);
    await page.click('[data-tab=audit]');
    await page.waitForSelector('#incidents tr');
    await page.click('[data-tab=origins]');
    await page.waitForFunction(() => !!document.querySelector<HTMLTextAreaElement>('#list')?.value);
    const original = await page.inputValue('#list');
    let urgentPrompt = '';
    page.on('dialog', (dialog) => {
      if (dialog.message().includes('T0')) {
        urgentPrompt = dialog.message();
        return dialog.dismiss();
      }
      return dialog.accept();
    });
    await page.fill('#list', original + '\nhttps://example.org');
    await page.click('#apply');
    await page.waitForSelector('#message:visible');
    await page.click('#reset');
    await page.waitForFunction(
      (v) => document.querySelector<HTMLTextAreaElement>('#list')?.value === v,
      original,
    );
    await page.click('[data-tab=publications]');
    await page.locator('#pubHistory button').first().waitFor();
    assert.equal(await page.innerText('[data-kind=notice]'), '全服通知');
    assert.match(await page.innerText('#pubPriority'), /基础通知/);
    async function savePublication(revision: number) {
      await page.click('#pubSave');
      await page.locator('#pubStatus',{hasText:'已保存'}).waitFor();
      const selected = page.locator('#pubHistory [aria-pressed=true]');
      assert.equal(await selected.locator('strong').innerText(), 'V'+revision);
      assert.doesNotMatch(await page.innerText('#pubHeading'),/V\d/);
      assert.doesNotMatch(await page.innerText('#pubList [aria-pressed=true]'),/V\d/);
      assert.equal(await page.innerText('#pubStatus'), '已保存');
    }
    await page.click('#pubNew');
    await page.fill('#pubTitle','管理台投票');
    await page.fill('#pubBody','选择一项');
    await page.selectOption('#pubAction','poll');
    assert.equal(await page.inputValue('#pubPopup'),'off');
    assert.ok(await page.isHidden('#pubRepeat'));
    await page.selectOption('#pubPopup','open');
    await page.check('#pubRepeat');
    const options = page.locator('#pubOptions input');
    assert.equal(await options.count(), 2);
    assert.ok(await page.locator('#pubOptions button').first().isDisabled());
    await options.first().fill('红色');
    await page.click('#pollAdd');
    await options.last().fill('蓝色');
    await page.getByRole('button', {name:'删除选项 B'}).click();
    assert.deepEqual(await options.evaluateAll(inputs => inputs.map(i => (i as HTMLInputElement).value)), ['红色','蓝色']);
    assert.equal(await options.last().getAttribute('aria-label'),'选项 B');
    assert.ok(await page.isHidden('#pubVotes'));
    if (process.env.POLL_PREVIEW) await page.locator('#pubPollField').screenshot({path:process.env.POLL_PREVIEW+'/edit.png'});
    await page.uncheck('#pubVisible');
    await savePublication(1);
    await page.click('#pubDown');
    await page.locator('#pubStatus',{hasText:'顺序已保存'}).waitFor();
    assert.equal(await page.inputValue('#pubPopup'),'open');
    assert.ok(await page.isChecked('#pubRepeat'));
    assert.equal(await page.locator('#pubHistory button').count(),1);
    await page.click('#pubVotes');
    await page.locator('#voteLog[open] #voteStatus',{hasText:'暂时无人投票'}).waitFor();
    assert.equal(await page.locator('#voteEntries tr').count(),0);
    await page.click('#voteClose');
    for (const kind of ['notice','release']) {
      if (kind==='release') {
        await page.click('[data-kind=release]');
        await page.locator('#pubHeading',{hasText:'编辑更新日志'}).waitFor();
        const legacy = await page.inputValue('#pubBody');
        assert.match(legacy,/大家好，昨天晚上/);
        assert.match(legacy,/1\. 重新设计了游戏主页面/);
        assert.match(legacy,/希望大家多多贡献日活/);
      }
      // The heading changes before history finishes loading. New is ignored while the editor is busy.
      await page.locator('#pubForm:not([inert])').waitFor();
      await page.click('#pubNew');
      await page.locator('#pubHeading', {hasText: kind === 'notice' ? '新增全服通知' : '新增更新日志'}).waitFor();
      await page.fill('#pubTitle','本地发布'+kind);
      const limit = '段落\n'.repeat(9999) + '结尾';
      // Chromium inserts thousands of newlines one by one with fill(). Exercise a real bulk paste.
      await page.context().grantPermissions(['clipboard-write'], { origin: address });
      await page.evaluate(text => navigator.clipboard.writeText(text), limit + '\n');
      await page.focus('#pubBody');
      await page.keyboard.press('Control+v');
      await page.locator('#pubCount.over', { hasText: '10001 / 10000 行' }).waitFor();
      await page.keyboard.press('Backspace');
      await page.locator('#pubCount:not(.over)', { hasText: '10000 / 10000 行' }).waitFor();
      assert.equal(await page.inputValue('#pubBody'), limit);
      assert.match(await page.innerText('#pubCount'), /剩余 .* 字节/);
      if (kind === 'notice') {
        await page.fill('#pubBody', '标题');
        await page.locator('#pubBody').selectText();
        await page.click('#pubFormats [aria-label=加粗]');
        await page.locator('#pubMarkdown strong',{hasText:'标题'}).waitFor();
        await page.fill('#pubBody', Array.from({length:60}, (_,i) => '## 章节 ' + i + '\n- 项目').join('\n'));
        await page.locator('#pubMarkdown h2').last().waitFor();
        await page.click('#pubExpand');
        await page.locator('#pubEditor.expanded').waitFor();
        await page.keyboard.press('Escape');
        await page.locator('#pubEditor.expanded').waitFor({state:'detached'});
        await page.locator('#pubBody').evaluate(el => el.scrollTop = el.scrollHeight);
        await page.waitForFunction(() => {
          const v = document.querySelector('#pubPreview')!;
          return v.scrollTop > 0 && v.scrollHeight - v.clientHeight - v.scrollTop < 2;
        });
        await page.locator('#pubPreview').evaluate(el => el.scrollTop = 0);
        await page.waitForFunction(() => document.querySelector('#pubBody')!.scrollTop === 0);
        await page.uncheck('#pubSync');
        await page.locator('#pubBody').evaluate(el => el.scrollTop = el.scrollHeight);
        await page.waitForFunction(() => document.querySelector('#pubBody')!.scrollTop > 0);
        assert.equal(await page.locator('#pubPreview').evaluate(el => el.scrollTop),0);
        await page.check('#pubSync');
      }
      if (kind === 'release') {
        assert.equal(await page.locator('#pubIntro,#pubClosing').count(), 0);
        await page.fill('#pubBody','调整一\n调整二');
        await page.locator('#pubBody').selectText();
        await page.click('#pubFormats [aria-label=有序列表]');
        await page.locator('#pubMarkdown ol li').nth(1).waitFor();
        assert.equal(await page.inputValue('#pubBody'),'1. 调整一\n2. 调整二');
      }
      await page.fill('#pubBody','测试表格');
      await page.locator('#pubBody').selectText();
      await page.click('#pubFormats [aria-label=插入表格]');
      await page.locator('#pubMarkdown td', { hasText: '测试表格' }).waitFor();
      await page.fill('#pubBody','**回归测试**<em>纯文本</em>' +
        (kind === 'release' ? '\n\n1. 调整一\n2. 调整二\n\n下次见\n\n| 项目 | 数量 |\n| --- | ---: |\n| 调整 | 12 |' : ''));
      assert.equal(await page.isVisible('#pubPriority'),kind==='notice');
      await savePublication(1);
      await page.fill('#pubTitle','改后标题');
      if (kind==='notice') {
        assert.ok(await page.isChecked('#pubPriority [value=""]'));
        await page.check('#pubPriority [value=T0]');
        await page.click('#pubSave');
        assert.match(urgentPrompt,/打断对局/);
        assert.equal(await page.locator('#pubHistory button').count(),1);
        await page.uncheck('#pubVisible');
        await page.check('#pubPriority [value=T1]');
        assert.match(await page.innerText('#pubDelivery'),/空闲.*1 秒.*自动收起/);
      }
      await savePublication(2);
      if (kind==='notice') {
        assert.ok(await page.isChecked('#pubPriority [value=T1]'));
        assert.equal(await page.getAttribute('#pubList [aria-pressed=true]','data-level'),'T1');
      }
      await page.click('#pubHistory [data-revision="1"]');
      await page.locator('#pubSave',{hasText:'恢复此版本'}).waitFor();
      assert.equal(await page.inputValue('#pubTitle'),'本地发布'+kind);
      assert.ok(await page.isDisabled('#pubFormats button:first-child'));
      assert.equal(await page.innerText('#pubMarkdown strong'), '回归测试');
      assert.equal(await page.locator('#pubMarkdown em').count(), 0);
      if (kind==='notice') {
        assert.ok(await page.isDisabled('#pubPriority [value=T0]'));
        assert.ok(await page.isChecked('#pubPriority [value=""]'));
      }
      await savePublication(3);
      assert.equal(await page.locator('#pubHistory button').count(),3);
    }
    await page.click('[data-tab=players]');
    await page.waitForSelector('#users tr');
    assert.ok((await page.innerText('#users')).includes('本地测试'));
    assert.equal(await page.locator('#users button').count(),0);
    assert.equal(await page.locator('[data-tab=deliveryAdmin]').count(),0);
    await page.getByRole('button',{name:'奖励发放'}).click();
    assert.deepEqual(await page.locator('#rewardDialog [data-reward]').allTextContents(), ['直接发放','限时挑战']);
    assert.equal(await page.locator('#rewardEditor [name=skin], #rewardEditor [name=power], #rewardEditor [name=days]').count(),0);
    await page.locator('#grantLog tbody tr',{hasText:'请勾选账号'}).waitFor();
    assert.ok(!await page.isChecked('#globalHistory'));
    await page.click('[data-reward=event]');
    assert.equal(await page.getAttribute('[data-reward=event]', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('[data-reward=grant]', 'aria-pressed'), 'false');
    await page.locator('#challengeLog tbody tr').first().waitFor();
    assert.equal(await page.inputValue('#rewardEditor [name=title]'),'雪夜运送');
    await page.click('#closeRewards');
    assert.ok(await page.isDisabled('[data-op=details]'));
    assert.ok(await page.isDisabled('[data-op=notify]'));
    const adjust = page.locator('[data-op=rating]');
    assert.ok(await adjust.isDisabled());
    const tested = page.getByRole('checkbox', { name: '选择 本地测试', exact: true });
    await tested.check();
    await adjust.click();
    await page.locator('#rankRows', { hasText: '暂无手动调整记录' }).waitFor();
    assert.equal(await page.locator('#rankMetrics button').count(), 7);
    assert.match(await page.innerText('[data-metric=dispatch]'), /死亡退件/);
    assert.equal(await page.getAttribute('[data-metric=experience]', 'aria-pressed'), 'true');
    await page.fill('#rating [name=delta]', '+120');
    await page.fill('#rating [name=reason]', '补发经验');
    assert.match(await page.innerText('#rankPreview'), /Lv\.2 · 120/);
    await page.click('#rating button[type=submit]');
    await page.locator('#rankRows', { hasText: '补发经验' }).waitFor();
    assert.match(await page.innerText('#rankRows'), /经验等级分/);
    await page.fill('#rating [name=delta]', '-18');
    await page.click('[data-metric=city]');
    assert.equal(await page.inputValue('#rating [name=delta]'), '');
    assert.equal(await page.inputValue('#rating [name=reason]'), '');
    await page.fill('#rating [name=delta]', '+120');
    await page.fill('#rating [name=reason]', '赛季补分');
    assert.match(await page.innerText('#rankPreview'), /白银 · 120/);
    await page.click('#rating button[type=submit]');
    await page.locator('#rankRows', { hasText: '赛季补分' }).waitFor();
    await page.click('[data-metric=experience]');
    assert.match(await page.innerText('#rankPreview'), /Lv\.2 · 120/);
    await page.fill('#rating [name=delta]', '+90');
    if (process.env.RATING_PREVIEW) await page.locator('#rating').screenshot({path: process.env.RATING_PREVIEW});
    await page.click('#closeRating');
    await page.locator('#users', { hasText: 'Lv.2 · 120' }).waitFor();
    await page.click('[data-sort=experience]');
    await page.locator('#users tr').first().filter({hasText: 'Lv.2 · 120'}).waitFor();
    await tested.check();
    await page.getByRole('checkbox', { name: '选择 本地管理', exact: true }).check();
    await adjust.click();
    await page.click('[data-metric=city]');
    await page.fill('#rating [name=delta]', '-150');
    await page.fill('#rating [name=reason]', '撤回测试加分');
    assert.match(await page.innerText('#rankPreview'), /-120/);
    assert.equal(await page.locator('#rankPreview tr').count(), 2);
    await page.click('#rating button[type=submit]');
    await page.locator('#rankStatus', {hasText:'已更新 1 人'}).waitFor();
    await page.click('#closeRating');
    await page.locator('#count', {hasText:'已选 0 人'}).waitFor();
    assert.match(await page.innerText('#users'), /Lv\.2 · 120/);
    async function notify(title: string, body: string, count: number) {
      await page.click('[data-op=notify]');
      assert.equal(await recipients.count(), count);
      assert.match(await recipients.first().innerText(), /本地测试 #\d+/);
      if (count === 2) assert.match(await recipients.last().innerText(), /本地管理 #\d+/);
      assert.ok(await composer.locator('#replyHistory').isHidden());
      assert.equal(await composer.locator('[name=body]').inputValue(), '');
      await composer.locator('[name=title]').fill(title);
      await composer.locator('[name=body]').fill(body);
      await send.click();
      await composer.locator('output', { hasText: '已发送给 ' + count + ' 个账号' }).waitFor();
      assert.ok(await send.isHidden());
      await page.click('#closeNotification');
    }
    await page.getByRole('checkbox', { name: '选择 本地管理', exact: true }).check();
    assert.ok(await page.isDisabled('[data-op=reset]'));
    await page.click('[data-op=details]');
    await page.locator('#accountDetails h2', { hasText: '本地管理' }).waitFor();
    assert.match(await page.innerText('#accountDetails h3'), /最近 200 条.*近 30 天/);
    await page.locator('#accountDetails tbody tr').first().waitFor();
    await page.keyboard.press('Escape');
    await page.waitForSelector('#accountDetails tbody tr', { state: 'detached' });
    await page.click('#clear');
    await page.getByRole('checkbox', {name:'选择 本地测试',exact:true}).check();
    await notify('个人提醒', '仅本地测试可见。', 1);
    await page.click('[data-op=rewards]');
    await page.fill('#rewardDialog [name=coins]', '85');
    await page.fill('#rewardDialog [name=diamonds]', '7');
    await page.fill('#rewardDialog [name=reason]', '活动奖励');
    await page.click('#rewardDialog button[type=submit]');
    await page.locator('#rewardDialog output', {hasText:'成功发放至 1 个账号'}).waitFor();
    await page.locator('#rewardLog', {hasText:'活动奖励'}).waitFor();
    assert.match(await page.innerText('#balance'), /85 金币.*7 钻石/);
    await page.click('#closeRewards');
    await page.click('#clear');
    assert.equal(await page.locator('#users :checked').count(), 0);
    await page.check('#all');
    assert.ok(await page.isEnabled('[data-op=rename]'));
    assert.equal(await page.locator('#users :checked').count(),1);
    await page.getByRole('checkbox',{ name:'选择 本地管理',exact:true }).check();
    assert.ok(await page.isDisabled('[data-op=disable]'));
    assert.ok(await page.isDisabled('[data-op=details]'));
    await notify('活动提醒', '组队活动 <b>明天</b> 开始。', 2);
    await page.click('[data-op=rewards]');
    assert.match(await page.innerText('#rewardAudience'),/本地测试.*本地管理/);
    await page.locator('#rewardLog', {hasText:'活动奖励'}).waitFor();
    assert.equal(await page.innerText('#historyScope'),'所选 2 人');
    const bothIds = await page.inputValue('#rewardEditor [name=ids]');
    assert.equal(bothIds.split(' ').sort().join(' '),
      (await page.locator('#users input:checked').evaluateAll(nodes=>nodes.map(n=>(n as HTMLInputElement).value))).sort().join(' '));
    await page.fill('#rewardEditor [name=fragments]','3');
    await page.fill('#rewardEditor [name=crystals]','20');
    await page.fill('#rewardEditor [name=reason]','发放测试');
    await page.click('#rewardEditor [type=submit]');
    await page.locator('#rewardEditor output',{hasText:'成功发放至 2 个账号'}).waitFor();
    await page.locator('#rewardLog tr',{hasText:/3 灵犀碎片、20 星雪结晶.*发放测试/}).first().waitFor();
    await page.click('[data-reward=event]');
    assert.equal(await page.getAttribute('[data-reward=event]', 'aria-pressed'), 'true');
    assert.equal(await page.getAttribute('[data-reward=grant]', 'aria-pressed'), 'false');
    assert.match(await page.inputValue('#rewardEditor [name=ids]'),/^\d+ \d+$/);
    if (process.env.ADMIN_PREVIEW) await page.screenshot({animations:'disabled',path:process.env.ADMIN_PREVIEW + '/reward-event.png'});
    await page.click('#rewardEditor [type=submit]');
    await page.locator('#rewardEditor output',{hasText:'活动已发布'}).waitFor();
    await page.locator('#rewardEvents',{hasText:'雪夜运送'}).waitFor();
    await page.click('[data-reward=grant]');
    await page.fill('#rewardDialog [name=coins]', '3');
    await page.fill('#rewardDialog [name=reason]', '批量赠送');
    await page.click('#rewardDialog button[type=submit]');
    await page.locator('#rewardDialog output',{hasText:'成功发放至 2 个账号'}).waitFor();
    await page.locator('#rewardLog tr',{hasText:'批量赠送'}).nth(1).waitFor();
    await page.click('#closeRewards');
    await page.getByRole('checkbox',{ name:'选择 本地管理',exact:true }).uncheck();
    await page.click('[data-op=rewards]');
    const history = page.locator('#rewardLog');
    const receiver = history.locator('td:nth-child(2)');
    await history.filter({hasText:'批量赠送'}).waitFor();
    assert.deepEqual(await receiver.allTextContents(),Array(3).fill('本地测试 #' + await page.inputValue('#rewardEditor [name=ids]')));
    assert.match(await page.innerText('#balance'),/88 金币.*7 钻石.*3 灵犀碎片.*20 星雪结晶/);
    const selected = await page.inputValue('#rewardEditor [name=ids]');
    assert.ok(await page.locator('#rewardDialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if (process.env.ADMIN_PREVIEW) await page.screenshot({animations:'disabled',path:process.env.ADMIN_PREVIEW + '/reward-selected.png'});
    await page.check('#globalHistory');
    await receiver.filter({hasText:'本地管理'}).first().waitFor();
    assert.equal(await page.inputValue('#rewardEditor [name=ids]'), selected);
    assert.equal(await page.inputValue('#rewardEditor [name=scope]'), 'ids');
    if (process.env.ADMIN_PREVIEW) await page.screenshot({animations:'disabled',path:process.env.ADMIN_PREVIEW + '/reward-grants.png'});
    await page.uncheck('#globalHistory');
    await history.filter({hasText:'批量赠送'}).waitFor();
    assert.deepEqual(await receiver.allTextContents(),Array(3).fill('本地测试 #' + await page.inputValue('#rewardEditor [name=ids]')));
    await page.fill('#rewardEditor [name=ids]','');
    await history.filter({hasText:'请勾选账号'}).waitFor();
    assert.equal(await page.innerText('#rewardAudience'),'尚未指定账号');
    await page.fill('#rewardEditor [name=ids]',bothIds);
    await page.click('[data-reward=event]');
    assert.equal(await page.inputValue('#rewardEditor [name=ids]'),bothIds);
    assert.match(await page.innerText('#rewardAudience'),/已选 2 人/);
    await page.click('[data-reward=grant]');
    await receiver.filter({hasText:'本地管理'}).first().waitFor();
    assert.equal(await page.inputValue('#rewardEditor [name=ids]'),bothIds);
    await page.fill('#rewardEditor [name=ids]',selected);
    await history.filter({hasText:'批量赠送'}).waitFor();
    assert.match(await page.innerText('#rewardAudience'),/本地测试/);
    await page.selectOption('#rewardEditor [name=scope]', 'all');
    assert.equal(await page.innerText('#rewardAudience'),'发给全部启用账号');
    assert.equal(await receiver.count(),3);
    await page.selectOption('#rewardEditor [name=scope]', 'ids');
    await page.check('#globalHistory');
    await receiver.filter({hasText:'本地管理'}).first().waitFor();
    await page.click('#closeRewards');
    await page.click('[data-op=rewards]');
    await history.filter({hasText:'批量赠送'}).waitFor();
    assert.ok(!await page.isChecked('#globalHistory'));
    assert.deepEqual(await receiver.allTextContents(),Array(3).fill('本地测试 #' + await page.inputValue('#rewardEditor [name=ids]')));
    await page.click('#closeRewards');
    await page.click('[data-sort=login]');
    await page.click('#exit');
    await page.waitForSelector('#token');
    assert.equal(await page.inputValue('#token'), '');
  } finally {
    await page.close();
  }
}

export async function checkPollSummary(browser: Browser, address: string, token: string, id: number) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  page.setDefaultTimeout(5000);
  let logs = 0;
  page.on('request', req => { if (req.url().includes('&votes')) logs++; });
  try {
    await page.goto(address + '/admin/');
    await page.fill('#token', token);
    await page.click('#login button');
    await page.click('[data-tab=publications]');
    await page.locator('#pubList [data-id="' + id + '"][aria-pressed=true]').waitFor();
    await page.locator('#pollSummary', {hasText:'共 1 票'}).waitFor();
    assert.deepEqual(await page.locator('#pubOptions b').allTextContents(), ['0%', '100%']);
    assert.equal(await page.locator('#pubOptions progress').count(), 2);
    assert.equal(await page.locator('#pubOptions input').count(), 0);
    assert.ok(await page.isDisabled('#pubAction'));
    assert.ok(await page.isHidden('#pollAdd'));
    assert.ok(await page.evaluate(() => {
      const editor = document.getElementById('pubEditor')!.getBoundingClientRect();
      const options = document.getElementById('pubOptions')!.getBoundingClientRect();
      const log = document.getElementById('pubVotes')!.getBoundingClientRect();
      return editor.bottom < options.top && options.bottom < log.top;
    }));
    assert.equal(logs, 0);
    if (process.env.POLL_PREVIEW) await page.locator('#pubPollField').screenshot({path:process.env.POLL_PREVIEW+'/results.png'});
    await page.click('#pubVotes');
    await page.locator('#voteEntries tr',{hasText:'投票玩家'}).waitFor();
    assert.equal(logs, 1);
    assert.equal(await page.innerText('#voteEntries td:nth-child(4)'), '蓝色');
    await page.click('#voteClose');
  } finally {
    await page.close();
  }
}
