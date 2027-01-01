import { testMatching } from './matching';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import WebSocket from 'ws';
import { plain } from '../../shared/festival';
import { fillAfterMs } from '../../shared/matchmaking';
import { competitiveModes } from '../../shared/modes';
import { addMember, countdown, draft, removeMember } from '../src/lobby/draft';
import { clientRules as rules } from '../../shared/simulation/version';
import { routes } from '../../shared/routes';
import type { Command, Hello, Notice } from '../../shared/protocol';

function testCountdown() {
  const player = (id: number) => ({ id, name: '玩家' + id, mastery: [], points: 0, crystals: 0, look: plain() });
  const options = { mode: 'tower', size: 3, map: 0, level: 1 } as const;
  for (const mode of competitiveModes) {
    const r = draft('ABCDEFGH', { ...options, mode, size: mode === 'duel' ? 2 : 3 }, true, false);
    for (let i=0; i<r.config.seats.length; i++) {
      const m = addMember(r, player(i+1), false, i);
      countdown(r, 1000);
      assert.equal(r.deadline, 0);
      r.config.seats[m.slot]!.locked = true;
      countdown(r, 1000);
      assert.equal(r.deadline, i+1 === r.config.seats.length ? 6000 : 0);
    }
    const single = draft('ABCDEFGK', { ...r.config }, true, false);
    addMember(single, player(42), false, 0, 100);
    single.config.seats[0]!.locked = true;
    const eligible = 100 + fillAfterMs;
    countdown(single, eligible - 1);
    assert.equal(single.deadline, 0);
    countdown(single, eligible);
    assert.equal(single.deadline, mode === 'duel' ? 0 : eligible + 5000);
    const first = r.members[0];
    first.awayUntil = 8000;
    countdown(r, 2000);
    assert.equal(r.deadline, 0);
    delete first.awayUntil;
    countdown(r, 3000);
    assert.equal(r.deadline, 8000);
    removeMember(r, first);
    r.deadline = 8000; // A stored countdown from before the full-roster rule.
    countdown(r, 8000);
    assert.equal(r.deadline, 0);
  }
  for (const r of [draft('ABCDEFGH', options, false, false), draft('ABCDEFGH', {...options, casual:true}, true, true)]) {
    addMember(r, player(1), true, 0);
    r.config.seats[0]!.locked = true;
    countdown(r, 1000);
    assert.equal(r.deadline, 6000);
  }
}

