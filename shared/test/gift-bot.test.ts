import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, type Fighter } from '../battle.ts';
import { depot, giftBot } from '../gifts.ts';
import { HALF } from '../maps.ts';
import { load, save } from '../lockstep/checkpoint.ts';
import { canonical, logicalState } from '../simulation/state.ts';
import { visibleFrame } from '../visibility.ts';

const match = (level = 1) => new Battle(0, level, undefined, null, { mode: 'gift', online: true, seed: 2027 });
const at = (x: number, y = 0) => ({ x: HALF + x, y: HALF + y });
const coin = (x: number, y = 0, value = 1) => ({ ...at(x, y), value, count: 1 });
function scene(...alive: number[]) {
  const b = match();
  b.blocks = [];
  b.items = [];
  b.brush = [];
  b.gifts!.ground = [];
  for (const f of b.fighters) Object.assign(f, at(0), { dead: !alive.includes(f.id), respawn: 300 });
  return b;
}
function carry(b: Battle, f: Fighter, value = 5) {
  b.gifts!.bags[f.id] = value;
  b.gifts!.counts[f.id] = 1;
}

test('钟城普通及以上四人开局分取不同金币，两边都留人争中路金色金币', () => {
  for (const level of [4, 0, 1, 2, 3]) {
    const b = match(level);
    b.me.human = false;
    for (const f of b.fighters) giftBot(b, f);
    if (level === 4 || level === 0) {
      assert.ok(b.fighters.every(f => !f.giftPlan));
      continue;
    }
    for (const side of [0, 1]) {
      const team = b.fighters.filter(f => f.team === side);
      assert.ok(team.every(f => f.giftPlan?.kind === 'collect'));
      const goals = new Set(team.map(f => f.giftPlan!.goal));
      assert.equal(goals.size, 4);
      assert.ok(goals.has(b.gifts!.ground[0]));
    }
  }
});

test('空手队员给接近金币的真人让路，小幅距离变化不换点，金币消失立即重选', () => {
  const b = scene(0, 2), f = b.fighters[2];
  const nearest = coin(-210), reserve = coin(-180);
  b.gifts!.ground = [nearest, reserve];
  Object.assign(b.me, at(-315), { vx: 200 });
  Object.assign(f, at(-470));
  reserve.y += 235;
  giftBot(b, f);
  assert.equal(f.giftPlan?.goal, reserve);
  b.me.vx = 0;
  Object.assign(f, at(-470, 115));
  b.time += 0.3;
  giftBot(b, f);
  assert.equal(f.giftPlan?.goal, reserve);
  b.gifts!.ground.pop();
  giftBot(b, f);
  assert.equal(f.giftPlan?.goal, nearest);
  assert.ok(f.mx > 0);
  carry(b, f);
  giftBot(b, f);
  assert.equal(f.giftPlan?.kind, 'deliver');
  assert.ok(f.mx < 0 && f.sprint);
});

test('受压的真人携带者仅派一人挡在追兵前面，其他人继续收集', () => {
  const b = scene(0, 1, 2, 4, 6);
  const [player, foe, guard, , north, , south] = b.fighters;
  Object.assign(player, at(-290));
  Object.assign(foe, at(-40));
  Object.assign(guard, at(-300, 65));
  Object.assign(north, at(-550, -240));
  Object.assign(south, at(-550, 240));
  carry(b, player);
  b.gifts!.ground = [coin(-430, -345), coin(-430, 345)];
  giftBot(b, guard);
  assert.equal(guard.giftPlan?.kind, 'escort');
  assert.equal(guard.giftPlan.seat, player.id);
  assert.ok(guard.giftPlan.goal.x > player.x && guard.giftPlan.goal.x < foe.x);
  assert.ok([north, south].every(f => f.giftPlan?.kind === 'collect'));
  b.hit(player, foe, 10000);
  giftBot(b, guard);
  assert.equal(guard.giftPlan?.kind, 'collect');
  assert.equal(guard.giftPlan.goal, b.gifts!.ground.at(-1));
});

