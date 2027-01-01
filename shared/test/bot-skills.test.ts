import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, CENTER, distance } from '../battle.ts';
import { marked } from '../beasts.ts';
import { tryCombatSkill, tryRecoverSkill, trySiegeSkill, useCombatSkills } from '../bot-combat.ts';
import { CAST, CHARLOTTE, MIRROR, POWERS } from '../powers.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';
import { createGame } from '../simulation/kernel.ts';
import { setup } from './scenario.ts';

function scene(p: number, range = 130, level = 1) {
  const b = new Battle(2, level, undefined, CAST, { mode: 'duel', online: true, seed: 23 });
  b.blocks = [];
  b.brush = [];
  const [v, f] = b.fighters;
  Object.assign(f, CENTER, { p, think: 0 });
  Object.assign(v, CENTER, { x: f.x + range });
  return { b, f, v };
}

test('普通、困难和极限的 25 名角色均从实际战斗决策选出一招，沿用原本体力和冷却', () => {
  for (const level of [1, 2, 3]) for (const { p, alias } of CAST) {
    const { b, f } = scene(p, 130, level);
    b.decide(f, 1 / 60);
    const i = f.cd.findIndex(t => t > 0);
    assert.ok(i >= 0, alias);
    assert.equal(f.cd.filter(Boolean).length, 1, alias);
    assert.equal(f.energy, 100 - POWERS[p].skills[i][2], alias);
    assert.equal(f.cd[i], POWERS[p].skills[i][3], alias);
    assert.ok(!f.over && f.nextSkill > b.time, alias);
  }
  for (const level of [4, 0]) {
    const { b, f, v } = scene(0, 120, level);
    assert.equal(useCombatSkills(b, f, v), false);
  }
});

test('各角色三招都有可施放场景，按冷却跳过其他技能', () => {
  for (const { p, alias } of CAST) for (const slot of [0, 1, 2]) {
    const { b, f, v } = scene(p, p === 9 && slot === 1 ? 210 : 130);
    f.cd = [3, 3, 3];
    f.cd[slot] = 0;
    f.hp = f.max - 52;
    v.hp = v.max * 0.3;
    if (p === 22 && slot === 2) v.root = 1;
    f.history.push({ ...CENTER, hp: f.max, time: 0 });
    if (p === 14) b.items.push({ ...CENTER, x: f.x - 180, kind: 'hp' });
    if (p === 6 || p === 9 || p === 10) {
      b.shoot(v, Math.PI);
      b.time = 0.3;
    }
    const name = alias + POWERS[p].skills[slot][0];
    assert.equal(useCombatSkills(b, f, v), true, name);
    assert.equal(f.cd[slot], POWERS[p].skills[slot][3], name);
    assert.equal(f.energy, 100 - POWERS[p].skills[slot][2], name);
  }
});

test('低体力不触发过载；觉醒可重置已用的技能，折扣后按实际消耗出招', () => {
  const { b, f, v } = scene(0);
  f.energy = 1;
  assert.equal(useCombatSkills(b, f, v), false);
  assert.equal(f.over, 0);
  Object.assign(f, { energy: 13, awake: 1 });
  assert.ok(useCombatSkills(b, f, v));
  assert.equal(f.energy, 0);
  Object.assign(f, { charge: 100, over: 2, awake: 0, cd: [3, 3, 3], nextSkill: 0 });
  assert.ok(useCombatSkills(b, f, v));
  assert.equal(f.charge, 0);
  assert.equal(f.over, 0);
  assert.ok(f.awake && f.cd[0] > 0);
});

test('受伤时回春，安全历史点才回溯，交互期间不中断去施法', () => {
  const { b, f, v } = scene(3);
  assert.equal(tryRecoverSkill(b, f), false);
  f.hp -= 50;
  f.interact = true;
  assert.equal(tryRecoverSkill(b, f), false);
  f.interact = false;
  v.invis = 4;
  b.decide(f, 1 / 60);
  assert.equal(f.hp, f.max - 12);
  Object.assign(f, { p: 16, hp: f.max - 80, nextSkill: 0 });
  assert.equal(tryRecoverSkill(b, f), false);
  f.history.push({ x: CENTER.x + b.radius + 50, y: CENTER.y, hp: f.max, time: 0 });
  assert.equal(tryRecoverSkill(b, f), false);
  f.history[0].x = CENTER.x - 90;
  assert.ok(tryRecoverSkill(b, f));
  assert.equal(f.x, CENTER.x - 90);
  assert.ok(f.hp > f.max - 80);
});

