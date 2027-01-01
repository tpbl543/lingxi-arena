import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import WebSocket from 'ws';
import { createGameServer } from '../src/game/server';
import { session } from '../src/game/session';
import { assemblyMs, holdMs, probeByte, type Notice } from '../../shared/protocol';
import { Instance, validatePass } from '../src/game/instance';
import { batchID } from '../../shared/lockstep/batch';
import { closing, second } from '../../shared/festival';

import { origin, profile, launch, listen, until, localControl } from './control-fixture';
const code = 'ABCDEFGH';
const rankedOptions = { mode: 'tower', map: 0, level: 1, size: 3 } as const;
test('休闲钟城在活动中复算个人送达，接管、AI 代打和挂机不计，活动结束恢复转发', t => {
  t.mock.timers.enable({ apis: ['Date'], now: second });
  function start() {
    const plan = launch(4, { mode: 'gift', map: 9, level: 1, size: 4, casual: true });
    plan.quick = true;
    const room = new Instance(code, plan);
    const link = () => ({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} });
    const seats = plan.members.map(({ player }) => room.enter(link(), { type: 'start', code, player, launch: plan }));
    return { room, seats, link };
  }
  const { room, seats, link } = start();
  assert.equal(room.timeline?.relay, false);
  assert(room.game);
  assert.equal(room.result()?.festivalGifts, undefined);
  const late = room.takeover(link(), profile(5), 4);
  room.drop(seats[2], false);
  const { fighters } = room.game;
  Object.assign(fighters[0], { delivered: 3, objectives: 12 });
  fighters[1].total = 10;
  Object.assign(fighters[2], { human: true, delivered: 5, objectives: 5 });
  Object.assign(fighters[late.slot], { delivered: 1, objectives: 1 });
  room.game.rank = 1;
  room.finished = performance.now();
  room.tick = 60 * 44;
  assert.equal(room.result()?.festivalGifts, undefined);
  room.tick = 60 * 303;
  const result = room.result()!;
  assert.deepEqual(result.festivalGifts?.map(([id, score]) => [id, score.delivered]), [[1, 3], [2, 0]]);
  assert.equal(result.roster.source, 'casual');
  assert.deepEqual(result.rows, []);
  assert.deepEqual(result.details, []);
  t.mock.timers.setTime(closing);
  assert.equal(room.result()?.festivalGifts, undefined);
  assert.equal(start().room.timeline?.relay, true);
});
test('家庭服只受理大厅预留的席位，全部到齐才启动，临时断开不能改写席位', () => {
  const plan = launch(6, rankedOptions);
  const r = new Instance(code, plan);
  for (const { player, slot, ticket } of [...plan.members].reverse()) {
    const pass = { type: 'start', code, player, launch: plan } as const;
    assert(validatePass(pass));
    assert(!validatePass({ ...pass, player: { ...player, id: 200 } }));
    const link = { readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} };
    assert.equal(r.enter(link, pass).ticket, ticket);
    assert.equal(r.started, slot === 0);
  }
  assert(r.rated);
  r.advance(performance.now() + 90);
  assert(r.tick > 0);
  const aborted = r.result()!;
  assert.equal(aborted.roster.source, 'aborted');
  assert.equal(aborted.rows.length, 0);
  assert.equal(aborted.roster.members.length, 6);
  assert(r.game);
  r.game.rank = 1;
  r.finished = performance.now();
  const result = r.result()!;
  assert.equal(result.uuid, plan.matchId);
  assert.equal(result.rows.length, 6);
  assert(result.details.every(([, d]) => d.rated));
});

test('接管者只进对局档案，再来一局从开局参战恢复结算', () => {
  const plan = launch(1);
  const r = new Instance(code, plan);
  const link = { readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} };
  const first = r.enter(link, { type: 'start', code, player: plan.members[0].player, launch: plan });
  const late = r.takeover({ ...link }, profile(2), 1);
  const end = () => {
    assert(r.game);
    r.game.rank = 2;
    r.game.fighters[1].rank = 1;
    r.finished = performance.now();
    return r.result()!;
  };
  const result = end();
  assert.deepEqual(result.roster.members.map((m) => m.takeover), [0, 1]);
  assert.deepEqual(result.rows.map(([id]) => id), [1]);
  assert.deepEqual(result.details.map(([id]) => id), [1]);
  for (const seat of [first, late]) r.command(seat, { type: 'rematch', ready: true }, performance.now());
  for (const seat of [first, late]) r.command(seat, { type: 'lock' }, performance.now());
  r.advance(r.deadline);
  const next = end();
  assert.notEqual(next.uuid, result.uuid);
  assert.deepEqual(next.roster.members.map((m) => m.takeover), [0, 0]);
  assert.deepEqual(next.rows.map(([id]) => id), [1, 2]);
});

