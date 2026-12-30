import test from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../battle.ts';
import { Dispatch } from '../dispatch/match.ts';
import { offices, pos, offset } from '../dispatch/map.ts';
import { runCourier } from '../dispatch/runners.ts';
import { cityBot } from '../city/bot.ts';
import { prisons, lanes, L, gates } from '../city/arena.ts';
import { tickCity } from '../city/objectives.ts';
import { split, UDON } from '../doubles.ts';
import { objectiveTier, teammateFocus } from '../objective-ai.ts';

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

test('死亡退件两边的真人占首席时仍留人追地面信号，侦察员可以单独下地道', () => {
  for (const rotation of [0, 1] as const) {
    const b = new Dispatch(1, 2, undefined, null, { mode: 'dispatch', size: 3, seed: 10, rotation });
    const [, , guard, , scout] = b.fighters;
    Object.assign(b.bomb, pos(offices[3 * (1 - guard.team)]), { team: 1 - guard.team });
    b.time = b.roundStart + 8;
    runCourier(b, guard);
    runCourier(b, scout);
    const [, , a, , z] = b.post.players;
    assert.equal(a.plan?.job, 'search');
    assert.ok(a.plan!.target.x < offset);
    assert.ok(z.plan!.target.x >= offset);
    guard.dead = true;
    b.time += 1;
    runCourier(b, scout);
    assert.ok(z.plan!.target.x < offset);
  }
});

test('死亡退件真人拿真件有一人贴身护送、一人提前去敌站，独苗不去送假件', () => {
  const b = new Dispatch(1, 2, undefined, null, { mode: 'dispatch', size: 3, seed: 10 });
  const [player, , guard, , flank] = b.fighters;
  Object.assign(player, { x: 800, y: offices[3].y, mx: 1, my: 0 });
  Object.assign(guard, { x: 840, y: player.y });
  Object.assign(flank, { x: 580, y: player.y });
  b.pickup(player, b.bomb);
  runCourier(b, guard);
  runCourier(b, flank);
  assert.equal(b.post.players[guard.id].plan?.job, 'escort');
  assert.equal(b.post.players[flank.id].plan?.job, 'ambush');
  assert.deepEqual(b.post.players[flank.id].plan?.target, pos(offices[3]));
  flank.dead = true;
  b.time += 15;
  runCourier(b, guard);
  assert.equal(b.post.players[guard.id].plan?.job, 'escort');
  assert.equal(b.post.players[guard.id].used, false);
});

test('组队 AI 跟进真人刚打中的可见敌人，超时、隐身和队友阵亡时取消跟进', () => {
  for (const mode of ['dispatch', 'bomb', 'city', 'tower', 'gift'] as const) {
    const BattleType = mode === 'dispatch' ? Dispatch : Battle;
    const b = new BattleType(1, 2, undefined, null, { mode, size: 3, seed: 42 });
    b.blocks = [];
    b.brush = [];
    b.time = 10;
    const [player, near, bot, hit] = b.fighters;
    for (const f of b.fighters) Object.assign(f, { x: 600, y: 600, ghost: 0, dead: f.id > 3 });
    near.x += 145;
    hit.x += 205;
    if (b.bomb) b.bomb.owner = null;
    assert.equal(b.chooseFoe(bot)?.id, near.id, mode);
    assert.ok(b.hit(hit, player, 1));
    assert.equal(b.chooseFoe(bot)?.id, hit.id, mode);
    hit.invis = 1;
    assert.equal(b.chooseFoe(bot)?.id, near.id, mode);
    hit.invis = 0;
    player.dead = true;
    assert.equal(b.chooseFoe(bot)?.id, near.id, mode);
    player.dead = false;
    b.time += 2;
    assert.equal(b.chooseFoe(bot)?.id, near.id, mode);
  }
});

test('死亡退件五人队不会把附近的第二名真人和假件携带者当成护卫', () => {
  const b = new Dispatch(1, 3, undefined, null, { mode: 'dispatch', size: 5, seed: 42 });
  const [player, , second, , decoy, , guard, , flank] = b.fighters;
  second.human = true;
  for (const f of [player, second, decoy, guard, flank])
    Object.assign(f, { x: 900 + f.id * 25, y: offices[3].y, mx: 1, my: 0 });
  b.pickup(player, b.bomb);
  assert.ok(b.fake(decoy));
  runCourier(b, guard);
  runCourier(b, flank);
  assert.equal(b.post.players[guard.id].plan?.job, 'escort');
  assert.equal(b.post.players[flank.id].plan?.job, 'ambush');
});

test('真人刚命中过的目标被墙隔开或放出分身时，AI 不借助命中记录标记本体', () => {
  const b = city();
  const [player, target, bot] = b.fighters;
  b.blocks = [];
  b.brush = [];
  for (const f of [player, target, bot]) Object.assign(f, { x: 800, y: 800, ghost: 0 });
  Object.assign(target, { x: 1050, p: UDON });
  assert.ok(b.hit(target, player, 1));
  assert.ok(teammateFocus(b, bot, target, 450));
  b.blocks.push({ x: 920, y: 800, w: 60, h: 90, hp: 100, type: 'box' });
  assert.ok(!teammateFocus(b, bot, target, 450));
  b.blocks = [];
  split(b, target, 0, player);
  assert.ok(!teammateFocus(b, bot, target, 450));
});