test('只按队友共享视野堵截携带者，观察者阵亡、隐身或来不及拦截时撤销', () => {
  const b = scene(0, 1, 2);
  const [player, carrier, bot] = b.fighters;
  Object.assign(bot, at(0, 515));
  carry(b, carrier);
  giftBot(b, bot);
  assert.equal(bot.giftPlan?.kind, 'intercept');
  assert.ok(bot.giftPlan.goal.x > carrier.x);
  player.dead = true;
  giftBot(b, bot);
  assert.equal(bot.giftPlan?.kind, 'guard');
  Object.assign(bot, at(-155));
  b.time += 0.3;
  giftBot(b, bot);
  assert.equal(bot.giftPlan?.kind, 'intercept');
  carrier.invis = 2;
  giftBot(b, bot);
  assert.equal(bot.giftPlan?.kind, 'guard');
  Object.assign(carrier, at(864), { invis: 0 });
  Object.assign(bot, at(264), { p: 21 });
  b.time += 0.3;
  giftBot(b, bot);
  assert.equal(bot.giftPlan?.kind, 'guard');
});

test('空手残血只取视野内补给，持有金币时绕开正面敌人仍向车站前进', () => {
  const b = scene(1, 2), [, foe, f] = b.fighters;
  Object.assign(f, at(-285), { hp: 20 });
  Object.assign(foe, at(-431));
  b.items.push({ ...at(-230, 478), kind: 'hp' });
  giftBot(b, f);
  assert.equal(f.giftPlan?.kind, 'guard');
  b.items.push({ ...at(-240, 180), kind: 'hp' });
  b.time += 0.3;
  giftBot(b, f);
  assert.equal(f.giftPlan?.kind, 'recover');
  carry(b, f);
  giftBot(b, f);
  assert.equal(f.giftPlan?.kind, 'deliver');
  assert.ok(f.mx < 0 && Math.abs(f.my) > 0.25);
  assert.ok(b.hit(f, foe, 10000));
  assert.equal(f.giftPlan, undefined);
});

test('平分加时优先能先送回的普通金币，不再绕远追金色金币', () => {
  const b = scene(2), f = b.fighters[2];
  const close = coin(-220), gold = coin(0, 0, 5);
  b.gifts!.ground = [close, gold];
  Object.assign(f, at(-420));
  giftBot(b, f);
  assert.equal(f.giftPlan?.goal, gold);
  b.timer = 0;
  b.time = 300;
  giftBot(b, f);
  assert.equal(f.giftPlan?.goal, close);
});

test('守点时走出敌方火区，已到交付圈附近时不绕远路', () => {
  const b = scene(1, 2), [, foe, f] = b.fighters;
  giftBot(b, f);
  Object.assign(f, f.giftPlan!.goal);
  b.zone(foe, f, 95, 4, 'fire', 8);
  b.time += 0.3;
  giftBot(b, f);
  assert.ok(f.giftPlan?.detour && (f.mx || f.my));
  carry(b, f);
  Object.assign(f, at(-830));
  b.zone(foe, at(-930), 95, 4, 'fire', 8);
  giftBot(b, f);
  assert.equal(f.giftPlan?.kind, 'deliver');
  assert.ok(!f.giftPlan.detour);
  assert.ok(f.mx < 0 && !f.my);
});

test('独自绕过钟城侧墙，计划只进模拟和检查点，中途恢复按同一步送回', () => {
  const b = match(), bot = b.fighters[2];
  for (const f of b.fighters) if (f !== bot) Object.assign(f, { dead: true, respawn: 300 });
  Object.assign(bot, depot(0), { y: HALF - 290 });
  b.gifts!.ground = [coin(-430, -345, 5)];
  b.gifts!.next = 30;
  assert.ok(!b.clearLine(bot, b.gifts!.ground[0]));
  for (let i = 0; i < 32; i++) b.step(1 / 60);
  assert.equal(bot.giftPlan?.kind, 'collect');
  assert.ok(!JSON.stringify(visibleFrame(b, 0, bot.id)).includes('giftPlan'));
  const copy = load(save(b, 32, 0, 0, {})).game;
  assert.equal(copy.fighters[bot.id].giftPlan?.goal, copy.gifts!.ground[0]);
  for (const game of [b, copy]) {
    for (let i = 32; i < 540 && !game.score[0]; i++) game.step(1 / 60);
    assert.equal(game.score[0], 5);
  }
  assert.equal(canonical(logicalState(copy)), canonical(logicalState(b)));
});
