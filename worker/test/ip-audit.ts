// Standalone isolated Wrangler regression. Run after preparing the Worker assets.
import assert from 'node:assert/strict';
import { edgeLocation } from '../src/profile/ip-audit';
import type { AuditPage } from '../src/admin/ip-audit';
import { startLocal } from './local';

const origin = 'https://example.test';
const request = (ip: string) => Object.assign(new Request(origin, {
  headers: { 'CF-Connecting-IP': ip, 'X-Forwarded-For': '203.0.113.42' },
}), { cf: { country: 'CN' as const, region: 'Zhejiang', city: 'Hangzhou' } });
for (const ip of ['192.0.2.9', '2001:db8:12::1', '::ffff:192.0.2.10']) {
  assert.deepEqual(edgeLocation(request(ip)), { ip, country: 'CN', region: 'Zhejiang', city: 'Hangzhou' });
}
for (const ip of ['', '192.0.2.1,198.51.100.2', '999.0.0.1', '192.0.2.1:9090', ':::']) {
  assert.deepEqual(edgeLocation(request(ip)), { ip: null, country: null, region: null, city: null });
}

const admin = crypto.randomUUID();
const player = { name: '测试账号', key: 'b'.repeat(64) };
const local = await startLocal({ origin, admin, adminName: player.name, adminId: '1', deferGame: true });
try {
  async function profile(fields: object, status = 200) {
    const result = await fetch(local.endpoint + '/profile', {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify(fields),
    });
    assert.equal(result.status, status);
    return result.json();
  }
  async function get(route: string, status = 200, key = admin): Promise<AuditPage> {
    const result = await fetch(local.endpoint + '/admin/api/players/' + route, {
      headers: { authorization: 'Bearer ' + key },
    });
    assert.equal(result.status, status);
    if (result.ok) assert.equal(result.headers.get('cache-control'), 'no-store');
    return result.json();
  }
  const path = '1/details';
  const first = await profile({ ...player, action: 'register', login: true });
  assert(first.session && first.manager);
  await get(path, 401, local.secret);
  await get(path, 401, first.session);
  await get('999/details', 404);
  for (const cursor of ['0', 'a', '-1', '1.23', '1e3', '9007199254740992'])
    await get(path + '?before=' + cursor, 400);
  await profile({ ...player, action: 'history', login: true, key: 'a'.repeat(64) }, 401);
  await profile({ action: 'pulse', token: first.session });
  await profile({ action: 'history', name: player.name, token: first.session });
  const signed = await profile({ ...player, action: 'history', login: true });
  const code = await profile({ ...player, action: 'recovery' });
  const token = { name: player.name, token: signed.session, action: 'admit' };
  const permit = await profile({ ...token, ip: '203.0.113.79', city: '伪造城市' });
  const logged = await get(path);
  assert.deepEqual(logged.entries.map(e => e.event), ['admit', 'recovery', 'login', 'register']);
  for (const value of [first.session, signed.session, code.recovery, permit.admission, player.key, '203.0.113.79', '伪造城市'])
    assert(!JSON.stringify(logged).includes(value));
  for (let i = 0; i < 27; i++) await profile(token);
  const head = await get(path);
  assert.equal(head.entries.length, 30);
  assert.equal(head.more, true);
  await profile(token);
  const tail = await get(path + '?before=' + head.entries[29].id);
  assert.deepEqual(tail.entries, logged.entries.slice(-1));
  assert.equal(tail.more, false);
  const nextKey = 'c'.repeat(64);
  const changed = await profile({ ...player, action: 'change', nextKey, login: true });
  await profile({ ...player, action: 'reset', code: changed.recovery, login: true });
  await profile(token, 401);
  assert.deepEqual((await get(path)).entries.slice(0, 3).map(e => e.event), ['reset', 'change', 'admit']);
  await profile({ ...player, action: 'register', name: '其他账号' });
  await profile({ ...player, action: 'manage', id: 2, issue: true });
  for (const action of ['reset', 'rename']) {
    const reply = await fetch(local.endpoint + '/admin/api/players', {
      headers: { authorization: 'Bearer ' + admin },
      method: 'POST',
      body: JSON.stringify({ ids: [2], action, name: '改名账号' }),
    });
    assert.equal(reply.status, 200);
  }
  assert.deepEqual((await get('2/details')).entries.map(e => e.event),
    ['adminRename', 'adminReset', 'adminReset', 'register']);
  async function history(id: number) {
    const entries: AuditPage['entries'] = [];
    for (;;) {
      const cursor = entries.at(-1)?.id;
      const page = await get(id + '/details' + (cursor ? '?before=' + cursor : ''));
      assert.ok(page.entries.every(e => !cursor || e.id < cursor));
      entries.push(...page.entries);
      if (!page.more) return entries;
      assert.equal(page.entries.length, 30);
    }
  }
  const now = Date.now();
  const old = now - 31 * 86400000;
  const recent = now - 29 * 86400000;
  // Interleave two accounts and use equal timestamps across page boundaries.
  local.seed(`UPDATE ip_audit SET created=${old}`);
  assert.equal((await history(2)).length, 4);
  local.seed(`WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<220)
    INSERT INTO ip_audit(player,created,event)
    SELECT id,CASE WHEN (id=1 AND n<=214) OR (id=2 AND n<=9) THEN ${old} ELSE ${recent} END,'login'
    FROM seq CROSS JOIN players ORDER BY n,id`);
  const quiet = await history(1), busy = await history(2);
  assert.equal(quiet.length, 200);
  assert.equal(quiet.filter(e => e.created === old).length, 194);
  assert.equal(busy.length, 211);
  assert.ok(busy.every(e => e.created === recent));
  // More than two 32-row cleanup batches are pending. Keep the second account idle.
  const renewed = await profile({ ...player, action: 'history', login: true });
  for (let i = 0; i < 3; i++) await profile({ ...token, token: renewed.session });
  // Re-date survivors so the read filter cannot conceal incorrect physical cleanup.
  local.seed(`UPDATE ip_audit SET created=${now}`);
  assert.deepEqual((await history(1)).slice(4).map(e => e.id), quiet.slice(0, -4).map(e => e.id));
  assert.deepEqual((await history(2)).map(e => e.id), busy.map(e => e.id));
  console.log('IP metadata, credential events, permissions, paging, per-account retention and cleanup OK');
} finally {
  await local.stop();
}
