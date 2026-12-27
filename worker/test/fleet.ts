import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';
import { createGameServer } from '../../backend/src/game/server';
import { clientRules, rules } from '../../shared/simulation/version';
import type { Command, Notice } from '../../shared/protocol';
import { freePort, listen, startLocal } from './local';

// Real sockets, two independent game server instances and one local Durable Object.
export async function testFleet() {
  const origin = 'http://127.0.0.1:5111',
    admin = crypto.randomUUID();
  const site = await startLocal({ origin, admin });
  const sockets: WebSocket[] = [];
  let second: ReturnType<typeof createGameServer> | undefined;
  const registry = '/admin/api/servers';
  async function call(path: string, body?: object, key = admin, status = 200) {
    const r = await fetch(site.endpoint + path, {
      method: body ? 'POST' : 'GET',
      headers: { origin, authorization: 'Bearer ' + key },
      body: JSON.stringify(body),
    });
    assert.equal(r.status, status, path);
    return r.ok ? r.json() : undefined;
  }
  async function connect(url: string) {
    const socket = new WebSocket(url, { origin });
    sockets.push(socket);
    const inbox: Notice[] = [];
    socket.on('message', (raw, binary) => {
      if (!binary) inbox.push(JSON.parse(raw.toString()));
    });
    await once(socket, 'open');
    return {
      send: (cmd: Command | { type: 'enter'; ticket: string }) => socket.send(JSON.stringify(cmd)),
      async next<T extends Notice['type']>(type: T) {
        const until = Date.now() + 12000;
        while (Date.now() < until) {
          const m = inbox.shift();
          if (m?.type === 'error' && type !== 'error') assert.fail(m.message);
          if (m?.type === type) return m as Extract<Notice, { type: T }>;
          if (!m) await wait(10);
        }
        assert.fail('Missing ' + type);
      },
    };
  }
  async function lobby(player: number, cmd: Command, register = true) {
    const credentials = { name: '多服测试' + player, key: 'c'.repeat(64) };
    if (register) await call('/profile', { action: 'register', ...credentials });
    const { admission } = await call('/profile', { action: 'admit', ...credentials });
    const link = await connect(site.endpoint.replace('http:', 'ws:') + '/rooms');
    link.send({ ...cmd, admission, rules: clientRules } as Command);
    return link;
  }
  async function match(first: number) {
    const a = await lobby(first, { type: 'create', options: { mode: 'duel', level: 1, size: 2, map: 0 } });
    const { code } = await a.next('roster');
    const b = await lobby(first + 1, { type: 'join', code });
    await b.next('roster');
    for (const [i, p] of [a, b].entries()) {
      p.send({ type: 'pick', p: i });
      p.send({ type: 'lock' });
    }
    const passes = await Promise.all([a.next('transfer'), b.next('transfer')]);
    assert.equal(passes[0].url, passes[1].url);
    return { code, first, url: passes[0].url, passes };
  }
  try {
    const port = await freePort();
    const extra = { name: '另一台', url: 'ws://127.0.0.1:' + port + '/rooms', enabled: true, limit: 2 };
    await call(registry, undefined, site.secret, 401);
    await call(registry, { ...extra, action: 'add', url: 'wss://invalid.example/?key=bad' }, admin, 400);
    const { id, secret } = await call(registry, { ...extra, action: 'add' });
    await call(registry, { ...extra, action: 'add' }, admin, 409);
    await call(registry, undefined, secret, 401);
    assert(!JSON.stringify(await call(registry)).includes(secret));
    assert.equal((await call('/admin/api/monitor?server=' + id)).current, null);
    second = createGameServer({ url: site.endpoint, secret, outbox: ':memory:', serverRTC: false });
    await listen(second, port);
    const monitor = '/admin/api/monitor?server=' + id;
    for (let i = 0; i < 60 && !(await call(monitor)).current; i++) await wait(100);
    assert((await call(monitor)).current.resources);
    const games = await Promise.all([match(1), match(3)]);
    assert.deepEqual(new Set(games.map((g) => g.url)), new Set([site.game, extra.url]));
    const away = games.find((g) => g.url === extra.url)!;
    await call(registry, { ...extra, id, action: 'update', enabled: false });
    await call(registry, { id, action: 'remove' }, admin, 409);
    const conflict = games.find((g) => g.url === site.game)!;
    await call(
      '/internal/heartbeat',
      {
        rules,
        uptime: 100,
        directory: [],
        incidents: [],
        rooms: [{ code: conflict.code, online: 0, players: [] }],
      },
      secret,
      409,
    );
    for (const { passes, url } of games) {
      const wrong = url === site.game ? secret : site.secret;
      await call('/internal/redeem', { ticket: passes[0].ticket }, wrong, 403);
      const links = await Promise.all(
        passes.map(async ({ ticket }) => {
          const p = await connect(url);
          p.send({ type: 'enter', ticket });
          return p.next('begin');
        }),
      );
      assert(links.every((b) => b.config.seats.every((s) => s?.locked)));
    }
    const resume = await lobby(away.first, { type: 'recover', code: away.code }, false);
    const transfer = await resume.next('transfer');
    assert.equal(transfer.url, extra.url);
    const rejoined = await connect(transfer.url);
    rejoined.send({ type: 'enter', ticket: transfer.ticket });
    await rejoined.next('begin');
    // The game batches roster updates on its one-second control timer.
    for (let i = 0; i < 50 && (await call('/admin/api/live')).rooms.length !== 2; i++) await wait(100);
    assert.equal((await call(monitor)).current.rooms, 1);
    assert.equal((await call('/admin/api/monitor')).current.rooms, 1);
    assert.equal((await call('/admin/api/overview')).rooms.length, 2);
    const n = '/admin/api/network';
    assert.equal((await call(n + '?server=' + id, { mb: 42 })).budget, 42);
    assert.equal((await call(n)).budget, 1000);
    const next = await match(5);
    assert.equal(next.url, site.game);
    const home = (await call(registry)).servers.find((s: { id: number }) => s.id === 1);
    await call(registry, { ...home, action: 'update', limit: 1 });
    const full = await lobby(7, { type: 'create', options: { mode: 'duel', level: 1, size: 2, map: 0 } });
    assert.match((await full.next('error')).message, /暂无可接收/);
    await call(registry, { id, action: 'rotate' }, admin, 409);
    const third = await call(registry, {
      action: 'add',
      ...extra,
      name: '备用',
      enabled: false,
      url: 'wss://example.org',
    });
    const rotated = await call(registry, { action: 'rotate', id: third.id });
    await call('/internal/heartbeat', {}, third.secret, 403);
    const bucket = {
      hour: Math.floor(Date.now() / 3600000),
      kind: 'WS 输入',
      mode: 'solo',
      room: 'test',
      up: 333,
      down: 44,
      rx: 2,
      tx: 1,
    };
    await call(
      '/internal/heartbeat',
      { rules, rooms: [], incidents: [], directory: [], uptime: 10, traffic: { buckets: [bucket] } },
      rotated.secret,
    );
    assert.equal((await call(n + '?server=' + third.id)).total.up, 333);
    assert(!(await call(n)).rooms.some((r: { room: string }) => r.room === 'test'));
    await call(registry, { action: 'remove', id: third.id });
    await call('/internal/heartbeat', {}, rotated.secret, 403);
    await call(n + '?server=' + third.id, undefined, admin, 404);
    console.log(
      'Two game servers, capacity reservations, drain, bound tickets, recovery, traffic and rotation OK',
    );
  } finally {
    for (const ws of sockets) ws.terminate();
    second?.close();
    await site.stop();
  }
}
