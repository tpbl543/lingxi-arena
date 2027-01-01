import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, CENTER, angle, distance } from '../battle.ts';
import { boltRadius } from '../ballistics.ts';
import { fieldRisk, inCombatView, incomingShot } from '../combat-movement.ts';
import { split, UDON } from '../doubles.ts';
import { teammateFocus } from '../objective-ai.ts';
import type { Mode } from '../protocol.ts';
import { visibleFrame } from '../visibility.ts';
import { lowerOrigin, walkRadius } from '../world.ts';

const dt = 1 / 60;
function arena(mode: Mode, level = 1) {
  const b = new Battle(0, level, undefined, null, { mode, seed: 417, size: 3 });
  b.blocks = [];
  b.brush = [];
  b.items = [];
  if (b.bomb) b.bomb.owner = null;
  for (const f of b.fighters)
    Object.assign(f, CENTER, { ghost: 0, dead: f.id > 3, human: false, p: 0 });
  return b;
}

test('选敌和分席视图共用边缘相机与队友视野，阵亡队友不提供视野', () => {
  const b = arena('bomb');
  const [ally, foe, f, other] = b.fighters;
  other.dead = ally.dead = true;
  f.x = 35;
  for (const x of [1200, 1340, 1341]) {
    foe.x = x;
    assert.equal(inCombatView(b, f, foe), x <= 1340);
    assert.equal(visibleFrame(b, b.time, f.id).people[foe.id][0] != null, x <= 1340);
  }
  assert.equal(b.chooseFoe(f), undefined);
  assert.equal(f.focus, undefined);
  ally.dead = false;
  assert.equal(b.chooseFoe(f), foe);
  foe.invis = 1;
  assert.equal(b.chooseFoe(f), undefined);
  foe.invis = 0;
  ally.dead = true;
  assert.equal(b.chooseFoe(f), undefined);
  f.x += lowerOrigin;
  assert.equal(inCombatView(b, f, foe), false);
  foe.x = f.x + 200;
  assert.ok(inCombatView(b, f, foe));
});

test('普通以上复核队友集火的射线、烟雾与反射，近战仍可打反射者', () => {
  for (const level of [1, 2, 3]) {
    const b = arena('bomb', level);
    const [ally, near, f, foe] = b.fighters;
    near.y += 145;
    foe.x += 225;
    ally.y += 200;
    ally.focus = foe.id;
    assert.equal(b.chooseFoe(f), foe);
    b.clouds.push({ x: f.x + 110, y: f.y + 100, r: 40 });
    assert.equal(teammateFocus(b, f, foe, 450), false);
    assert.equal(b.chooseFoe(f), near);
    b.clouds = [];
    foe.counter = 1;
    assert.equal(b.chooseFoe(f), near);
    f.p = 21;
    foe.x = f.x + 100;
    assert.equal(b.chooseFoe(f), foe);
    f.p = 0;
    foe.counter = 0;
    foe.action = 1;
    b.blocks.push({ x: f.x + 50, y: f.y + 15, w: 12, h: 20, hp: 100 });
    assert.ok(b.clearLine(f, foe));
    assert.equal(b.chooseFoe(f), near);
    b.blocks[0].hp = 0;
    assert.equal(b.chooseFoe(f), foe);
  }
});

test('只见分身时无法推断隐藏本体持包，金币和迁城识别可见携带者', () => {
  const b = arena('bomb');
  const [f, owner] = b.fighters;
  Object.assign(owner, { p: UDON, x: f.x + 195 });
  split(b, owner, 0, f);
  const [copy] = b.doubles;
  b.bomb.owner = owner.id;
  assert.ok(b.priorityCarrier(f, copy));
  owner.invis = 1;
  assert.ok(b.targets(f).includes(copy));
  assert.equal(b.priorityCarrier(f, copy), false);
  for (const mode of ['gift', 'city'] as const) {
    const game = arena(mode);
    const [f, near, , carrier] = game.fighters;
    near.x += 150;
    carrier.x += 185;
    assert.equal(game.chooseFoe(f), near);
    if (game.gifts) game.gifts.bags[carrier.id] = 5;
    if (game.city) game.city.towers[0].carrier = carrier.id;
    assert.equal(game.chooseFoe(f), carrier);
  }
});

