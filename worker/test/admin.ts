import { articleBytes } from '../../shared/publications';
import { rules } from '../../shared/simulation/version';
import assert from 'node:assert/strict';
import { emptyPrize } from '../../shared/rewards';
import type { FestivalPage } from '../../shared/festival';
import type { NotificationPage } from '../../shared/accounts';
import type { CollectionPage } from '../../shared/collection';
import type { AdminRewardsPage } from '../src/admin/rewards';
import type { Settlement } from '../../shared/cloud';

export async function testSuggestionOrder(endpoint: string, admin: string, seed: (sql: string) => void) {
  // Cross a page boundary within an equal timestamp and another within the undated rows.
  seed(`WITH RECURSIVE rows(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM rows WHERE n<75)
    INSERT INTO suggestions(category,title,content,mode,arena,created,status,status_updated)
    SELECT '玩法建议','排序 '||n,'测试状态更新时间','lobby',-1,n,'ignored',
      CASE WHEN n<=31 THEN 2000 WHEN n<=37 THEN 1000 END FROM rows ORDER BY n`);
  type Row = { id: number; title: string; statusUpdated: number | null };
  for (const order of ['asc', 'desc']) {
    const found: Row[] = [];
    const query = new URLSearchParams({ order, status: 'ignored' });
    for (let page = 0; page < 3; page++) {
      const res = await fetch(endpoint + '/admin/api/suggestions?' + query, {
        headers: { authorization: 'Bearer ' + admin },
      });
      assert.equal(res.status, 200);
      const { suggestions, more }: { suggestions: Row[]; more: boolean } = await res.json();
      assert.equal(more, page < 2);
      found.push(...suggestions);
      const last = suggestions.at(-1)!;
      query.set('before', String(last.id));
      query.set('updated', String(last.statusUpdated ?? 0));
    }
    const range = (from: number, to: number) => Array.from({length: to - from + 1},
      (_, i) => '排序 ' + (order === 'asc' ? from + i : to - i));
    const early = range(32, 37), late = range(1, 31);
    const dated = order === 'asc' ? [...early, ...late] : [...late, ...early];
    assert.deepEqual(found.map(r => r.title), [...dated, ...range(38, 75)]);
  }
}