test('家庭服仅开放游戏连接，真实 WebSocket 验票、重连、断开控制端继续对局、落盘重试', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lingxi-game-'));
  const outbox = join(dir, 'retry.sqlite');
  const { api, secret, url, beats, deliveries, passes, setOffline } = await localControl();
  let server = createGameServer({ url, secret, outbox });
  t.after(() => {
    server.close();
    api.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const game = await listen(server);
  await until(async () => (await fetch(game + '/healthz')).ok);
  assert.equal((await fetch(game + '/profile')).status, 404);
  assert.equal((await fetch(game + '/admin')).status, 404);
  const plan = launch(1);
  plan.listed = true;
  const { player, ticket: rosterTicket } = plan.members[0];
  async function connect(ticket: string, serverRTC = false) {
    const ws = new WebSocket(game.replace('http', 'ws') + '/rooms', { origin });
    const notices: string[] = [];
    let frames = 0;
    ws.on('message', (data, binary) => {
      if (!binary) notices.push(JSON.parse(data.toString()).type);
      else if (Buffer.isBuffer(data) && data[0] === batchID) frames++;
    });
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'enter', ticket, serverRTC }));
    return { ws, notices, frames: () => frames };
  }
  const first = crypto.randomUUID();
  passes.set(first, { type: 'start', code, player, launch: plan });
  const a = await connect(first);
  await until(() => a.frames() > 0);
  assert(a.notices.includes('begin'));
  const replay = await connect(first, true);
  await until(() => replay.notices.includes('error'));
  assert.deepEqual(replay.notices, ['error']);
  const resume = crypto.randomUUID();
  passes.set(resume, { type: 'resume', ticket: rosterTicket, code, player });
  const b = await connect(resume);
  await until(() => b.frames() > 0 && a.ws.readyState === 3);
  await until(() => beats.at(-1)?.directory[0]?.code === code);
  assert(!JSON.stringify(beats).includes(rosterTicket));
  assert.equal(beats.at(-1)?.rooms[0].matchId, plan.matchId);
  assert(beats.some((beat) => beat.traffic?.buckets.some((row) => row.room === plan.matchId)));
  const resources = beats.at(-1)?.resources;
  assert(resources && resources.total > 0 && resources.rss > 0 && resources.interval > 0);
  assert.deepEqual(await (await fetch(game + '/healthz')).json(), {ok:true});
  const oldClosed = once(b.ws, 'close');
  const takeover = crypto.randomUUID();
  passes.set(takeover, { type: 'recover', code, player, leave: false });
  const current = await connect(takeover);
  assert.equal((await oldClosed)[0], 4001);
  await until(() => current.frames() > 0);
  for (const pass of [
    { type: 'resume', code, player, ticket: rosterTicket },
    { type: 'recover', code, player: profile(99), leave: true },
  ] as const) {
    const ticket = crypto.randomUUID();
    passes.set(ticket, pass);
    const denied = await connect(ticket);
    await until(() => denied.notices.includes('error'));
    assert.equal(current.ws.readyState, WebSocket.OPEN);
  }
  const spectatorTicket = crypto.randomUUID();
  passes.set(spectatorTicket, { type: 'join', player: profile(2), code });
  const spectator = await connect(spectatorTicket);
  await until(() => spectator.notices.includes('liveChoices'));
  spectator.ws.send('{"type":"watch"}');
  await until(() => spectator.frames() > 0);
  spectator.ws.send('{"type":"chat","text":"silent","secret":false}');
  spectator.ws.send('{"type":"takeover","slot":1}');
  const replacedVisitor = once(spectator.ws, 'close');
  const nextVisit = crypto.randomUUID();
  passes.set(nextVisit, { type: 'join', player: profile(2), code });
  const visitor = await connect(nextVisit);
  await until(() => visitor.notices.includes('liveChoices'));
  assert.equal((await replacedVisitor)[0], 4001);
  const replacementTicket = crypto.randomUUID();
  passes.set(replacementTicket, { type: 'join', player: profile(3), code });
  const replacement = await connect(replacementTicket);
  await until(() => replacement.notices.includes('liveChoices'));
  replacement.ws.send('{"type":"takeover","slot":1}');
  await until(() => replacement.frames() > 0);
  assert(!current.notices.includes('chat'));
  const release = crypto.randomUUID();
  const displaced = once(replacement.ws, 'close');
  passes.set(release, { type: 'recover', code, player: profile(3), leave: true });
  const leaving = await connect(release);
  assert.equal((await displaced)[0], 4001);
  await until(() => leaving.notices.includes('released'));
  assert(!beats.at(-1)?.rooms[0].players.some((p) => p.id === 3));
  const gone = crypto.randomUUID();
  passes.set(gone, { type: 'recover', code, player: profile(3), leave: false });
  const removed = await connect(gone);
  await until(() => removed.notices.includes('error'));
  setOffline(true);
  const count = current.frames();
  await until(() => current.frames() > count + 1);
  current.ws.send('{"type":"leave"}');
  await once(current.ws, 'close');
  const stored = new DatabaseSync(outbox);
  await until(() => stored.prepare('SELECT uuid FROM outbox').get()?.uuid === plan.matchId);
  await new Promise((resolve) => server.close(resolve));
  stored.exec('UPDATE outbox SET retry=0');
  setOffline(false);
  server = createGameServer({ url, secret, outbox });
  await listen(server);
  await until(() => deliveries.length && !stored.prepare('SELECT uuid FROM outbox').get());
  stored.close();
  assert.equal(deliveries[0].roster.source, 'aborted');
  assert.equal(deliveries[0].uuid, plan.matchId);
  assert.deepEqual(
    deliveries[0].roster.members.map((m) => [m.player, m.takeover]),
    [
      [1, 0],
      [3, 1],
    ],
  );
});