// Exercise the deployed protocol on local Wrangler. No simulation or home
// server is involved. Synthetic SDP checks routing, consent and both commits.
export async function testLobby(endpoint: string, origin: string) {
  testMatching();
  testCountdown();
  const run = crypto.randomUUID().slice(0, 8);
  const players = ['甲', '乙'].map((suffix, i) => ({
    name: '大厅' + suffix + run,
    key: (i ? 'd' : 'c').repeat(64),
  }));
  const call = async (who: number, action: string, fields = {}, expected = 200) => {
    const response = await fetch(new URL(routes.profile, endpoint), {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify({ ...players[who], action, ...fields }),
    });
    assert.equal(response.status, expected, action);
    return response.json() as Promise<{ admission: string; roomCode?: string }>;
  };
  const sockets: WebSocket[] = [];
  async function open() {
    const url = new URL(routes.rooms, endpoint);
    url.protocol = 'ws:';
    const ws = new WebSocket(url, { origin });
    sockets.push(ws);
    const events: Notice[] = [];
    ws.on('message', (raw) => events.push(JSON.parse(raw.toString())));
    await once(ws, 'open');
    return {
      close: () => ws.close(),
      closed: () => once(ws, 'close').then(([code]) => code),
      send: (message: Command) => ws.send(JSON.stringify(message)),
      async next<T extends Notice['type']>(type: T) {
        const end = Date.now() + 10000;
        while (Date.now() < end) {
          const e = events.shift();
          if (e?.type === type) return e as Extract<Notice, { type: T }>;
          if (e?.type === 'error') assert.fail(e.message);
          if (e) assert.fail('Expected ' + type + ', received ' + e.type);
          await sleep(10);
        }
        throw Error('timeout waiting for ' + type);
      },
    };
  }
  try {
    await call(0, 'register');
    await call(1, 'register');
    const options = { mode: 'solo', map: 0, level: 1, size: 3, casual: true } as const;
    async function enter(who: number, command: Hello) {
      const ws = await open();
      ws.send({ ...command, admission: (await call(who, 'admit')).admission, rules, rtcOptIn: true });
      return ws;
    }
    const old = await enter(0, { type: 'create', options });
    const { code, ticket } = await old.next('roster');
    assert.equal((await call(0, 'history', { login: true })).roomCode, code);
    assert.equal((await call(1, 'history', { login: true })).roomCode, undefined);
    const busy = await enter(0, { type: 'queue', options, p: 1 });
    assert.deepEqual(await busy.next('occupied'), { type: 'occupied', code });
    const other = await enter(1, { type: 'recover', code, leave: true });
    await other.next('error');
    const displaced = old.closed();
    const current = await enter(0, { type: 'recover', code });
    const recovered = await current.next('roster');
    assert.equal(await displaced, 4001);
    assert.notEqual(recovered.ticket, ticket);
    const stale = await enter(0, { type: 'resume', code, ticket });
    await stale.next('error');
    current.send({ type: 'pick', p: 1 });
    assert.equal((await current.next('roster')).config.seats[0]?.p, 1);
    const released = current.closed();
    const leave = await enter(0, { type: 'recover', code, leave: true });
    assert.deepEqual(await leave.next('released'), { type: 'released', code });
    assert.equal(await released, 4001);
    assert.equal((await call(0, 'history', { login: true })).roomCode, undefined);
    const expired = await enter(0, { type: 'resume', code, ticket: recovered.ticket });
    await expired.next('error');
    const directory = await open();
    directory.send({ type: 'directory' });
    const initial = await directory.next('directory');
    let host = await open();
    const guest = await open();
    const admission = (await call(0, 'admit')).admission;
    host.send({ type: 'queue', options, admission, rules, rtcOptIn: true, p: 0 });
    const first = await host.next('roster');
    assert.equal(first.config.level, 0);
    const delta = await directory.next('directoryDelta');
    assert.equal(delta.version, initial.version + 1);
    assert.equal(delta.rooms[0].code, first.code);
    assert.equal(delta.rooms[0].level, 0);
    assert.equal(delta.rooms[0].rtc, true);
    assert.ok(!('ticket' in delta.rooms[0]));
    const replay = await open();
    replay.send({ type: 'join', code: first.code, admission, rules, rtcOptIn: true });
    await replay.next('error');
    const denied = await open();
    denied.send({ type: 'join', code: first.code, admission: (await call(1, 'admit')).admission, rules });
    await denied.next('error');
    guest.send({
      type: 'queue',
      options,
      rules,
      admission: (await call(1, 'admit')).admission,
      rtcOptIn: true,
      p: 0,
    });
    const second = await guest.next('roster');
    assert.equal(second.code, first.code);
    assert.notEqual(second.ticket, first.ticket);
    assert.equal(second.config.seats[1]?.p, null);
    await host.next('roster');
    guest.send({ type: 'pick', p: 1 });
    assert.equal((await host.next('roster')).config.seats[1]?.p, 1);
    await guest.next('roster');
    host.close();
    assert.equal((await guest.next('roster')).config.seats[0]?.away, true);
    host = await open();
    host.send({
      type: 'resume',
      rules,
      code: first.code,
      ticket: first.ticket,
      rtcOptIn: true,
      admission: (await call(0, 'admit')).admission,
    });
    assert.equal((await host.next('roster')).ticket, first.ticket);
    assert.equal((await guest.next('roster')).config.seats[0]?.away, undefined);
    host.send({ type: 'lock' });
    assert.equal((await host.next('roster')).remaining, -1);
    await guest.next('roster');
    guest.send({ type: 'lock' });
    assert.ok((await guest.next('roster')).remaining > 0);
    await host.next('roster');
    const { id, config } = await host.next('prepare');
    const guestPlan = await guest.next('prepare');
    assert.equal(guestPlan.id, id);
    assert.equal(config.level, 0);
    assert.equal(guestPlan.config.level, config.level);
    host.send({ type: 'rtc', id, step: 'signal', to: 1, data: 'offer' });
    assert.deepEqual(await guest.next('signal'), { type: 'signal', id, from: 0, data: 'offer' });
    guest.send({ type: 'rtc', id, step: 'signal', to: 0, data: 'answer' });
    assert.deepEqual(await host.next('signal'), { type: 'signal', id, from: 1, data: 'answer' });
    host.send({ type: 'rtc', id, step: 'ready' });
    guest.send({ type: 'rtc', id, step: 'ready' });
    await host.next('commitRTC');
    await guest.next('commitRTC');
    const direct = {
      uuid: id,
      auto: true,
      slot: 0,
      ranks: [1, 2],
      rank: 1,
      played: Date.now(),
      power: 0,
      arena: 0,
      mode: 'solo',
      kills: 1,
      deaths: 0,
      assists: 0,
      damage: 120,
      mvp: 1,
    };
    await call(0, 'direct', { direct: { ...direct, slot: 1, rank: 2 } }, 400);
    await call(0, 'direct', { direct });
  } finally {
    for (const ws of sockets) ws.close();
  }
}
