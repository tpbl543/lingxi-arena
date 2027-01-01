import assert from 'node:assert/strict';
import test from 'node:test';
import { distance } from '../battle.ts';
import { doors, floor, gates, offices, offset, pos, rules } from '../dispatch/map.ts';
import { Dispatch } from '../dispatch/match.ts';
import { courierRoutes } from '../dispatch/routes.ts';
import { runCourier } from '../dispatch/runners.ts';
import { dispatchView } from '../dispatch/view.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';

const dt = 1 / 60;
function game(level = 1) {
  const b = new Dispatch(0, level, undefined, null, { mode: 'dispatch', size: 3, openingCarrier: 0, seed: 38 });
  b.blocks = [];
  return b;
}

test('两层临时冰墙都不能把取件人卡在旧路点，贴墙绕过后能正常拾取', () => {
  for (const left of [0, offset]) {
    const b = game(), f = b.fighters[2];
    Object.assign(f, { x: left + 400, y: 1944, p: 0 });
    Object.assign(b.bomb, { x: left + 580, y: 1944 });
    const start = pos(f);
    assert.deepEqual(pos(b.waypoint(f, b.bomb)), pos(b.bomb));
    b.blocks.push({ x: left + 475, y: 1944, w: 20, h: 120, hp: 50, type: 'ice', life: 10 });
    let detour = 0;
    for (let i = 0; i < 180 && b.bomb.owner === null; i++) {
      b.time += dt;
      runCourier(b, f);
      b.walk(f, dt);
      b.tickBomb(dt);
      detour = Math.max(detour, Math.abs(f.y - start.y));
    }
    assert.ok(detour >= 60);
    assert.equal(b.bomb.owner, f.id);
    assert.equal(floor(f), floor(start));
  }
});

test('跨层按实际街道绕行选门，过门途中恢复后仍能取件', () => {
  const b = new Dispatch(0, 1, undefined, null, { mode: 'dispatch', size: 3, openingCarrier: 0, seed: 38 });
  b.post.pairs = gates([1, 3, 0, 2]);
  const f = b.fighters[2];
  Object.assign(f, doors[0][0]);
  Object.assign(b.bomb, doors[1][2]);
  // 当前门的地下出口到目标有整片站台阻挡，先在地面绕行更快。
  assert.equal(courierRoutes(b, f)(b.bomb, 'get').gate, 3);
  const advance = (match: Dispatch) => {
    const runner = match.fighters[f.id];
    match.time += dt;
    runCourier(match, runner);
    match.walk(runner, dt);
    match.tickBomb(dt);
  };
  for (let i = 0; i < 180 && b.bomb.owner === null; i++) advance(b);
  assert.equal(b.bomb.owner, null);
  assert.ok(b.post.players[f.id].plan);
  assert.equal(dispatchView(b, 1).post.players[f.id].plan, undefined);
  const copy = restore(checkpoint(b)) as Dispatch;
  for (const match of [b, copy]) {
    for (let i = 0; i < 1200 && match.bomb.owner === null; i++) advance(match);
    assert.equal(floor(match.fighters[f.id]), 1);
    assert.equal(match.bomb.owner, f.id);
  }
  assert.equal(canonical(logicalState(b)), canonical(logicalState(copy)));
});

test('真假件、敌方持有者与楼层互换不影响反抢，优先截住最接近我方站点的信号', () => {
  function decision(swapped: boolean) {
    const b = game(3), [enemy, bot, second] = b.fighters;
    Object.assign(bot, { x: 3190, y: 2000 });
    Object.assign(enemy, { x: 3030, y: 2000 });
    Object.assign(second, { x: 3220, y: 2000 });
    assert.ok(b.fake(second));
    const near = { ...pos(enemy), x: enemy.x + (swapped ? offset : 0) };
    Object.assign(b.bomb, swapped ? pos(offices[0]) : near, { owner: swapped ? second.id : enemy.id });
    Object.assign(b.post.parcels[1], swapped ? near : pos(offices[0]), { owner: swapped ? enemy.id : second.id });
    if (swapped) b.post.parcels.reverse();
    assert.ok(b.priorityCarrier(bot, enemy));
    assert.ok(!b.priorityCarrier(bot, second));
    runCourier(b, bot);
    const plan = b.post.players[bot.id].plan!;
    assert.equal(plan.job, 'search');
    assert.ok(distance(plan.target, enemy) < 40);
    return { plan, focus: bot.focus };
  }
  assert.deepEqual(decision(false), decision(true));
});

test('地面信号触发按键反抢，隔墙、异层或在他人手中的快递仍不能拾取', () => {
  for (const reason of ['free', 'wall', 'below', 'held']) {
    const b = game(), [enemy, bot] = b.fighters;
    Object.assign(bot, { x: 3000, y: 1944 });
    Object.assign(b.bomb, { x: bot.x + 110 + (reason === 'below' ? offset : 0), y: bot.y });
    if (reason === 'wall') b.blocks.push({ x: bot.x + 60, y: bot.y, w: 14, h: 180, hp: 20 });
    if (reason === 'held') {
      Object.assign(enemy, pos(b.bomb));
      b.pickup(enemy, b.bomb);
    }
    runCourier(b, bot);
    assert.ok(b.post.players[bot.id].manual);
    b.tickBomb(dt);
    assert.equal(b.bomb.owner, reason === 'free' ? bot.id : reason === 'held' ? enemy.id : null);
  }
});

