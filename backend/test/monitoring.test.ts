import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Incidents } from '../src/anticheat/incidents';
import { meter } from '../src/game/meter';

test('对局网络统计按房间、包类型和方向累计，发送后不重复计算', () => {
  const usage = meter();
  const first = { matchId: crypto.randomUUID(), config: { mode: 'tower' }, code: 'ABCDEFGH' };
  usage.packet('WS 输入', 5, true, first);
  usage.packet('WS 输入', 7, true, first);
  usage.packet('WS 广播', 9, false, first);
  const match = first.matchId;
  first.matchId = crypto.randomUUID();
  usage.packet('WS 广播', 2, false, first);
  const buckets = [...usage.pending.values()];
  assert.equal(buckets.length, 3);
  const [a, b, c] = buckets;
  assert.equal(a.room, match);
  assert.equal(c.room, first.matchId);
  assert.equal(a.room, b.room);
  assert.notEqual(a.room, c.room);
  assert.notEqual(a.room, first.code);
  assert.equal(a.rx, 2);
  assert.equal(a.up, 12);
  assert.equal(b.tx, 1);
  assert.equal(b.down, 9);
  assert.equal(c.down, 2);
  usage.clear();
  assert.equal(usage.pending.size, 0);
  for (let ms = 1; ms <= 100; ms++) usage.frame(ms);
  usage.pong(30);
  usage.pong(20);
  usage.pong(40);
  usage.backlog(2000);
  usage.backlog(100);
  const { rtt, peak, p95, p99 } = usage.snapshot();
  assert.deepEqual({ rtt, peak, p95, p99 }, { rtt: 30, peak: 2000, p95: 95, p99: 99 });
});

test('最近十秒只将 WS 和协商消息计入隧道，RTC 直连独立累计', (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2027, 0, 1) });
  const usage = meter();
  const room = { matchId: crypto.randomUUID(), config: { mode: 'tower' } };
  usage.packet('WS RTC 协商', 200, true, room);
  usage.packet('RTC 输入', 9, true, room);
  usage.packet('RTC 广播', 50, false, room);
  usage.packet('WS 广播', 70, false, room);
  assert.equal(usage.pending.size, 4);
  assert.equal(new Set([...usage.pending.values()].map((b) => b.room)).size, 1);
  usage.clear();
  t.mock.timers.tick(10000);
  usage.packet('WS 输入', 5, true, room);
  assert.deepEqual(usage.snapshot().recent, {
    up: 200, down: 70, rx: 1, tx: 1,
    rtc: { up: 9, down: 50, rx: 1, tx: 1 },
  });
  t.mock.timers.tick(1000);
  assert.deepEqual(usage.snapshot().recent, { up: 5, down: 0, rx: 1, tx: 0 });
});

test('累计严重违规触发禁赛，确认丢失时只重试原截止时间', () => {
  const incidents = new Incidents();
  for (let i = 0; i < 4; i++) assert(!incidents.report(1, '格式', false));
  assert(!incidents.report(1, '格式', true));
  assert(!incidents.report(1, '格式', true));
  assert(!incidents.report(1, '发包过频', true));
  assert(incidents.report(1, '格式', true));
  const entries = incidents.drain();
  assert.equal(
    entries.reduce((sum, row) => sum + row.hits, 0),
    8,
  );
  assert(incidents.suspended(1));
  assert(!incidents.suspended(2));
  incidents.confirm(entries, false);
  const retry = incidents.drain();
  assert.equal(retry.length, 1);
  assert.equal(retry[0].hits, 0);
  assert.equal(retry[0].banUntil, entries.find((row) => row.banUntil)?.banUntil);
  incidents.confirm(retry, true);
  assert(!incidents.suspended(1));
  assert.deepEqual(incidents.drain(), []);
});
