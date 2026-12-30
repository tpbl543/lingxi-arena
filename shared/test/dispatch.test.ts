import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame } from '../simulation/kernel.ts';
import { load, save } from '../lockstep/checkpoint.ts';
import { packInput, unpackInput } from '../protocol.ts';
import { stop } from '../input.ts';
import { setup } from './scenario.ts';
import { dispatchView, validDispatch } from '../dispatch/view.ts';
import { Dispatch } from '../dispatch/match.ts';
import { offices, doors, starts, pos, floor, presets, rules } from '../dispatch/map.ts';
import { checkpoint, restore, canonical, logicalState } from '../simulation/state.ts';
import { path } from '../dispatch/path.ts';
import { distance } from '../battle.ts';

const game = () => new Dispatch(0, 1, undefined, null, { mode: 'dispatch', size: 3, openingCarrier: 0, seed: 38 });
function deliver(b: Dispatch) {
  const f = b.me;
  Object.assign(f, pos(b.bomb));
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
  b.fire(f, 0);
  assert.equal(f.ghost, 0);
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
test('手动投递满 30 秒才爆炸，寄件方全灭也要处理已投递的真件', () => {
  const b = game();
  deliver(b);
  assert.equal(b.post.fuse, 30);
  assert.equal(b.timer, 30);
  assert.ok(validDispatch(dispatchView(b, 1).post, b.fighters.length));
  for (const f of b.fighters) if (f.team === b.bomb.team) f.dead = true;
  for (let i = 0; i < 30 * 60 - 1; i++) b.tickBomb(1 / 60);
  assert.equal(b.roundWinner, undefined);
  b.tickBomb(1 / 60);
  assert.equal(b.roundWinner, 0);
});

test('30 秒引爆、拆除与 85 秒末段结算', () => {
  for (const defuse of [true, false]) {
    const b = game();
    deliver(b);
    b.post.seconds = 0.2;
    if (defuse) Object.assign(b.fighters[1], pos(offices[3]), { interact: true });
    for (let i = 0; i < rules.fuse * 60 && !b.pauseRound; i++) b.tickBomb(1 / 60);
    assert.equal(b.roundWinner, +defuse);
  }
});

test('85 秒已到，自动退件到站仍从 30 秒起算，两队与中途恢复的计时一致', () => {
  const b = game();
  deliver(b);
  refuse(b);
  b.bomb.trail = [pos(offices[0])];
  Object.assign(b.bomb, pos(offices[0]));
  b.post.seconds = 0;
  b.tickBomb(1 / 60);
  assert.equal(b.bomb.site, 0);
  assert.equal(b.post.fuse, 30);
  assert.equal(b.timer, 30);
  for (const slot of [0, 1]) {
    const { post } = dispatchView(b, slot);
    assert.ok(validDispatch(post, b.fighters.length));
    assert.equal(post.fuse, 30);
  }
  for (let i = 0; i < 15 * 60; i++) b.tickBomb(1 / 60);
  assert.equal(b.roundWinner, undefined);
  assert.ok(Math.abs(b.timer - 15) < 1e-6);
  const copy = restore(checkpoint(b));
  assert.ok(copy instanceof Dispatch);
  for (const match of [b, copy]) {
    for (let i = 15 * 60; i < 30 * 60 - 1; i++) match.tickBomb(1 / 60);
    assert.equal(match.roundWinner, undefined);
    assert.ok(Math.abs(match.post.fuse - 1 / 60) < 1e-6);
    match.tickBomb(1 / 60);
    assert.equal(match.roundWinner, 1);
  }
  assert.equal(canonical(logicalState(copy)), canonical(logicalState(b)));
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
    if (i === 148) {
      const copy = restore(checkpoint(b));
      assert.ok(copy instanceof Dispatch);
      b = copy;
    }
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
test('传件不改变原寄件地点，可以向身边的 AI 要回', () => {
  const b = game(),
    f = b.me,
    q = b.bomb;
  Object.assign(f, pos(q));
  b.pickup(f, q);
  const start = pos(q);
  const mate = b.fighters[2];
  Object.assign(mate, { x: f.x + 30, y: f.y });
  b.control(f, { pass: true });
  assert.equal(q.owner, 2);
  b.control(f, { pass: true });
  assert.equal(q.owner, 0);
  assert.deepEqual(q.trail[0], start);
});
test('退回寄件站后再次拒收，沿上一段路线返回收件站', () => {
  const b = game(),
    q = b.bomb;
  deliver(b);
  const dest = offices[b.post.initial];
  refuse(b);
  Object.assign(b.fighters[1], pos(starts[1]));
  for (let i = 0; i < 4000 && q.transit; i++) b.tickBomb(1 / 60);
  assert.equal(q.site, b.post.initial);
  assert.equal(b.post.fuse, 30);
  Object.assign(b.me, pos(dest), { interact: true });
  b.post.players[0].refuse = true;
  for (let i = 0; i < 120; i++) b.tickBomb(1 / 60);
  assert.equal(q.transit, true);
  assert.equal(b.post.fuse, 0);
  Object.assign(b.me, pos(starts[0]), { interact: false });
  b.tickBomb(0.01);
  assert.equal(q.site, -1);
  for (let i = 0; i < 4000 && q.transit; i++) b.tickBomb(1 / 60);
  assert.equal(q.site, 3);
  assert.equal(b.post.fuse, 30);
  assert.equal(b.timer, 30);
});
test('长按被打断会清零，拆弹工具只影响拆除', () => {
  const b = game(),
    f = b.fighters[1];
  deliver(b);
  Object.assign(f, pos(offices[3]), { interact: true });
  f.gear[13] = 1;
  assert.equal(b.bombAction(f)?.duration, 2);
  for (let i = 0; i < 90; i++) b.tickBomb(1 / 60);
  assert.ok(f.action);
  f.interrupted = 1;
  b.tickBomb(1 / 60);
  assert.equal(f.action, 0);
});
test('跨层信号投到地下工厂深处时，从可通行的边缘寻路', () => {
  const from = { x: 8662, y: 1508 },
    target = { x: 11010.17, y: 3448.15 };
  const points = path(from, target);
  assert.ok(points.length > 1 && points.length < 100);
  assert.notDeepEqual(points.at(-2), target);
  assert.deepEqual(path(from, { x: NaN, y: 2 }), []);
});

test('双端动作编码、退件检查点恢复与分队信号一致', () => {
  const a = createGame(setup('dispatch', true), 126);
  assert.ok(a instanceof Dispatch);
  for (const key of ['postUse', 'postRefuse', 'postPass', 'postFake']) {
    assert.deepEqual(unpackInput(packInput({ ...stop, keys: [key] })).keys, [key]);
  }
  stepGame(a, 0, { 0: unpackInput(packInput({ ...stop, keys: ['postFake'] })) });
  assert.equal(a.post.parcels.length, 2);
  const own = dispatchView(a, 0);
  const rival = dispatchView(a, 1);
  assert.ok(validDispatch(rival.post, 10));
  assert.equal(own.post.parcels.filter((q) => q.real).length, 1);
  assert.equal(rival.bomb.real, false);
  assert.ok(rival.post.parcels.every((q) => !q.real && q.owner === -1 && !q.trail.length && !q.back.length));
  assert.equal(rival.post.players[0].used, false);
  assert.equal(own.post.players[0].used, true);
  const b = load(save(a, 1, 0, 1023, {})).game;
  assert.ok(b instanceof Dispatch);
  assert.equal(b.bomb, b.post.parcels[0]);
  for (let frame = 1; frame <= 120; frame++) {
    const inputs = { 1: unpackInput(packInput({ ...stop, mx: 1, keys: frame === 2 ? ['postFake'] : [] })) };
    stepGame(a, 0, inputs);
    stepGame(b, 0, inputs);
  }
  assert.deepEqual(canonical(logicalState(a)), canonical(logicalState(b)));
});

test('拆除只接手真件，双方可以连续拆除、反投，最终只由爆炸得分', () => {
  const b = game();
  deliver(b);
  const defender = b.fighters[1];
  assert.ok(b.fake(defender));
  const decoy = b.post.parcels[1];
  for (const [f, at, target] of [[defender, 3, 0], [b.me, 0, 4]] as const) {
    const before = b.post.seconds;
    const gold = f.gold, points = f.objectives;
    Object.assign(f, pos(offices[at]), { interact: true });
    for (let i = 0; i < 60 * rules.defuse; i++) b.tickBomb(1 / 60);
    assert.equal(b.roundWinner, undefined);
    assert.ok(!b.pauseRound && !b.rank);
    assert.deepEqual(b.score, [0, 0]);
    assert.equal(b.bomb.site, -1);
    assert.equal(b.bomb.owner, f.id);
    assert.equal(b.bomb.team, f.team);
    assert.equal(b.post.fuse, 0);
    assert.equal(f.gold, gold);
    assert.equal(f.objectives, points);
    assert.ok(Math.abs(b.timer - (before - rules.defuse)) < 1e-6);
    assert.equal(decoy.owner, null);
    assert.equal(b.post.parcels.filter(q => q.real).length, 1);
    const copy = restore(checkpoint(b));
    assert.ok(copy instanceof Dispatch);
    assert.equal(copy.bomb, copy.post.parcels[0]);
    assert.equal(copy.bomb.owner, f.id);
    f.interact = false;
    b.tickBomb(1 / 60);
    Object.assign(f, pos(offices[target]), { interact: true });
    for (let i = 0; i < 60 * rules.post; i++) b.tickBomb(1 / 60);
    assert.equal(b.bomb.site, target);
    assert.equal(b.post.fuse, rules.fuse);
    f.interact = false;
  }
  for (let i = 0; i < 60 * rules.fuse; i++) b.tickBomb(1 / 60);
  assert.equal(b.roundWinner, 0);
  assert.deepEqual(b.score, [1, 0]);
});

test('第 60 秒拆除后仍能争夺 25 秒，到 85 秒才按超时判胜', () => {
  const b = game();
  deliver(b);
  b.post.seconds = 25 + rules.defuse;
  const f = b.fighters[1];
  Object.assign(f, pos(offices[3]), { interact: true });
  for (let i = 0; i < rules.defuse * 60; i++) b.tickBomb(1 / 60);
  assert.equal(b.bomb.owner, f.id);
  assert.ok(Math.abs(b.timer - 25) < 1e-6);
  f.interact = false;
  for (let i = 1; i < 25 * 60; i++) b.tickBomb(1 / 60);
  assert.equal(b.roundWinner, undefined);
  assert.ok(!b.pauseRound);
  b.tickBomb(1 / 60);
  assert.equal(b.roundWinner, 1);
});