test('残血持件人只向安全可见的高血量 AI 接力，保留原寄件轨迹', () => {
  for (const reason of ['clear', 'human', 'injured', 'hidden', 'wall']) {
    const b = game(), [, enemy, carrier, , mate] = b.fighters;
    Object.assign(carrier, { x: 1800, y: 1800, hp: 12 });
    Object.assign(enemy, { x: 1620, y: 1800, p: 0, invis: reason === 'hidden' ? 5 : 0 });
    Object.assign(mate, { x: 1900, y: 1800, human: reason === 'human' });
    if (reason === 'injured') mate.hp = 14;
    if (reason === 'wall') b.blocks.push({ x: 1850, y: 1800, w: 15, h: 220, hp: 80 });
    b.pickup(carrier, b.bomb);
    const start = pos(b.bomb.trail[0]);
    runCourier(b, carrier);
    assert.equal(b.bomb.owner, reason === 'clear' ? mate.id : carrier.id, reason);
    assert.deepEqual(b.bomb.trail[0], start);
    if (reason === 'clear') assert.equal(b.post.players[carrier.id].plan?.job, 'escort');
  }
});

test('护卫用烟掩护真人拆件，其他队员不叠烟，读条被控后立刻接手', () => {
  const b = game(), [player, enemy, guard, , extra] = b.fighters;
  Object.assign(b.bomb, pos(offices[1]), { site: 1, team: 1 });
  b.post.fuse = rules.fuse;
  Object.assign(player, pos(b.bomb), { interact: true });
  Object.assign(enemy, { x: player.x + 215, y: player.y, p: 0 });
  Object.assign(guard, { x: player.x - 110, y: player.y });
  Object.assign(extra, { x: player.x - 230, y: player.y });
  guard.gear[4] = extra.gear[4] = 1;
  b.tickBomb(dt);
  assert.ok(player.action > 0);
  for (const v of [guard, extra]) {
    runCourier(b, v);
    assert.equal(b.post.players[v.id].plan?.job, 'cover');
    assert.equal(v.interact, false);
  }
  assert.equal(b.grenades.length, 1);
  assert.equal(b.grenades[0].i, 4);
  assert.ok(distance(b.grenades[0], player) < 1);
  assert.equal(extra.gear[4], 1);
  b.stagger(player, 1);
  runCourier(b, guard);
  b.tickBomb(dt);
  assert.ok(guard.action > 0);
  assert.equal(player.action, 0);
});

test('AI 接管不继承真人上一帧的道具按键，能按时完成投递', () => {
  const b = game(), f = b.me;
  b.pickup(f, b.bomb);
  Object.assign(f, pos(offices[4]));
  b.control(f, { keys: ['1'] });
  b.tickBomb(dt);
  assert.equal(b.post.players[f.id].skip, true);
  f.human = false;
  for (let i = 0; i < 60 * rules.post; i++) {
    b.time += dt;
    runCourier(b, f);
    b.tickBomb(dt);
  }
  assert.equal(b.bomb.site, 4);
});

test('普通以上用闪光打断可见读条、燃烧弹预判移动，隐身目标和新手不触发', () => {
  for (const level of [4, 0, 1, 2, 3]) for (const kind of ['cast', 'move', 'hidden']) {
    const b = game(level), [enemy, bot] = b.fighters;
    Object.assign(bot, { x: 1800, y: 1800 });
    Object.assign(enemy, { x: 2020, y: 1800, action: kind === 'cast' ? 0.75 : 0, vy: 150, invis: kind === 'hidden' ? 5 : 0 });
    bot.gear[5] = bot.gear[6] = 1;
    runCourier(b, bot);
    if (level === 4 || level === 0 || kind === 'hidden') {
      assert.equal(b.grenades.length, 0);
      continue;
    }
    const g = b.grenades[0];
    assert.equal(g.i, kind === 'cast' ? 5 : 6);
    if (kind === 'cast') {
      b.tickGrenades(0.67);
      assert.ok(enemy.stun > 0);
      assert.equal(enemy.action, 0);
    } else assert.ok(g.y > enemy.y);
  }
});

test('多余人手掩护受控队友，留一人追件，隐身威胁不触发增援', () => {
  const b = game(2), [ally, enemy, runner, , backup] = b.fighters;
  Object.assign(b.bomb, pos(offices[4]), { team: enemy.team });
  Object.assign(ally, { x: 1000, y: 1700, stun: 1 });
  Object.assign(enemy, { x: 1190, y: 1700, p: 0 });
  Object.assign(backup, { x: 800, y: 1700 });
  runCourier(b, runner);
  runCourier(b, backup);
  assert.equal(b.post.players[runner.id].plan?.job, 'search');
  const help = b.post.players[backup.id].plan!;
  assert.equal(help.job, 'guard');
  assert.ok(distance(help.target, ally) < 110 && help.target.x > ally.x);
  enemy.invis = 2;
  b.time += 1;
  runCourier(b, backup);
  assert.equal(b.post.players[backup.id].plan?.job, 'search');
});
