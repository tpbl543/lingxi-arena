import test from 'node:test';
import assert from 'node:assert/strict';
import { Dispatch } from '../dispatch/match.ts';
import { offices, doors, starts, pos, floor, presets, rules } from '../dispatch/map.ts';
import { checkpoint, restore, canonical, logicalState } from '../simulation/state.ts';
import { path } from '../dispatch/path.ts';
import { distance } from '../battle.ts';

const game = () => new Dispatch(0, 1, undefined, null, { mode: 'bomb', size: 3, openingCarrier: 0, seed: 38 });
function deliver(b: Dispatch) {
  const f = b.me;
  b.pickup(f, b.bomb);
  const gate = offices[3];
  Object.assign(f, pos(gate), { interact: true });
  for (let i = 0; i < 120; i++) b.tickBomb(1 / 60);
  assert.equal(b.bomb.site, 3);
  Object.assign(f, pos(starts[0]));
  f.interact = false;
}
function refuse(b: Dispatch) {
  const f = b.fighters[1];
  Object.assign(f, pos(offices[3]), { interact: true });
  b.post.players[1].refuse = true;
  for (let i = 0; i < 120; i++) b.tickBomb(1 / 60);
  f.interact = false;
  assert.ok(b.bomb.transit);
}
test('邮区两层均连通，传送配对互不重复', () => {
  for (const list of presets) for (const order of list) assert.equal(new Set(order).size, order.length);
  for (const group of [[...starts, ...offices, ...doors[0]], doors[1]])
    for (const p of group) for (const q of group) assert.ok(path(p, q).length);
});
test('开局无持件者，敌人可抢，假件次数只在整场开始时重置', () => {
  const b = game(),
    q = b.bomb,
    r = b.fighters[1];
  assert.equal(q.owner, null);
  Object.assign(r, pos(q));
  b.tickBomb(0.01);
  assert.equal(q.owner, 1);
  assert.equal(q.team, 1);
  assert.equal(b.fake(r), false);
  b.dropBomb(r);
  assert.ok(b.fake(r));
  const fake = b.post.parcels[1];
  b.dropBomb(r);
  b.pickup(b.me, fake);
  assert.equal(fake.team, 0);
  assert.equal(fake.real, false);
  b.initTeams();
  assert.equal(b.attacking, 1);
  assert.equal(b.post.parcels.length, 1);
  assert.equal(b.fake(r), false);
  assert.ok(b.fake(b.me));
});
test('真件站内投递，假件模拟投递不触发爆炸，退件分手动接管和自动截获', () => {
  const b = game();
  deliver(b);
  const f = b.fighters[2];
  b.fake(f);
  Object.assign(f, pos(offices[5]), { interact: true });
  for (let i = 0; i < 120; i++) b.tickBomb(1 / 60);
  assert.equal(b.bomb.site, 3);
  assert.equal(b.post.parcels[1].owner, 2);
  refuse(b);
  const r = b.fighters[1];
  b.tickBomb(0.01);
  assert.equal(b.bomb.owner, null);
  b.control(r, { interact: true });
  b.tickBomb(0.01);
  assert.equal(b.bomb.owner, 1);
  const g = game();
  deliver(g);
  refuse(g);
  Object.assign(g.me, pos(g.bomb));
  g.tickBomb(0.01);
  assert.equal(g.bomb.owner, 0);
  assert.equal(g.bomb.site, -1);
  g.post.seconds = 0.01;
  g.tickBomb(0.02);
  assert.equal(g.roundWinner, 1);
});
test('跨层隔离、门冷却、原路回送和非站点落件', () => {
  const b = game(),
    f = b.me,
    q = b.bomb;
  Object.assign(f, pos(b.post.pairs[0][0]));
  b.pickup(f, q);
  q.trail = [pos(f)];
  b.cross(f, 0);
  assert.equal(floor(f), 1);
  assert.ok(f.ghost);
  b.cross(f, 0);
  assert.equal(floor(f), 1);
  assert.equal(b.visible(b.fighters[1], f), false);
  q.owner = null;
  q.transit = true;
  q.team = 1;
  Object.assign(f, pos(starts[0]));
  for (let i = 0; i < 58; i++) b.tickBomb(1 / 60);
  assert.equal(floor(q), 1);
  for (let i = 0; i < 5; i++) b.tickBomb(1 / 60);
  assert.equal(floor(q), 0);
  assert.equal(q.site, -1);
  assert.equal(q.transit, false);
});
test('15 秒爆炸、拆除与 85 秒末段结算', () => {
  for (const defuse of [true, false]) {
    const b = game();
    deliver(b);
    b.post.seconds = 0.2;
    if (defuse) Object.assign(b.fighters[1], pos(offices[3]), { interact: true });
    for (let i = 0; i < rules.fuse * 60 && !b.pauseRound; i++) b.tickBomb(1 / 60);
    assert.equal(b.roundWinner, +defuse);
  }
  const b = game();
  deliver(b);
  refuse(b);
  b.bomb.trail = [pos(offices[0])];
  Object.assign(b.bomb, pos(offices[0]));
  b.post.seconds = 0;
  b.tickBomb(1 / 60);
  assert.equal(b.bomb.site, 0);
  assert.equal(b.post.fuse, 15);
});
test('同帧阵亡、换边和装备保留', () => {
  for (const status of [0, 1, 2]) {
    const b = game();
    if (status) deliver(b);
    if (status === 2) refuse(b);
    for (const f of b.fighters) f.dead = true;
    b.tickBomb(0.01);
    if (status === 2) assert.equal(b.roundWinner, undefined);
    for (let i = 0; i < 3000 && !b.pauseRound; i++) b.tickBomb(0.05);
    assert.equal(b.roundWinner, status === 1 ? 0 : 1);
    const gold = b.me.gold;
    b.tick(4, {}, {});
    assert.equal(b.me.gold, gold);
    assert.equal(b.attacking, 1);
  }
});
test('单机输入回放、相同种子多端及中途恢复一致', () => {
  let a = game(),
    b = game();
  for (let i = 0; i < 380; i++) {
    const input = { fake: i === 4, keys: i === 43 ? ['g'] : [], mx: 1, my: -0.5 };
    a.tick(1 / 60, input, {});
    b.tick(1 / 60, input, {});
    if (i === 148) b = Object.setPrototypeOf(restore(checkpoint(b)), Dispatch.prototype);
  }
  assert.equal(distance(a.me, b.me), 0);
  assert.deepEqual(canonical(logicalState(a)), canonical(logicalState(b)));
});

test('决胜局八胜立即结算', () => {
  const b = game();
  b.score = [7, 7];
  b.endRound(1, '终局');
  assert.equal(b.winner, 1);
  assert.equal(b.rank, 2);
});
