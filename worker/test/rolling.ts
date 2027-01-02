import { once } from 'node:events';
import assert from 'node:assert/strict';
import WebSocket from 'ws';
import { rules, clientRules } from '../../shared/simulation/version';
import type { GameHeartbeat, GamePass } from '../../shared/cloud';
import type { Hello, Notice } from '../../shared/protocol';
import { startLocal } from './local';

// Exercise the real Durable Object with simultaneous generation reports, including
// a rule transition. Child processes and their byte streams are tested separately.
export async function testRolling() {
  const origin = 'http://127.0.0.1:5111';
  const admin = crypto.randomUUID();
  const site = await startLocal({ origin, admin, deferGame: true });
  const sockets: WebSocket[] = [];
  const { secret } = site;
  const a = 'a'.repeat(64), b = 'b'.repeat(64);
  const beat: GameHeartbeat = {
    rules, uptime: 20, directory: [], incidents: [], rooms: [], individualRating: true, competitiveFill: true,
    managed: { active: a, accepting: true, state: 'ready', draining: 0, history: [], pending: 0 },
  };
  async function post(path: string, data: object, auth: string = secret, status = 200) {
    const result = await fetch(site.endpoint + path, {
      method: 'POST', headers: { origin, authorization: 'Bearer ' + auth }, body: JSON.stringify(data),
    });
    assert.equal(result.status, status, path);
    return result.ok ? result.json() : undefined;
  }
  const account = { name: '滚动更新测试', key: 'c'.repeat(64) };
  async function enter(cmd: Hello, version: number = clientRules) {
    const { admission } = await post('/profile', { ...account, action: 'admit' }, '');
    const socket = new WebSocket(site.endpoint.replace('http:', 'ws:') + '/rooms', { origin });
    sockets.push(socket);
    await once(socket, 'open');
    return new Promise<Notice>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('missing transfer')), 15000);
      let locked = false;
      socket.on('message', data => {
        const msg: Notice = JSON.parse(data.toString());
        if (msg.type === 'roster' && !locked) {
          locked = true;
          socket.send(JSON.stringify({ type: 'pick', p: 0 }));
          socket.send(JSON.stringify({ type: 'lock' }));
        }
        if (msg.type === 'transfer' || msg.type === 'error') {
          clearTimeout(timer);
          resolve(msg);
        }
      });
      socket.send(JSON.stringify({ ...cmd, admission, rules: version }));
    });
  }
  try {
    await post('/internal/heartbeat', beat, admin, 403);
    await post('/internal/heartbeat', { ...beat, managed: { ...beat.managed, active: '../x' } }, secret, 400);
    await post('/internal/heartbeat', { ...beat, managed: { ...beat.managed,
      history: [{ id: b, state: 'ready', from: 'invalid', at: 1 }] } }, secret, 400);
    await post('/internal/heartbeat', { ...beat, manualBuild: b }, secret, 400);
    for (const manualBuild of [a, a, b])
      await post('/internal/heartbeat', { ...beat, managed: undefined, manualBuild });
    const report = await fetch(site.endpoint + '/admin/api/servers', { headers: { authorization: 'Bearer ' + admin } });
    const manual = (await report.json()).servers[0];
    assert.equal(manual.managed, undefined);
    assert.equal(manual.manualHistory.length, 2);
    assert.equal(manual.manualHistory[0].from, a);
    assert.equal(manual.manualHistory[0].id, b);
    const events = Array.from({ length: 201 }, (_, i) =>
      ({ id: b, from: a, state: 'ready', at: 201 - i }));
    const snapshot = (history: typeof events, status = 200) =>
      post('/internal/heartbeat', { ...beat, managed: { ...beat.managed, history } }, secret, status);
    await snapshot(events, 400);
    await snapshot(events.slice(1));
    await snapshot(events.slice(0, 8));
    await snapshot(events.slice(0, 8));
    await snapshot(events.slice(0, 1));
    const updated = await fetch(site.endpoint + '/admin/api/servers', { headers: { authorization: 'Bearer ' + admin } });
    assert.deepEqual((await updated.json()).servers[0].managed.history, events.slice(0, 200));
    await post('/internal/heartbeat', beat);
    await post('/profile', { action: 'register', ...account }, '');
    const first = await enter({ type:'create', options: { mode:'solo', map: 0, size: 3, level: 1 } });
    assert(first.type === 'transfer' && first.generation === a);
    beat.managed!.active = b;
    await post('/internal/heartbeat', beat);
    await post('/internal/redeem', { ticket: first.ticket, generation: b }, secret, 403);
    const pass: GamePass = await post('/internal/redeem', { ticket: first.ticket, generation: a });
    assert.equal(pass.type, 'start');
    await post('/internal/redeem', { ticket: first.ticket, generation: a }, secret, 403);
    beat.rooms.push({
      code: pass.code, generation: a, rules: rules - 1, quick: false, listed: false, casual: false,
      mode: 'solo', map: '测试', seconds: 1, status: '对战中', capacity: 3, online: 1, away: 0,
      players: [{ slot: 0, id: pass.player.id, online: true }],
    });
    await post('/internal/heartbeat', beat);
    const reconnect = await enter({ type:'recover', code: pass.code }, clientRules - 1);
    assert(reconnect.type === 'transfer' && reconnect.generation === a);
    assert.equal((await enter({ type:'recover', code: pass.code })).type, 'error');
    const leave = await enter({ type:'recover', code: pass.code, leave: true });
    assert(leave.type === 'transfer' && leave.generation === a);
    const change = (action: string) => post('/admin/api/servers', { id:1, action }, admin);
    await change('pauseUpdates');
    assert.equal((await post('/internal/heartbeat', beat)).policy.paused, true);
    await post('/admin/api/servers', { id:1, action:'rollback' }, admin, 400);
    const paused = (await post('/internal/heartbeat', beat)).policy;
    assert.equal(paused.paused, true);
    assert.equal(Object.hasOwn(paused, 'rollback'), false);
    await change('resumeUpdates');
    assert.equal((await post('/internal/heartbeat', beat)).policy.paused, false);
    console.log('Managed game server version leases, recovery and admin policies OK');
  } finally {
    for (const socket of sockets) socket.terminate();
    await site.stop();
  }
}