test('集合阶段轮换席位票，永久退出只释放本人，其余玩家继续开局', () => {
  const plan = launch(2);
  const room = new Instance(code, plan);
  const { player, ticket } = plan.members[0];
  const link = { readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} };
  const start = { type: 'start', code, player, launch: plan } as const;
  const recover = { type: 'recover', code, player, leave: false, launch: plan } as const;
  assert(validatePass(recover));
  assert(!validatePass({ ...recover, player: profile(9) }));
  room.enter(link, start);
  const seat = room.enter({ ...link }, recover);
  assert.notEqual(seat.ticket, ticket);
  assert.throws(() => room.enter(link, start));
  assert.throws(() => room.enter(link, { type: 'resume', code, player, ticket }));
  room.release(player.id);
  assert.equal(room.members.size, 0);
  assert.throws(() => room.enter(link, recover));
  room.enter(link, { ...start, player: plan.members[1].player });
  assert(room.started);
  assert(!room.game?.fighters[0].human);
  assert.equal(room.member(player.id), undefined);
  assert.throws(() => room.enter(link, start));
});

test('等待其他玩家时回送探测，开战后才尝试游戏服 RTC', async () => {
  const plan = launch(2);
  const room = new Instance(code, plan);
  const events: (string | number)[] = [];
  const link = {
    readyState: 1, bufferedAmount: 0, close() {}, terminate() {},
    send(data: string | Uint8Array) {
      events.push(typeof data === 'string' ? JSON.parse(data).type : data[0]);
    },
  };
  const start = { type: 'start', code, player: plan.members[0].player, launch: plan } as const;
  const client = session(link, {
    admit: async () => ({ room, pass: start }),
    changed() {}, admitted() {}, report() {}, async released() {},
    startRTC() { events.push('rtc'); },
  });
  client.message(JSON.stringify({ type: 'enter', ticket: crypto.randomUUID(), serverRTC: true }));
  await until(() => events.length);
  const now = performance.now();
  for (let i = 1; i <= 4; i++) {
    client.refresh(now + i * 5000);
    client.message(Buffer.from([probeByte(i)]));
  }
  assert.deepEqual(events, ['assembly', ...[1, 2, 3, 4].map(probeByte)]);
  room.enter({ ...link, send() {} }, { ...start, player: plan.members[1].player });
  assert.equal(events[5], 'begin');
  assert(!events.includes('rtc'));
  client.refresh(now + 21000);
  client.refresh(now + 22000);
  assert.equal(events.filter(event => event === 'rtc').length, 1);
});

