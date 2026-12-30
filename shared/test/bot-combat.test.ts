import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';
import { Streams } from '../simulation/random.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Battle, CENTER, siegeTime } from '../battle.ts';
import { tryCombatSkill } from '../bot-combat.ts';

for (const mode of ['solo', 'duel'] as const) {
  test(mode + ' 五档交火移速逐级提升，急转减速，入门不躲弹', (t) => {
    t.mock.method(Streams.prototype, 'next', () => 0.5);
    let previous = 0;
    for (const level of [4, 0, 1, 2, 3]) {
      const b = new Battle(0, level, undefined, null, { mode });
      b.blocks = [];
      b.items = [];
      b.brush = [];
      b.fighters.length = 2;
      const [enemy, bot] = b.fighters;
      Object.assign(enemy, CENTER, { x: CENTER.x - 230 });
      Object.assign(bot, CENTER, { p: 0, think: 0, nextSkill: 10, sprint: true, mx: 0, my: 0 });
      b.decide(bot, 1 / 60);
      const speed = Math.hypot(bot.mx, bot.my);
      assert.ok(speed > previous && speed < 1);
      assert.equal(bot.sprint, false);
      previous = speed;
      bot.direction *= -1;
      bot.think = 0;
      b.decide(bot, 1 / 60);
      assert.ok(Math.hypot(bot.mx, bot.my) < speed);
      if (level === 4) {
        b.shoot(enemy, 0);
        b.time = 0.5;
        assert.equal(b.evade(bot, CENTER), null);
        assert.equal(bot.nextEvade, undefined);
      }
    }
  });

  test(mode + ' 不会刚发射就闪避，判断失误后不能立刻重试', (t) => {
    const b = new Battle(0, 3, undefined, null, { mode });
    const [enemy, bot] = b.fighters;
    b.blocks = [];
    Object.assign(enemy, CENTER, { x: CENTER.x - 260 });
    Object.assign(bot, CENTER);
    let roll = 0;
    t.mock.method(Streams.prototype, 'next', () => roll);
    b.shoot(enemy, 0);
    assert.equal(b.evade(bot, CENTER), null);
    b.time += 0.18;
    b.shots[0].x += 570 * 0.18;
    roll = 0.99;
    assert.equal(b.evade(bot, CENTER), null);
    roll = 0;
    b.time += 0.1;
    assert.equal(b.evade(bot, CENTER), null);
    b.time += 1;
    b.shots = [];
    b.shoot(enemy, 0);
    b.time += 0.18;
    b.shots[0].x += 570 * 0.18;
    assert.ok(b.evade(bot, CENTER));
  });
}

test('爆破和推塔的普通 AI 比同档单挑更快接上普攻，伤害倍率不变', () => {
  const interval = (mode: 'bomb' | 'tower' | 'duel', p: number) => {
    const b = new Battle(0, 1, undefined, null, { mode });
    const f = b.fighters[1];
    f.p = p; // 比较相同角色，排除随机分配的普攻间隔差异。
    b.botShot(f);
    assert.equal(b.ai.damage, 0.92);
    return f.nextShot - b.time;
  };
  for (const p of [4, 13, 21, 22])
    for (const mode of ['bomb', 'tower'] as const) assert.ok(interval(mode, p) < interval('duel', p));
});

test('快递和卧底跳过冷却中的技能，体力不足时不强行施放', (t) => {
  for (const mode of ['freight', 'spy'] as const) {
    const b = new Battle(0, 1, undefined, null, { mode });
    const f = b.fighters[1];
    Object.assign(f, { p: 0, cd: [0, 2, 2], energy: 1 });
    assert.equal(tryCombatSkill(b, f, CENTER), false);
    assert.ok(!f.over);
    f.energy = 100;
    const random = t.mock.method(Streams.prototype, 'next', () => 0.5);
    assert.ok(tryCombatSkill(b, f, CENTER));
    random.mock.restore();
    assert.ok(f.cd[0] > 0);
  }
});

test('推塔后期优先突破薄弱路线，敌方核心解锁后沿已打通的路线推进', () => {
  const b = new Battle(0, 1, undefined, null, { mode: 'tower' });
  const f = b.fighters[1];
  b.time = siegeTime + 1;
  const towers = b.towers.filter(u => u.team !== f.team && u.lane === 2);
  towers[0].hp = 1;
  b.towerGoal(f, null);
  assert.equal(f.botLane, 2);
  for (const tower of towers) tower.hp = 0;
  f.nextRotate = 0;
  b.towerGoal(f, null);
  assert.ok(b.front(1 - f.team, f.botLane)?.core);
});

function stormMatch(mode: 'solo' | 'duel', level = 3) {
  const b = new Battle(0, level, undefined, null, { mode, online: true, seed: 72, seats: [null, { p: 14 }] });
  b.fighters.length = 2;
  b.items = [];
  b.blocks = [];
  b.brush = [];
  b.time = mode === 'solo' ? 163 : 35;
  b.step(1 / 60);
  Object.assign(b.me, CENTER);
  Object.assign(b.fighters[1], CENTER, { x: CENTER.x + b.radius - 65, think: 0, human: false, nextShot: Infinity });
  return b;
}

for (const mode of ['solo', 'duel'] as const) {
  test(mode + ' 灵响先走出风暴边界再用 Q 交换，中途恢复仍在同一步施放', () => {
    const game = stormMatch(mode);
    const bot = game.fighters[1];
    for (let t = 0; t < 60 && bot.x <= CENTER.x + game.radius; t++) game.step(1 / 60);
    assert.ok(bot.x > CENTER.x + game.radius && bot.hp < bot.max && !bot.cd[0]);
    assert.equal(game.me.x, CENTER.x);
    const peer = restore(checkpoint(game));
    for (let t = 0; t < 60 && !bot.cd[0]; t++) {
      game.step(1 / 60);
      peer.step(1 / 60);
    }
    assert.ok(bot.cd[0] > 0 && bot.energy < 100);
    assert.equal(bot.x, CENTER.x);
    assert.ok(game.me.x > CENTER.x + game.radius && game.me.slow > 0 && game.me.hp < game.me.max);
    assert.equal(canonical(logicalState(game)), canonical(logicalState(peer)));
  });
}

test('灵响出圈后丢失目标或 Q 不可用时立即回撤', () => {
  for (const hide of [true, false]) {
    const b = stormMatch('duel');
    const f = b.fighters[1];
    f.x = CENTER.x + b.radius + 25;
    if (hide) b.me.invis = 2;
    else f.cd[0] = 3;
    b.step(1 / 60);
    assert.ok(f.mx < -0.9);
    assert.equal(b.me.x, CENTER.x);
    assert.equal(f.energy, 100);
  }
});

test('灵响不为换位冒险穿墙、残血出圈或追圈外目标，入门和新手保留回圈行为', () => {
  for (const risk of ['墙', '残血', '圈外', '体力', '冷却', '入门', '新手']) {
    const b = stormMatch('duel', risk === '入门' ? 4 : risk === '新手' ? 0 : 3);
    const f = b.fighters[1];
    if (risk === '墙') b.blocks.push({ x: f.x + 62, y: f.y, w: 20, h: 100, hp: 100 });
    if (risk === '残血') f.hp = 10;
    if (risk === '圈外') b.me.x = CENTER.x + b.radius + 50;
    if (risk === '体力') f.energy = 5;
    if (risk === '冷却') f.cd[0] = 2;
    f.cd[1] = f.cd[2] = 2;
    b.step(1 / 60);
    assert.ok(f.mx < 0 && f.x < CENTER.x + b.radius, risk);
  }
});