test('预判按难度、弹速与前摇调整，受控目标不漂移，碰墙保留可达的提前量', () => {
  let previous = -1;
  for (const level of [4, 0, 1, 2, 3]) {
    const b = arena('duel', level);
    const [f, v] = b.fighters;
    Object.assign(v, { x: f.x + 250, vy: 195 });
    const lead = b.intercept(f, v).y - v.y;
    assert.ok(lead > previous);
    previous = lead;
    if (!b.strategy) continue;
    f.gear[19] = 1;
    assert.ok(b.intercept(f, v).y - v.y < lead);
    assert.ok(b.intercept(f, v, 820, 0.55).y - v.y > lead);
    assert.ok(b.intercept(f, v, Infinity, 0.55).y > v.y);
    v.stun = 0.85;
    assert.equal(b.intercept(f, v).y, v.y);
    v.stun = 0;
    b.blocks.push({ x: v.x, y: v.y + 77, w: 45, h: 20, hp: 10 });
    assert.equal(b.intercept(f, v).y, v.y + 67 - walkRadius);
    Object.assign(b.blocks[0], { x: f.x + 180, y: v.y + 47 });
    const p = b.intercept(f, v);
    assert.ok(p.y > v.y && p.y < v.y + lead);
    assert.ok(b.clearLine(f, p, boltRadius));
  }
});

// 真实弹道平飞 16 步后，第一发距角色 181，第二发封锁向上走的路线。
function crossfire(mode: Mode, pair = true) {
  const b = arena(mode);
  const [f, enemy] = b.fighters;
  Object.assign(enemy, { x: f.x - 351, p: 22 });
  b.shoot(enemy, 0);
  if (pair) {
    enemy.y -= 53;
    b.shoot(enemy, 0);
  }
  assert.equal(incomingShot(b, f), undefined);
  for (let i = 0; i < 16; i++) {
    b.time += dt;
    b.moveShots(dt);
  }
  return { b, f, enemy, goal: { x: f.x, y: f.y - 200 } };
}

test('普通 AI 躲开两条交错弹道，沿安全侧横移后 60 Hz 实际无伤', t => {
  const { b, f, goal } = crossfire('duel');
  t.mock.method(b.rng, 'next', () => 0);
  assert.equal(incomingShot(b, f)?.shot, b.shots[0]);
  const p = b.evade(f, goal);
  assert.ok(p && p.y > f.y);
  assert.equal(f.dash, 0);
  f.mx = Math.cos(angle(f, p)) * b.combatAI.pace;
  f.my = Math.sin(angle(f, p)) * b.combatAI.pace;
  for (let i = 0; i < 27; i++) {
    b.walk(f, dt);
    b.moveShots(dt);
  }
  assert.equal(f.hp, f.max);
});

test('保留读条，停电与墙后不读来弹，自身反射能接住时不重复闪避', () => {
  const { b, f, goal } = crossfire('spy', false);
  const [shot] = b.shots;
  assert.ok(incomingShot(b, f));
  f.action = 1;
  assert.equal(b.evade(f, goal), null);
  assert.equal(f.nextEvade, undefined);
  f.action = 0;
  b.caseFile!.black = b.time + 1;
  shot.x = f.x - 201;
  assert.equal(incomingShot(b, f), undefined);
  shot.x += 1;
  assert.ok(incomingShot(b, f));
  b.blocks.push({ x: f.x - 110, y: f.y + 15, w: 20, h: 20, hp: 10 });
  assert.ok(b.clearLine(shot, f));
  assert.equal(incomingShot(b, f), undefined);
  b.blocks = [];
  f.counter = 1;
  assert.equal(incomingShot(b, f), undefined);
  f.counter = 0;
  shot.life = 0.1;
  assert.equal(incomingShot(b, f), undefined);
  shot.life = 180 / shot.vx;
  assert.equal(incomingShot(b, f)?.time, shot.life);
});

test('侧移不进敌塔、炮台和火区，两侧贴墙优先走可达的短步', t => {
  for (const mode of ['tower', 'bomb', 'duel'] as const) {
    const { b, f, enemy, goal } = crossfire(mode, false);
    t.mock.method(b.rng, 'next', () => 0);
    if (mode === 'tower') {
      b.towers = [{ x: f.x, y: f.y - 380, r: 30, hp: 100, max: 100, lane: 0, core: false, team: enemy.team, reload: 0 }];
    } else if (mode === 'bomb') {
      b.zone(enemy, { x: f.x, y: f.y - 370 }, 28, 5, 'turret', 0);
      assert.ok(fieldRisk(b, f, goal) > 1);
    } else {
      b.zone(enemy, { x: f.x, y: f.y - 88 }, 54, 1, 'fire', 10);
      for (const side of [-1, 1]) b.blocks.push({ x: f.x, y: f.y + 95 * side, w: 360, h: 20, hp: 100 });
    }
    const p = b.evade(f, goal);
    assert.ok(p && p.y > f.y, mode);
    assert.equal(fieldRisk(b, f, p), 0);
    assert.ok(b.clearLine(f, p, walkRadius));
    if (mode === 'duel') assert.ok(distance(f, p) < 100);
  }
});