test('自建房集合超时保留原角色及返房票，先到者继续开战，迟到者不计战绩', () => {
  const plan = launch(8);
  plan.quick = false;
  const room = new Instance(code, plan);
  const messages: Notice[] = [];
  const link = { readyState: 1, bufferedAmount: 0, close() {}, terminate() {},
    send(data: string | Uint8Array) {
      if (typeof data === 'string') messages.push(JSON.parse(data));
    },
  };
  const [{ player, ticket }, ...others] = plan.members;
  for (const m of others) {
    room.enter({ ...link }, { type: 'start', code, player: m.player, launch: plan });
  }
  const last = messages.at(-1);
  assert(last?.type === 'assembly');
  assert.equal(last.players.filter(p => p.online).length, 7);
  assert.equal(last.ticket, others.at(-1)?.ticket);
  assert(!JSON.stringify(messages).includes(ticket));
  const now = performance.now();
  assert(room.advance(now + 18_500));
  assert(!room.started);
  assert(room.advance(now + assemblyMs));
  assert(room.started && room.game);
  assert(!room.rated);
  assert(!room.game.fighters[0].human);
  assert.equal(room.game.fighters[0].p, plan.config.seats[0]?.p);
  assert.equal(room.choices()[0], null);
  assert.equal(room.result()?.roster.members.length, 7);
  const resume = { type: 'resume', code, player, ticket } as const;
  assert.throws(() => room.enter(link, { ...resume, ticket: 'invalid' }));
  const late = room.enter(link, resume);
  assert.equal(late.slot, 0);
  assert(room.game.fighters[0].human);
  assert(room.config.seats[0]?.takeover);
  assert.equal(messages.at(-1)?.type, 'substitute');
  room.game.rank = 1;
  room.finished = performance.now();
  const result = room.result()!;
  assert.equal(result.rows.length, 7);
  assert(result.rows.every(([id]) => id !== player.id));
  assert(result.details.every(([, d]) => !d.rated));
});

test('临时掉线更新集合人数，不重置到齐期限，过期或全员离线时不再保留', () => {
  for (const empty of [true, false]) {
    const plan = launch(3);
    const room = new Instance(code, plan);
    const { player, ticket } = plan.members[0];
    const link = { readyState: 1, bufferedAmount: 0, close() {}, terminate() {}, send() {} };
    const start = { type: 'start', code, player, launch: plan } as const;
    const seat = room.enter(link, start);
    if (!empty) room.enter({ ...link }, { ...start, player: plan.members[1].player });
    room.drop(seat, false);
    const now = performance.now() + assemblyMs;
    assert.equal(room.advance(now), !empty);
    assert.equal(room.started, !empty);
    if (!empty) {
      room.advance(now + holdMs + 1);
      assert.throws(() => room.enter(link, { type: 'resume', code, player, ticket }));
    }
  }
});

test('推塔、迁城与退件按实际到场段位启用极限补位，其他竞技仍用原梯度', () => {
  for (const [mode, map, expected] of [['city', 10, 3], ['dispatch', 11, 3], ['tower', 0, 3], ['bomb', 0, 2]] as const) {
    const plan = launch(1, { ...rankedOptions, mode, map });
    plan.quick = true;
    const player = plan.members[0].player;
    player.points = 600;
    const room = new Instance(code, plan);
    const pass = { type: 'start', code, player, launch: plan } as const;
    assert(validatePass(pass));
    room.enter({ readyState: 1, bufferedAmount: 0, close() {}, terminate() {}, send() {} }, pass);
    assert.equal(room.game?.level, expected);
    assert(room.rated);
  }
});

test('竞技以集合到场者的段位中位数开局，超时玩家退场后难度固定', () => {
  const plan = launch(3, rankedOptions);
  plan.quick = true;
  plan.members[1].player.points = 610;
  plan.members[2].player.points = 810;
  const r = new Instance(code,plan);
  const link = { readyState: 1, bufferedAmount: 0, close() {}, terminate() {}, send() {} };
  for (const { player } of plan.members.slice(1)) r.enter({...link},{ type:'start', code, player, launch:plan });
  assert(r.advance(performance.now()+assemblyMs));
  assert.equal(r.game?.level,3);
  assert(r.rated);
  assert(!r.game!.fighters[0].human);
  const {player,ticket} = plan.members[0];
  r.enter(link,{ type:'resume', code, player, ticket });
  assert.equal(r.game?.level,3);
});