export async function testAdmin(endpoint: string, admin: string, secret: string) {
  async function call(path: string, body?: object, status = 200, key = admin) {
    const r = await fetch(endpoint + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, status, path);
    return r.json();
  }
  const api = '/admin/api/';
  await call(api + 'players', undefined, 401, secret);
  for (const path of [
    'overview',
    'players',
    'suggestions',
    'history',
    'incidents',
    'stats',
    'network',
    'origins',
  ])
    await call(api + path);
  const articles = api + 'publications';
  await call(articles+'?kind=notice',undefined,401,secret);
  for (const kind of ['notice','release']) {
    const view = () => call('/profile?publications='+kind);
    const original = await view();
    assert.equal(original.length,kind==='notice'?4:7);
    const content = { title: '首版', body: '原文', ...(kind==='notice'?{action:'none'}:{}) };
    const draft = {kind,content,visible:false};
    await call(articles,draft,401,secret);
    await call(articles,{...draft,content:{...content,body:''}},400);
    const first = await call(articles,draft);
    assert.deepEqual(await view(),original);
    const long = { ...content, title: '新标题', body: ('文'.repeat(65) + '\n').repeat(9999) };
    long.body += 'x'.repeat(articleBytes - Buffer.byteLength(JSON.stringify(long)));
    const edit = { ...draft, ...first, visible: true, content: long };
    await call(articles, { ...edit, content: { ...long, body: long.body + 'x' } }, 400);
    await call(articles, { ...edit, content: { ...long, body: '一\n'.repeat(10000) } }, 400);
    const published = await call(articles,edit);
    await call(articles,edit,409);
    assert.deepEqual((await view())[0],kind === 'notice' ? { ...edit.content, ...published } : edit.content);
    const path = articles+'?id='+first.id;
    await call(path+'&history',undefined,401,secret);
    assert.deepEqual((await call(path+'&revision=1')).content,content);
    await call(articles,{...draft,id:first.id,revision:2});
    assert.deepEqual(await view(),original);
    const history = await call(path+'&history');
    assert.deepEqual(history.entries.map((e:{revision:number}) => e.revision),[3,2,1]);
    assert.deepEqual((await call(path+'&revision=2')).content,edit.content);
    assert.equal((await call(path+'&history&before=2')).entries.length,1);
  }
  const inbox = api + 'suggestions';
  const [suggestion] = (await call(inbox + '?status=new')).suggestions;
  assert.equal(suggestion.status, 'new');
  assert.equal(suggestion.statusUpdated, null);
  const { id } = suggestion;
  await call(inbox, { id, status: 'ignored' }, 401, secret);
  await call(inbox, { id: 0, status: 'ignored' }, 400);
  await call(inbox, { id: String(id), status: 'ignored' }, 400);
  await call(inbox, { id: Number.MAX_SAFE_INTEGER, status: 'ignored' }, 404);
  for (const status of ['bogus', '__proto__', '', null, ['ignored']]) {
    await call(inbox, { id, status }, 400);
  }
  await call(inbox + '?status=constructor', undefined, 400);
  for (const invalid of ['order=other', 'updated=1', 'order=asc&before=1', 'order=desc&before=2&updated=-1'])
    await call(inbox + '?' + invalid, undefined, 400);
  assert.deepEqual((await call(inbox + '?status=new&before=' + id)).suggestions, []);
  assert.deepEqual(await call(inbox, { id, status: 'new' }), { id, status: 'new', statusUpdated: null });
  let previous = 0;
  for (const status of ['planned', 'completed', 'ignored', 'new']) {
    const saved = await call(inbox, { id, status, statusUpdated: 1 });
    const { statusUpdated } = saved;
    assert.ok(Number.isSafeInteger(statusUpdated) && statusUpdated >= suggestion.created && statusUpdated > previous);
    previous = statusUpdated;
    assert.deepEqual(saved, { id, status, statusUpdated });
    const page = await call(inbox + '?status=' + status + '&before=' + (id + 1));
    assert.deepEqual(page.suggestions, [{ ...suggestion, status, statusUpdated }]);
    assert.deepEqual(await call(inbox, { id, status }), saved);
    if (status !== 'new') assert.deepEqual((await call(inbox + '?status=new')).suggestions, []);
  }
  const draft = { category:'平衡性', title:' 调整奖励 ', content:'增加胜利奖励。', status:'planned', player:1 };
  await call(inbox + '/create', draft, 401, secret);
  await call(inbox + '/create', {...draft, status:'bad'}, 400);
  await call(inbox + '/create', {...draft, title:'   '}, 400);
  const added = await call(inbox + '/create', draft);
  const [note] = (await call(inbox + '?status=planned')).suggestions;
  assert.equal(note.statusUpdated, null);
  assert.deepEqual([note.id,note.player,note.name,note.title,note.context],[added.id,null,'管理员','调整奖励','管理台']);
  assert.equal((await call(inbox + '?before=' + added.id)).suggestions[0].id, id);
  assert.equal((await call(api + 'overview')).serverOnline, false);
  await call(api + 'monitor', undefined, 401, secret);
  assert.equal((await call(api + 'monitor')).current, null);
  const now = Date.now();
  const uuid = crypto.randomUUID();
  const bucket = { hour: Math.floor(now / 3600000), room: uuid, mode: 'duel' };
  const direct = { up: 23, down: 1500000, rx: 3, tx: 4 };
  const beat = {
    rules,
    uptime: 5,
    resources: {
      cores:8, cpu:92, processCpu:123, loop:12, stall:14, interval:5000, total:10000, available:625,
      estimated:true, rss:3000, heap:50, heapLimit:500,
    },
    rooms: [{
      matchId: uuid, code: 'ABCDEFGH', listed: true, quick: true, casual: false, mode: 'duel',
      map: '测试', status: '对战中', seconds: 30, online: 0, away: 0, capacity: 2, players: [],
    }],
    directory: [],
    incidents: [
      {
        player: 2,
        reason: '测试异常',
        minute: Math.floor(now / 60000),
        hits: 1,
        level: 1,
        banUntil: now + 50000,
      },
    ],
    traffic: {
      recent: { up: 18, down: 5, rx: 3, tx: 1, rtc: direct },
      peak: 0,
      p95: 1,
      p99: 2,
      rtt: 5,
      buckets: [
        { ...bucket, kind: 'WS 输入', up: 10, down: 5, rx: 2, tx: 1 },
        { ...bucket, kind: 'WS RTC 协商', up: 8, down: 0, rx: 1, tx: 0 },
        { ...bucket, kind: 'RTC 广播', ...direct },
      ],
    },
  };
  await call('/internal/heartbeat', { ...beat, rules: rules - 1 }, 400, secret);
  await call('/internal/heartbeat', beat, 200, secret);
  const monitor = await call(api+'monitor');
  assert.deepEqual(monitor.current.resources,beat.resources);
  assert(monitor.received>=now && monitor.received<=monitor.now);
  assert.deepEqual(monitor.history,[{at:monitor.received,cpu:92,loop:12,memory:93.8}]);
  assert.equal(monitor.current.p99,2);
  assert(!('incidents' in monitor.current));
  const report = await call(api + 'network');
  assert.deepEqual(report.total, { up: 18, down: 5, rx: 3, tx: 1 });
  assert.deepEqual(report.rtc.total, direct);
  for (const path of [report, report.rtc]) {
    assert.deepEqual(path.today, path.total);
    assert.equal(path.hours.length, 24);
    assert.equal(path.hours.reduce((n: number, row: { up: number }) => n + row.up, 0), path.total.up);
    assert.deepEqual(path.modes, [{ name: 'duel', ...path.total }]);
    assert.deepEqual(path.rooms, [{
      room: uuid, mode: 'duel', firstHour: bucket.hour, status: '对战中', ended: null, ...path.total,
    }]);
  }
  const sample = await call(api + 'network?live=1');
  assert.equal(sample.recent.up, 18);
  assert.deepEqual(sample.recent.rtc, direct);
  assert.equal('total' in sample, false);
  assert.equal('accounts' in await call(api + 'live'), false);
  await call(api + 'live', undefined, 401, secret);
  assert.equal((await call(api + 'incidents')).incidents[0].hits, 1);
  await call('/internal/heartbeat',{...beat,resources:{...beat.resources,cpu:111},incidents:[],traffic:undefined},200,secret);
  const missing = await call(api+'monitor');
  assert.equal(missing.current.resources,undefined);
  assert.deepEqual(missing.history,monitor.history);

  assert.ok((await call(api + 'players?q=测试账号')).players[0].until > now);
  await call(api + 'players', { id: 2, action: 'unban' });
  assert.equal((await call(api + 'players?q=测试账号')).players[0].until, 0);
  await call(api + 'players', { ids: [1, 2], action: 'disable' }, 400);
  const rewardsPath = api + 'rewards';
  const ledger = (filter: string): Promise<AdminRewardsPage> => call(rewardsPath + '?' + filter);
  const grant = {
    ids:[2], request:crypto.randomUUID(), prize:{...emptyPrize(),coins:25,diamonds:4}, reason:'本地测试',
  };
  const firstPreview = await call(rewardsPath,{...grant,action:'preview'});
  const firstSend = {...grant,action:'send',fingerprint:firstPreview.fingerprint};
  await call(rewardsPath,firstSend);
  await call(rewardsPath,firstSend);
  assert.equal((await ledger('ids=2')).balance?.coins,25);
  await call(rewardsPath,{...firstSend,prize:{...grant.prize,coins:100}},409);
  const played = Date.now();
  const result: Settlement = {
    uuid,
    played,
    seconds: 90,
    mode: 'duel',
    participants: 2,
    roster: {
      room: 'ABCDEFGH',
      capacity: 2,
      source: 'quick',
      arena: 0,
      reason: null,
      members: [1, 2].map((player) => ({ player, power: player, slot: player - 1, takeover: 0 })),
    },
    rows: [1, 2].map((id) => [
      id,
      {
        uuid,
        played,
        mode: 'duel',
        power: id,
        arena: 0,
        online: 1,
        rank: id,
        won: 2 - id,
        mvp: 2 - id,
        kills: 2 - id,
        deaths: id - 1,
        assists: 0,
        damage: 500,
      },
    ]),
    details: [1, 2].map((id) => [
      id,
      { team: id, journey: { gifts: 0, dodges: 1, reversals: 1 }, feat: true, rated: true, win: id === 1 },
    ]),
    duel: { a: 1, b: 2, result: 1 },
  };
  await call('/internal/settle', result, 403);
  await call('/internal/settle', { ...result, mode: 'spy' }, 400, secret);
  await Promise.all([1, 2].map(() => call('/internal/settle', result, 200, secret)));
  const afterGame = (await ledger('ids=2')).balance;
  assert.equal(afterGame?.coins,38);
  assert.equal(afterGame?.diamonds,5);
  const batch = { ids:[1,2], prize:{...emptyPrize(),coins:11,diamonds:5}, reason:'全员奖励', request:crypto.randomUUID() };
  const history = async () => (await ledger('ids=2')).history.length;
  const before = await history();
  const check = {...batch,action:'preview'};
  await call(rewardsPath, check, 401, secret);
  await call(rewardsPath,{...check,ids:[1,1]},400);
  await call(rewardsPath,{...check,ids:[1,99999999]},400);
  await call(rewardsPath,{...check,prize:{...batch.prize,coins:Number.MAX_SAFE_INTEGER}},400);
  const batchPreview = await call(rewardsPath,check);
  const payout = {...batch,action:'send',fingerprint:batchPreview.fingerprint};
  await call(rewardsPath,{...payout,fingerprint:'stale'},409);
  assert.equal(await history(),before);
  const reply = await call(rewardsPath,payout);
  assert.equal(reply.recipients,2);
  assert.deepEqual(await call(rewardsPath,{...payout,ids:[2,1]}),reply);
  await call(rewardsPath,{...payout,ids:[1]},409);
  await call(rewardsPath,{...payout,prize:{...batch.prize,coins:22}},409);
  assert.equal(await history(),before+1);
  for (const id of batch.ids) {
    const [entry] = (await ledger('ids='+id)).history;
    assert.equal(entry.coins,11);
    assert.equal(entry.diamonds,5);
  }
  const { games } = await call(api + 'history?source=quick');
  assert.equal(games.length, 1);
  const archived = await call(api + 'network');
  for (const path of [archived, archived.rtc]) {
    assert.equal(path.rooms[0].ended, played);
    assert.equal(path.rooms[0].status, null);
  }
  assert.deepEqual((await call(api + 'history?match=' + uuid)).games, games);
  assert.deepEqual((await call(api + 'history?match=' + uuid.slice(0, 12))).games, []);
  assert.deepEqual(
    games[0].members.map((m: { delta: number }) => m.delta),
    [40, 0],
  );

  // Account 1 takes over a winning AI. Its profile totals are checked next.
  const late = structuredClone(result);
  late.uuid = crypto.randomUUID();
  late.roster.members[0].takeover = 1;
  for (const [, row] of late.rows) row.uuid = late.uuid;
  for (const [, detail] of late.details) detail.rated = false;
  const { duel } = late;
  delete late.duel;
  const settle = (body: Settlement, status: number) => call('/internal/settle', body, status, secret);
  await settle(late, 400);
  await settle({ ...late, rows: [late.rows[0]], details: [late.details[0]] }, 400);
  late.rows.shift();
  late.details.shift();
  await settle({ ...late, duel }, 400);
  await call(rewardsPath, undefined, 401, secret);
  const origin = (await call(api + 'origins')).origins[0];
  async function profile<T>(action: string, data: object = {}, status = 200): Promise<T> {
    const reply = await fetch(endpoint + '/profile', {
      method: 'POST', headers: { origin },
      body: JSON.stringify({ name: '测试账号', key: 'b'.repeat(64), action, ...data }),
    });
    assert.equal(reply.status,status);
    return reply.json();
  }
  const offers = (event?: number, status = 200) => profile<CollectionPage>('collection',
    event === undefined ? {} : {collection:{op:'claim', event}},status);
  const notices = () => profile<NotificationPage>('notifications');
  const grants = async () => (await ledger('ids=2')).history;
  assert.deepEqual((await call(rewardsPath)).history, []);
  const festival = () => profile<FestivalPage>('festival');
  const original = await festival();
  assert.deepEqual((await ledger('ids=2')).balance, {coins:49,diamonds:10,fragments:0,crystals:original.points});
  const all = (await ledger('global=1')).history;
  assert.ok(all.some(m=>m.player===1));
  assert.deepEqual((await ledger('ids=2,1')).history,all.filter(m=>m.player===1 || m.player===2));
  assert.deepEqual((await ledger('ids=2&before='+(await grants())[0].id)).history,(await grants()).slice(1));
  for (const filter of ['ids=0','ids=1,1','ids=3,&global=1','ids=2&global=1','ids=2&before=0'])
    await call(rewardsPath+'?'+filter,undefined,400);
  const initial = await notices();
  assert.equal(initial.unread,2);
  assert.deepEqual((await offers()).events,[]);
  assert.deepEqual((await grants()).map(m => [m.coins,m.coinsAfter,m.diamondsAfter]),[[11,49,10],[25,25,4]]);
  for (const note of initial.notifications) {
    assert.equal(note.title,'奖励到账');
    await profile('readNotification',{id:note.id});
  }
  assert.equal((await notices()).unread,0);
  const prize = { ...emptyPrize(), coins:15, fragments:2, crystals:20 };
  const delivery = { ids:[2], prize, reason:'活动回信', note:'内部说明', request:crypto.randomUUID() };
  await call(rewardsPath,{...delivery,action:'preview',prize:{...prize,power:0,skin:1}},400);
  for (const crystals of [-1,0.5,1000001])
    await call(rewardsPath,{...delivery,action:'preview',prize:{...prize,crystals}},400);
  const preview = await call(rewardsPath,{...delivery,action:'preview'});
  assert.equal(preview.recipients,1);
  const send = {...delivery,action:'send',fingerprint:preview.fingerprint};
  await call(rewardsPath,{...send,prize:{...prize,power:0,skin:1}},400);
  await call(rewardsPath,{...send,ids:[1,2]},409);
  await Promise.all([1,2].map(()=>call(rewardsPath,send)));
  const received = await notices();
  assert.equal(received.unread,1);
  assert.match(received.notifications[0].body,/活动回信.*15 金币.*2 灵犀碎片.*20 星雪结晶.*49 → 64/s);
  assert.equal((await festival()).points,original.points+20);
  const [paid] = await grants();
  assert.equal(paid.coinsAfter,64);
  assert.equal(paid.crystals,20);
  assert.equal(paid.skin,0);
  assert.equal(paid.badge,0);
  assert(!JSON.stringify(received).includes('内部说明'));
  const correction = {...delivery,prize:{...emptyPrize(),crystals:500},correction:paid.id,request:crypto.randomUUID()};
  const corrected = await call(rewardsPath,{...correction,action:'preview'});
  await call(rewardsPath,{...correction,action:'send',fingerprint:corrected.fingerprint});
  assert.equal((await grants())[0].correction,paid.id);
  const correctedPage = await festival();
  assert.equal(correctedPage.points,original.points+520);
  assert.equal(correctedPage.stats.games,original.stats.games);
  assert.deepEqual((await ledger('ids=2')).balance,{coins:64,diamonds:10,fragments:2,crystals:correctedPage.points});
  const start = Date.now()-55000;
  const event = {
    title:'一封回信', mode:'duel', games:1, wins:0, gifts:0, hero:2, stock:1,
    starts:start, ends:start+1200000, deadline:start+2400000,
    prize:{ ...emptyPrize(),diamonds:2,crystals:10 },
  };
  const publish = { action:'publish',request:crypto.randomUUID(),event,ids:[2] };
  await call(rewardsPath,{...publish,event:{...event,prize:{...event.prize,power:2,skin:2,days:3}}},400);
  const eventId = (await call(rewardsPath,publish)).id;
  assert.equal((await call(rewardsPath,publish)).id,eventId);
  await offers(eventId,400);
  late.seconds = 45;
  late.played = Date.now();
  late.rows[0][1].played = late.played;
  await settle(late, 200);
  const earned = (await offers()).events[0];
  assert.deepEqual([earned.played,earned.reserved,earned.remaining],[1,1,0]);
  assert.equal((await festival()).stats.grantedCrystals,520);
  await call(rewardsPath,{action:'pause',id:eventId,pause:true});
  const claimed = await Promise.all([1,2].map(()=>offers(eventId)));
  for (const page of claimed) {
    assert(page.events[0].claimed);
    assert.equal(page.tickets.filter(t=>t.days===3 && t.power===2 && t.skin===2).length,0);
    assert.equal(page.diamonds,12);
    assert.equal(page.unreadNotifications,3);
  }
  const notes = (await notices()).notifications.filter(m => m.body.startsWith(event.title));
  assert.equal(notes.length,1);
  assert.match(notes[0].body,/2 钻石.*10 星雪结晶.*10 → 12/s);
  assert.equal((await festival()).stats.grantedCrystals,530);
  assert.equal((await grants()).filter(m=>m.reason===event.title).length,1);
  assert.equal((await call(rewardsPath+'?events=1')).events[0].paid,1);
  const [archive] = (await call(api + 'history?q=' + late.uuid)).games;
  assert.equal(archive.participants, 2);
  assert.deepEqual(archive.members.map((m: { takeover: number; rank: number | null }) => [m.takeover, m.rank]), [
    [1, null], [0, 2],
  ]);
}
