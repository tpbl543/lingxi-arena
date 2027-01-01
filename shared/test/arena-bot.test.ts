import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, CENTER, distance } from '../battle.ts';
import { boltRadius, turretReach } from '../ballistics.ts';
import { basicRange, POWERS } from '../powers.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';

const dt = 1 / 60;
const at = (x: number, y = 0) => ({ x: CENTER.x + x, y: CENTER.y + y });
function arena(mode: 'solo' | 'duel', level = 1) {
  const b = new Battle(0, level, undefined, null, { mode, online: true, seed: 445 });
  b.items = [];
  b.blocks = [];
  b.brush = [];
  const [v, f] = b.fighters;
  for (const other of b.fighters.slice(2)) other.dead = true;
  Object.assign(v, at(200));
  Object.assign(f, CENTER, { p: 0, direction: 1, think: 0, nextShot: 100, nextSkill: 100 });
  return { b, f, v };
}

for (const mode of ['duel', 'solo'] as const) {
  test(mode + ' 普通及以上全角色按普攻距离贴近或拉开', () => {
    for (const level of [1, 2, 3]) {
      for (const p of POWERS.keys()) {
        const { b, f, v } = arena(mode, level);
        f.p = p;
        Object.assign(v, at(basicRange(p) + 55));
        b.decide(f, dt);
        assert.ok(f.mx > 0 && !f.shooting, POWERS[p].name);
        Object.assign(v, at(basicRange(p) * 0.4));
        f.think = 0;
        b.decide(f, dt);
        assert.ok(f.mx < 0 && f.shooting, POWERS[p].name);
      }
    }
  });

  test(mode + ' 急于回圈时放弃外侧追击，脱离圈边后不会连续反向', () => {
    const { b, f, v } = arena(mode, 3);
    b.radius = 450;
    Object.assign(f, at(445), { p: 22 });
    Object.assign(v, at(225));
    b.decide(f, dt);
    assert.ok(f.mx < 0 && f.sprint);
    let turns = 0;
    for (let i = 0; i < 120; i++) {
      const { mx, my } = f;
      b.time += dt;
      b.decide(f, dt);
      b.walk(f, dt);
      if (mx * f.mx + my * f.my < -0.25) turns++;
      assert.ok(distance(f, CENTER) < b.radius);
    }
    assert.ok(turns <= 1);
  });

  test(mode + ' 近处被火场和墙角封住时换边，离开后不立刻走回去', () => {
    const { b, f, v } = arena(mode);
    b.blocks.push({ ...at(0, -38), w: 120, h: 36, hp: 200 });
    b.zone(v, at(0, 100), 100, 3, 'fire', 10);
    b.decide(f, dt);
    assert.ok(Math.abs(f.mx) > Math.abs(f.my));
    for (let i = 0; i < 36; i++) b.step(dt);
    assert.ok(distance(f, b.fields[0]) > 110);
  });
}

test('单挑残血借墙等待，离开掩体才继续射击', () => {
  const { b, f, v } = arena('duel');
  b.blocks.push({ ...at(30, 83), w: 16, h: 146, hp: 200 });
  Object.assign(f, { direction: -1, lastHurt: 0, hp: 34 });
  assert.ok(b.clearLine(f, v, boltRadius));
  for (let i = 0; i < 24; i++) b.step(dt);
  assert.ok(!b.clearLine(f, v, boltRadius));
  assert.equal(f.shooting, false);
  assert.equal(b.blocks[0].hp, 200);
});

test('乱斗不穿过交叉火力追击，也不读取隐身对手', () => {
  for (const invis of [0, 3]) {
    const { b, f, v } = arena('solo');
    f.p = 21;
    Object.assign(v, at(185));
    Object.assign(b.fighters[2], at(160, 130), { dead: false, invis, p: 0 });
    b.decide(f, dt);
    if (invis) assert.ok(f.mx > 0);
    else assert.ok(f.mx < 0);
  }
});

test('乱斗只走向安全、有用、来得及捡的补给，附近没有敌人也能拾取', () => {
  for (const obstacle of ['enemy', 'field', 'storm', 'none']) {
    const { b, f, v } = arena('solo');
    Object.assign(f, { hp: f.max - 70 });
    b.drop(at(75), 'hp');
    b.drop(at(0, 120), 'hp');
    b.drop(at(-52), 'energy');
    Object.assign(v, at(obstacle === 'enemy' ? 146 : 850));
    if (obstacle === 'field') b.zone(v, at(96), 40, 3, 'fire', 10);
    if (obstacle === 'storm') {
      b.radius = 140;
      b.items[0].x += 70;
      b.items[1].y -= 30;
    }
    b.decide(f, dt);
    if (obstacle === 'none') assert.ok(f.mx > 0);
    else assert.ok(f.my > 0);
    assert.equal(f.shooting, obstacle === 'enemy');
    for (let i = 0; i < 60; i++) b.step(dt);
    assert.ok(f.hp > f.max - 70);
  }
});

test('乱斗狭道被炮台封住时不来回冲进射界，炮台消失后继续追击', () => {
  const { b, f, v } = arena('solo', 2);
  Object.assign(v, at(550));
  for (const side of [-1, 1]) b.blocks.push({ ...at(0, 50 * side), w: 220, h: 54, hp: 200, flash: 0 });
  const turret = b.zone(v, at(turretReach + 14), 28, 1, 'turret', 0);
  for (let i = 0; i < 58; i++) {
    b.step(dt);
    assert.ok(distance(f, turret) >= turretReach);
    assert.ok(f.mx >= 0);
  }
  for (let i = 0; i < 45; i++) b.step(dt);
  assert.ok(distance(f, turret) < turretReach);
});

test('乱斗未发现敌人时绕墙回圈，到达后停步，途中的检查点可复现', () => {
  const { b, f, v } = arena('solo', 2);
  Object.assign(f, at(370));
  Object.assign(v, at(-1500));
  b.blocks.push({ ...at(210), w: 80, h: 270, hp: 200, flash: 0 });
  b.step(dt);
  assert.ok(f.route);
  const replay = restore(checkpoint(b));
  for (let i = 0; i < 300; i++) {
    b.step(dt);
    replay.step(dt);
  }
  assert.equal(canonical(logicalState(b)), canonical(logicalState(replay)));
  assert.ok(distance(f, CENTER) < 1);
  assert.equal(Math.hypot(f.mx, f.my), 0);
  assert.equal(f.sprint, false);
});
