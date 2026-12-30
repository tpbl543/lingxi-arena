import assert from 'node:assert/strict';
import test from 'node:test';
import { Dispatch } from '../dispatch/match.ts';
import { doors, floor, gates, rules } from '../dispatch/map.ts';
import { courierRoutes } from '../dispatch/routes.ts';
import { runCourier } from '../dispatch/runners.ts';
import { dispatchView } from '../dispatch/view.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';

function setup(level = 0) {
  const b = new Dispatch(0, level, undefined, null, { mode: 'dispatch', size: 3, seed: 10, openingCarrier: 0 });
  b.post.pairs = gates([0, 1, 2, 3]);
  b.blocks = [];
  const f = b.fighters[1];
  Object.assign(f, doors[0][0]);
  Object.assign(b.bomb, doors[0][1]);
  Object.assign(b.me, { x: 1660, y: 816, ghost: 0, angle: Math.PI });
  return { b, f, route: () => courierRoutes(b, f)(b.bomb, 'search') };
}

test('地面有火力封锁时新手愿意多走 816 像素从背后出门，入门仍直行', () => {
  assert.equal(setup(4).route().gate, -1);
  for (const level of [0, 1, 2, 3]) {
    const { route } = setup(level);
    assert.equal(route().gate, 0);
    assert.equal(route().exit, 1);
  }
  const { b, f, route } = setup();
  b.me.angle = 0;
  assert.equal(route().gate, -1);
  // 护送真件或残血时，即使绕不到背后也会避开交火。
  assert.equal(courierRoutes(b, f)(b.bomb, 'carry').gate, 0);
  f.hp = f.max * 0.4;
  assert.equal(route().gate, 0);
  b.post.seconds = 5;
  assert.equal(route().gate, -1);
});

test('隐身敌人不影响选路，队友发现出口有人蹲守时放弃绕后', () => {
  const { b, route } = setup();
  b.me.invis = 5;
  assert.equal(route().gate, -1);
  b.me.invis = 0;
  Object.assign(b.fighters[2], doors[0][1], { ghost: 0 });
  assert.equal(route().gate, 0);
  Object.assign(b.fighters[3], doors[0][1], { x: 2610 });
  assert.equal(route().gate, -1);
});

test('新手实际穿过两道门，地下保持预定出口，检查点恢复不丢计划', () => {
  const { b, f } = setup();
  runCourier(b, f);
  assert.equal(floor(f), 1);
  assert.equal(b.post.players[f.id].plan?.gate, 1);
  assert.equal(dispatchView(b, 0).post.players[f.id].plan, undefined);
  const copy = restore(checkpoint(b)) as Dispatch;
  for (const game of [b, copy]) {
    const bot = game.fighters[f.id];
    game.time += 0.65;
    runCourier(game, bot);
    assert.equal(game.post.players[f.id].plan?.gate, 1);
    assert.ok(bot.mx > 0);
    game.time += rules.cooldown;
    Object.assign(bot, game.post.pairs[1][1]);
    runCourier(game, bot);
    assert.equal(floor(bot), 0);
    assert.equal(bot.x, doors[0][1].x);
  }
  assert.equal(canonical(logicalState(copy)), canonical(logicalState(b)));
});

test('新手派一名侦察员主动下地道，近点或临近超时取消远端搜索', () => {
  const { b } = setup();
  const scout = b.fighters[5],
    seat = b.post.players[5];
  Object.assign(b.bomb, doors[0][0]);
  b.time = b.roundStart + 9;
  runCourier(b, scout);
  assert.equal(floor(seat.plan!.target), 1);
  b.post.seconds = 6;
  b.time += 1;
  runCourier(b, scout);
  assert.equal(floor(seat.plan!.target), 0);
});