test('休闲转发房按到场真人重算补位难度，开战重连不再调整，自建房保留房主选择', () => {
  for (const quick of [true, false]) {
    const plan = launch(2, { ...rankedOptions, casual: quick });
    plan.quick = quick;
    const [low, high] = plan.members;
    high.player.points = 650;
    const r = new Instance(code, plan);
    const messages: Notice[] = [];
    const link = { readyState: 1, bufferedAmount: 0, close() {}, terminate() {},
      send(data: string | Uint8Array) { if (typeof data === 'string') messages.push(JSON.parse(data)); } };
    r.enter(link, { type: 'start', code, player: high.player, launch: plan });
    assert(r.advance(performance.now() + assemblyMs));
    assert(r.started && !r.rated);
    const expected = quick ? 3 : rankedOptions.level;
    assert.equal(messages.find(m => m.type === 'begin')?.config.level, expected);
    assert.equal(r.config.level, expected);
    r.enter({ ...link }, { type: 'resume', code, player: low.player, ticket: low.ticket });
    assert.equal(r.config.level, expected);
  }
});

test('同局有人掉线后重连、有人接管 AI，只有全程自己打的开局真人计分', () => {
  const plan = launch(2, rankedOptions);
  plan.quick = true;
  const room = new Instance(code, plan);
  const link = { readyState: 1, bufferedAmount: 0, close() {}, terminate() {}, send() {} };
  const seats = plan.members.map(({ player }) =>
    room.enter({ ...link }, { type: 'start', code, player, launch: plan }));
  const [first, second] = plan.members;
  room.drop(seats[0], false);
  assert(!room.game!.fighters[0].human);
  room.enter({ ...link }, { type: 'resume', code, player: first.player, ticket: first.ticket });
  assert(room.game!.fighters[0].human);
  room.takeover({ ...link }, profile(10), 2);
  room.finished = performance.now();
  room.game!.rank = 1;
  const result = room.result()!;
  assert.deepEqual(result.details.map(([id, d]) => [id, d.rated]),
    [[first.player.id, false], [second.player.id, true]]);
  assert.equal(result.roster.members.length, 3);
});

test('竞技只限单挑必须双方到齐，AI 补位局仍需锁定，开局真人独立计分', () => {
  const partial = launch(1, rankedOptions);
  const pass = { type: 'start', code, player: partial.members[0].player, launch: partial } as const;
  partial.quick = true;
  assert(validatePass(pass));
  const solo = new Instance(code, partial);
  solo.enter({ readyState: 1, bufferedAmount: 0, close() {}, terminate() {}, send() {} }, pass);
  assert.equal(solo.game?.level, 4);
  assert(solo.rated);
  const ai = solo.game!.ai;
  const late = solo.takeover({ readyState: 1, bufferedAmount: 0, close() {}, terminate() {}, send() {} },
    { ...profile(10), points: 900 }, 1);
  assert.equal(solo.game!.ai, ai);
  solo.drop(late, true);
  assert.equal(solo.game!.ai, ai);
  solo.game!.rank = 1;
  solo.finished = performance.now();
  assert.deepEqual(solo.result()?.details.map(([id, d]) => [id, d.rated]), [[pass.player.id, true]]);
  delete partial.config.seats[0]!.locked;
  assert(!validatePass(pass));
  const half = launch(1, {mode:'duel', size:2, map:0, level:1});
  half.quick = true;
  assert(!validatePass({...pass, launch:half}));
  for (const leave of [true, false]) {
    const plan = launch(2, {mode:'duel', size:2, map:0, level:1});
    const [a,b] = plan.members;
    const start = { type: 'start', code, player: a.player, launch: plan } as const;
    delete plan.config.seats[1]!.locked;
    assert(!validatePass(start));
    plan.config.seats[1]!.locked = true;
    assert(validatePass(start));
    const room = new Instance(code, plan);
    const messages: Notice[] = [];
    const link = { readyState: 1, bufferedAmount: 0, close() {}, terminate() {},
      send(data: string | Uint8Array) { if (typeof data === 'string') messages.push(JSON.parse(data)); } };
    room.enter(link, start);
    if (leave) room.release(b.player.id);
    else assert(room.advance(performance.now() + assemblyMs - 1000));
    assert.equal(room.advance(performance.now() + (leave ? 0 : assemblyMs)), false);
    assert.equal(room.started, false);
    assert.equal(room.result(), undefined);
    assert(!messages.some(m => m.type === 'begin'));
    assert.equal(messages.at(-1)?.type, 'error');
    assert.throws(() => room.enter({ ...link }, { ...start, player: b.player }));
  }
});