test('吞噬与反射等待可反应的来弹，返还消耗储量；念动可将来弹转为己方', () => {
  for (const p of [6, 10, 18]) {
    const { b, f, v } = scene(p, 270);
    f.cd = p === 10 ? [3, 0, 3] : [0, 3, 3];
    b.shoot(v, Math.PI);
    assert.equal(useCombatSkills(b, f, v), false);
    for (let tick = 0; tick < 16; tick++) {
      b.time += 1 / 60;
      b.moveShots(1 / 60);
    }
    assert.ok(useCombatSkills(b, f, v));
    if (p === 10) assert.ok(f.counter);
    if (p === 18) assert.equal(b.shots[0].f, f);
    if (p === 6) {
      assert.ok(f.absorb);
      for (let tick = 0; tick < 8; tick++) b.moveShots(1 / 60);
      assert.equal(f.stock, 1);
      Object.assign(f, { nextSkill: 0, cd: [2, 0, 2] });
      v.x = f.x + 90;
      assert.ok(useCombatSkills(b, f, v));
      assert.equal(f.stock, 0);
      assert.equal(b.shots.filter(s => s.type === 'return').length, 4);
    }
  }
});

test('控场打断前摇，植物先定身再铺荆棘，近战保留贴山靠收尾', () => {
  const { b, f, v } = scene(0);
  assert.ok(b.cast(v, 2, f));
  assert.ok(useCombatSkills(b, f, v));
  assert.equal(v.windup, null);
  assert.ok(f.cd[1]);
  const plant = scene(3, 230);
  assert.ok(useCombatSkills(plant.b, plant.f, plant.v));
  assert.equal(plant.b.shots[0].type, 'seed');
  for (let i = 0; i < 34; i++) plant.b.step(1 / 60);
  assert.ok(plant.v.root);
  plant.f.nextSkill = 0;
  if (!plant.f.windup) assert.ok(useCombatSkills(plant.b, plant.f, plant.v));
  assert.equal(plant.f.windup?.power, 3);
  const melee = scene(21);
  melee.v.hp *= 0.35;
  assert.ok(useCombatSkills(melee.b, melee.f, melee.v));
  assert.equal(melee.f.windup?.power, 21);
});

test('狙击计入前摇与飞行时间，隔墙、不可见、反弹中不浪费箭矢', () => {
  const { b, f, v } = scene(22, 320);
  f.cd = [2, 2, 0];
  v.vy = 135;
  v.invis = 3;
  assert.equal(useCombatSkills(b, f, v), false);
  v.invis = 0;
  v.counter = 2;
  assert.equal(useCombatSkills(b, f, v), false);
  v.counter = 0;
  b.blocks.push({ x: f.x + 80, y: f.y, w: 24, h: 220, hp: 80 });
  assert.equal(useCombatSkills(b, f, v), false);
  b.blocks = [];
  assert.ok(useCombatSkills(b, f, v));
  assert.ok(f.windup!.aim.y > v.y + 80);
});

test('卧底中自动锁定会误选其他人时保留技能，不因隐身路人的位置改变决定', () => {
  const b = createGame(setup('spy', true), 12);
  b.blocks = b.brush = [];
  for (const o of b.fighters) Object.assign(o, { x: 600, y: 600 });
  const [f, v, bystander] = b.fighters;
  Object.assign(f, CENTER, { p: 22, cd: [0, 0, 3], human: false });
  Object.assign(v, CENTER, { x: f.x + 320 });
  Object.assign(bystander, CENTER, { y: f.y + 180 });
  assert.equal(tryCombatSkill(b, f, v, v), false);
  assert.equal(f.energy, 100);
  bystander.invis = 2;
  assert.ok(tryCombatSkill(b, f, v, v));
  assert.equal(b.shots[0].vy, 0);
  assert.ok(b.shots[0].vx > 0);
});

