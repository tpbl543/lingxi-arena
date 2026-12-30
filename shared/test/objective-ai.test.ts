import test from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../battle.ts';
import { Dispatch } from '../dispatch/match.ts';
import { offices, pos, offset } from '../dispatch/map.ts';
import { runCourier } from '../dispatch/runners.ts';
import { cityBot } from '../city/bot.ts';
import { prisons, lanes, L, gates } from '../city/arena.ts';
import { tickCity } from '../city/objectives.ts';
import { objectiveTier } from '../objective-ai.ts';

const dt = 1 / 60;
const city = (level = 3) => new Battle(0, level, undefined, null, { mode: 'city', size: 3, seed: 42 });
test('原房间难度编号按入门至极限分为五档', () => {
  assert.deepEqual(
    [4, 0, 1, 2, 3].map((level) => objectiveTier(city(level))),
    [0, 1, 2, 3, 4],
  );
});
test('守圈队友不会重拿已经放下的俘获塔，交付己塔时主动放下', () => {
  const b = city(),
    f = b.fighters[4],
    t = b.city!.towers[2];
  Object.assign(t, prisons[0], { stolen: true, team: 0, scoreTime: 4.9 });
  Object.assign(f, pos(t), { ghost: 0 });
  cityBot(b, f, dt);
  assert.equal(t.carrier, -1);
  tickCity(b, 0.1);
  assert.equal(b.score[0], 1);
  const mine = b.city!.towers[0];
  Object.assign(mine, pos(gates[2]), { carrier: f.id, scoreTime: 6 });
  Object.assign(f, pos(mine));
  cityBot(b, f, dt);
  assert.equal(mine.carrier, -1);
  assert.equal(mine.scoreTime, 6);
});
test('留塔防守要运回己方安全区，不能在路上丢塔', () => {
  const b = city(),
    f = b.fighters[2],
    t = b.city!.towers[1];
  Object.assign(f, { x: L - 200, y: lanes[1], ghost: 0 });
  Object.assign(t, pos(f), { carrier: f.id });
  b.city!.orders[0] = 3;
  cityBot(b, f, dt);
  assert.equal(t.carrier, f.id);
  Object.assign(f, { x: 515, y: lanes[1] });
  Object.assign(t, pos(f));
  cityBot(b, f, dt);
  assert.equal(t.carrier, -1);
});
test('真人未搬塔时，极限队友接力双线推进', () => {
  const b = city();
  for (let i = 0; i < 540; i++) b.step(dt);
  assert.ok(b.city!.towers.slice(0, 2).every((t) => t.x > 650));
});
test('单人拆件、其他人掩护，剩余 5.3 秒不取消正在进行的拆除', () => {
  const b = new Dispatch(2, 3, undefined, null, { mode: 'dispatch', size: 3, seed: 42, openingCarrier: 0 });
  const q = b.bomb,
    bots = [b.fighters[1], b.fighters[3]];
  Object.assign(q, pos(offices[3]), { site: 3, team: 0 });
  for (const f of bots) Object.assign(f, pos(q), { ghost: 0 });
  b.post.fuse = 9.5;
  for (let i = 0; i < 300; i++) {
    for (const f of bots) runCourier(b, f);
    b.tickBomb(dt);
    assert.ok(bots.filter((f) => f.action > 0).length <= 1);
  }
  assert.equal(b.roundWinner, undefined);
  assert.equal(q.site, -1);
  assert.ok(bots.some(f => q.owner === f.id));
  assert.equal(q.team, 1);
  assert.equal(b.post.fuse, 0);
});
test('两层同一敌件信号不因实际楼层改变搜索方向', () => {
  const b = new Dispatch(1, 3, undefined, null, { mode: 'dispatch', size: 3, seed: 10, openingCarrier: 0 });
  const f = b.fighters[5],
    seat = b.post.players[5];
  b.time = 8;
  runCourier(b, f);
  const plan = seat.plan;
  seat.plan = undefined;
  b.bomb.x += offset;
  runCourier(b, f);
  assert.deepEqual(seat.plan, plan);
});
