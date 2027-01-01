import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import WebSocket from 'ws';
import { createGameServer } from '../../backend/src/game/server';
import { seasonAt } from '../src/profile/attendance';
import { clientRules as rules } from '../../shared/simulation/version';
import type { Notice } from '../../shared/protocol';
import { listen, startLocal } from './local';

// Dedicated wall-clock test. One isolated Wrangler lobby, a real home server
// and a full search cycle. Keep this out of the short edit/test loop.
export async function testRanked(factory = createGameServer) {
  const origin = 'http://127.0.0.1:5101';
  const admin = crypto.randomUUID();
  const site = await startLocal({ origin, admin, deferGame: true });
  const game = factory({ url: site.endpoint, secret: site.secret, serverRTC: false, outbox: ':memory:' });
  const sockets: WebSocket[] = [];
  async function open(url: string) {
    const ws = new WebSocket(url, { origin });
    sockets.push(ws);
    const events: Notice[] = [];
    ws.on('message', (data, binary) => {
      if (!binary) events.push(JSON.parse(data.toString()));
    });
    await once(ws, 'open');
    return {
      send(data: object) {
        ws.send(JSON.stringify(data));
      },
      async next<T extends Notice['type']>(kind: T, timeout = 12000) {
        const end = Date.now() + timeout;
        while (Date.now() < end) {
          const m = events.shift();
          if (m?.type === kind) return m as Extract<Notice, { type: T }>;
          if (m?.type === 'error') assert.fail(m.message);
          if (!m) {
            assert.equal(ws.readyState, WebSocket.OPEN, 'Disconnected while waiting for ' + kind);
            await wait(15);
          }
        }
        assert.fail('Timeout waiting for ' + kind);
      },
    };
  }
  async function profile(id: number, action: string) {
    const r = await fetch(site.endpoint + '/profile', {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify({ name: '段位测试' + id, key: 'e'.repeat(64), action }),
    });
    assert.equal(r.status, 200);
    return r.json();
  }
  async function queue(id: number, duel: boolean) {
    const link = await open(site.endpoint.replace('http:', 'ws:') + '/rooms');
    link.send({
      type: 'queue',
      options: { mode: duel ? 'duel' : 'tower', map: 0, size: duel ? 2 : 3, level: 3 },
      admission: (await profile(id, 'admit')).admission,
      p: id,
      rules,
    });
    const first = await link.next('roster');
    link.send({ type: 'lock' });
    const locked = await link.next('roster');
    assert.equal(locked.remaining, -1);
    assert.equal(first.search?.tier, id === 1 ? 0 : id === 2 ? 1 : 5);
    assert.equal(first.config.level, id === 1 ? 4 : id === 2 ? 0 : 2);
    return { link, first };
  }
  try {
    await listen(game, Number(new URL(site.game).port));
    for (const id of [1, 2, 3, 4, 5]) await profile(id, 'register');
    site.seed(
      "INSERT OR REPLACE INTO mode_seasons SELECT id, '" +
        seasonAt(Date.now()) +
        "', (CASE id WHEN 2 THEN 'duel' ELSE 'tower' END), (CASE id WHEN 2 THEN 100 ELSE 500 END),500,1 FROM players WHERE id IN (2,3,4)",
    );
    // Casual rooms admit both ranks immediately and ignore the client's difficulty.
    const host = await open(site.endpoint.replace('http:', 'ws:') + '/rooms');
    const guest = await open(site.endpoint.replace('http:', 'ws:') + '/rooms');
    host.send({ type: 'queue', admission: (await profile(4, 'admit')).admission, rules, p: 4,
      options: { mode: 'tower', size: 3, map: 0, level: 4, casual: true } });
    const room = await host.next('roster');
    assert.equal(room.config.level, 2);
    assert.equal(room.search, undefined);
    guest.send({ type: 'join', admission: (await profile(5, 'admit')).admission, rules, code: room.code });
    const joined = await guest.next('roster');
    assert.equal(joined.config.level, 1);
    assert.equal((await host.next('roster')).config.level, 1);
    guest.send({ type: 'leave' });
    assert.equal((await host.next('roster')).config.level, 2);
    host.send({ type: 'leave' });
    console.log('Casual level follows current tower ranks on queue, join and leave');
    const start = Date.now();
    const solo = await queue(3, false);
    const a = await queue(1, true);
    const paired = Date.now();
    const b = await queue(2, true);
    assert.notEqual(a.first.code, b.first.code);
    const merged = await b.link.next('roster', 4500);
    assert(Date.now() - paired >= 2000);
    assert.equal(merged.code, a.first.code);
    assert.equal(merged.ticket, b.first.ticket);
    assert.equal(merged.slot, 1);
    assert(merged.remaining > 0 && merged.config.seats.every((s) => s?.locked));
    console.log('Matched silver and bronze after', Date.now() - paired, 'ms');
    const transfers = await Promise.all([a.link.next('transfer'), b.link.next('transfer')]);
    const begins = await Promise.all(
      transfers.map(async (t) => {
        const client = await open(t.url);
        client.send({ type: 'enter', ticket: t.ticket });
        return client.next('begin');
      }),
    );
    assert(begins.every((n) => n.config.mode === 'duel' && n.quick));
    const last = await solo.link.next('roster', 13000);
    assert(Date.now() - start >= 12000);
    assert(last.remaining > 0 && last.search?.fillIn === 0);
    const transfer = await solo.link.next('transfer');
    const client = await open(transfer.url);
    client.send({ type: 'enter', ticket: transfer.ticket });
    const begin = await client.next('begin');
    assert.equal(begin.config.seats.filter(Boolean).length, 1);
    assert.equal(begin.config.level, 2);
    if (factory === createGameServer) assert(begin.quick);
    else assert.equal(begin.config.queuedMatch, begin.config.resultId);
    for (let i = 0; i < 50; i++) {
      const res = await fetch(site.endpoint + '/admin/api/live', {
        headers: { authorization: 'Bearer ' + admin },
      });
      const { rooms } = await res.json();
      const room = rooms.find((r: { code: string }) => r.code === begin.code);
      if (room?.status === '对战中') {
        assert(room.quick && !room.casual);
        console.log(
          'Single-human 3v3, five AI, normal, public competitive label OK after',
          Date.now() - start,
          'ms',
        );
        return;
      }
      await wait(100);
    }
    assert.fail('Missing live competitive room');
  } finally {
    for (const ws of sockets) ws.terminate();
    game.close();
    await site.stop();
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await testRanked();