test('灵响对残血目标优先用错位收尾，不用无伤的移形抢先换位', () => {
  const { b, f, v } = scene(14, 200);
  v.hp = 1;
  assert.ok(useCombatSkills(b, f, v));
  assert.equal(f.windup?.power, 14);
  assert.equal(f.cd[0], 0);
});

test('镜花水月可向队友借回春，向敌人借移形，持件时不换位', () => {
  const b = createGame(setup('gift', true), 14);
  const [f, v, ally] = b.fighters;
  for (const o of b.fighters) Object.assign(o, { x: 800, y: 800, ghost: 0 });
  b.blocks = b.brush = [];
  Object.assign(f, CENTER, { p: MIRROR, hp: 35, human: false });
  Object.assign(ally, CENTER, { p: 3, y: f.y + 100 });
  Object.assign(v, CENTER, { p: 14, x: f.x + 170 });
  assert.ok(useCombatSkills(b, f, v));
  assert.equal(f.hp, 73);
  assert.equal(ally.energy, 100);
  f.nextSkill = 0;
  b.gifts!.bags[f.id] = 1;
  f.cd = [0, 3, 3];
  assert.equal(useCombatSkills(b, f, v), false);
  assert.equal(f.x, CENTER.x);
  b.gifts!.bags[f.id] = 0;
  const hp = v.hp;
  assert.ok(useCombatSkills(b, f, v));
  assert.equal(f.x, CENTER.x + 170);
  assert.equal(v.x, CENTER.x);
  assert.equal(v.slow, 1);
  assert.equal(v.hp, hp);
});

test('夏萝可先标记再召唤，狼王受伤后发动冲锋；检查点恢复能复现后续连招', () => {
  const { b, f, v } = scene(CHARLOTTE, 210);
  assert.ok(useCombatSkills(b, f, v));
  assert.ok(marked(b, v.id, f.team));
  assert.equal(useCombatSkills(b, f, v), false);
  b.time = f.nextSkill;
  assert.ok(useCombatSkills(b, f, v));
  const wolf = b.beasts[0];
  assert.equal(wolf.hp, 38);
  wolf.hp -= 18;
  b.time = f.nextSkill;
  assert.ok(useCombatSkills(b, f, v));
  assert.equal(f.windup?.power, CHARLOTTE);
  const restored = restore(checkpoint(b));
  for (const game of [b, restored]) for (let i = 0; i < 37; i++) game.step(1 / 60);
  assert.equal(wolf.hp, wolf.max);
  assert.ok(wolf.frenzy);
  assert.equal(canonical(logicalState(b)), canonical(logicalState(restored)));
});

test('亡命快递和卧底按玩法交给的可见目标施法，推塔不向危险落点冲拳', () => {
  for (const mode of ['spy', 'freight'] as const) {
    const b = createGame(setup(mode, true), 206);
    const f = b.fighters[0], foe = b.fighters.find(v => v.team !== f.team)!;
    b.blocks = b.brush = [];
    Object.assign(f, CENTER, { p: 17, human: false });
    Object.assign(foe, CENTER, { x: f.x + 180, ghost: 0 });
    assert.ok(tryCombatSkill(b, f, foe, foe));
    assert.ok(foe.root);
    assert.equal(tryCombatSkill(b, f, foe, foe), false);
  }
  const b = createGame(setup('tower', true), 17);
  const f = b.fighters[0];
  const tower = b.towers.find(t => t.team !== f.team && !t.core)!;
  b.blocks = [];
  for (const v of b.fighters) Object.assign(v, { x: 500, y: 500 });
  Object.assign(f, { p: 4, x: tower.x - 460, y: tower.y, human: false });
  const unit = { x: f.x + 170, y: f.y, hp: 100, team: tower.team, minion: true };
  assert.equal(trySiegeSkill(b, f, unit), false);
  assert.equal(distance(f, tower), 460);
  f.p = 0;
  assert.ok(trySiegeSkill(b, f, unit));
  assert.equal(b.fields[0].type, 'heavy');
});
