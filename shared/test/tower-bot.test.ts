import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, distance, towerRange } from '../battle.ts';
import { basicRange } from '../powers.ts';
import { guardOrder, withdraw } from '../tower-bot.ts';
import { checkpoint, restore, canonical, logicalState } from '../simulation/state.ts';

function setup(level = 3) {
  const b = new Battle(0, level, undefined, null, { mode: 'tower', size: 3, seed: 77 });
  b.time = 40;
  b.blocks = [];
  b.brush = [];
  b.camps = [];
  b.items = [];
  const [enemy, f, other, ally, , far] = b.fighters;
  const tower = b.front(f.team, 1)!;
  const dest = b.front(enemy.team, 1)!;
  for (const v of b.fighters)
    Object.assign(v, { ghost: 0, nextSkill: 999, think: 0, x: b.core(v.team).x, y: tower.y });
  return { b, f, enemy, other, ally, far, tower, dest };
}
test('己方塔受击时取消打野并实际回身，敌方隐身仅报警不锁人', () => {
  const { b, f, tower, enemy } = setup();
  Object.assign(f, { x: tower.x - 1210, nextRotate: 100, farm: { hp: 100, x: 800, y: tower.y } });
  Object.assign(enemy, { x: tower.x - 145, invis: 3 });
  assert.equal(guardOrder(b, f), undefined);
  b.damageUnit(tower, 20, enemy);
  const alarm = guardOrder(b, f);
  assert.equal(alarm?.tower, tower);
  assert.equal(alarm?.threats.length, 0);
  b.teamAI(f);
  assert.ok(f.mx > 0 && f.sprint);
  assert.equal(f.farm, null);
  b.time += 3;
  assert.equal(guardOrder(b, f), undefined);
});
test('两路遇袭分人处理，真人已守一路时不重复增援，核心告急全员回救', () => {
  const { b, f, tower, ally, enemy, other, far } = setup();
  const side = b.front(f.team, 0)!;
  Object.assign(f, { x: tower.x + 50 });
  Object.assign(ally, { x: side.x + 60, y: side.y });
  Object.assign(enemy, { x: tower.x - 100 });
  Object.assign(other, { x: side.x - 110, y: side.y });
  assert.equal(guardOrder(b, f)?.tower, tower);
  assert.equal(guardOrder(b, ally)?.tower, side);
  assert.equal(guardOrder(b, far), undefined);
  ally.human = true;
  assert.equal(guardOrder(b, far), undefined);
  for (const t of b.towers) if (t.team === f.team && t.lane === 2) t.hp = 0;
  const home = b.core(f.team);
  b.damageUnit(home, 10, other);
  for (const v of [f, far]) assert.equal(guardOrder(b, v)?.tower, home);
});
test('塔下先清兵，敌方射手站在塔外拆塔也会反击', () => {
  const { b, f, tower, enemy } = setup();
  Object.assign(f, { p: 22, x: tower.x + 15 });
  const m = { x: tower.x - 110, y: tower.y, hp: 35, minion: true, team: enemy.team };
  b.minions.push(m);
  b.teamAI(f);
  assert.equal(f.aim, m);
  Object.assign(enemy, { x: tower.x - 490, p: 13 });
  b.damageUnit(tower, 10, enemy);
  f.nextPlan = 0;
  b.teamAI(f);
  assert.equal(f.aim, enemy);
  assert.equal(f.focus, enemy.id);
});
for (const p of [13, 22])
  test('射手 ' + p + ' 以实际普攻射程在塔外无兵拆塔，近战贴身时拉开', () => {
    const { b, f, dest, enemy } = setup();
    const reach = basicRange(p);
    Object.assign(f, { p, x: dest.x + reach - 18, botLane: 1, nextRotate: 100 });
    const goal = b.towerGoal(f, null);
    assert.equal(f.aim, dest);
    assert.ok(distance(goal, dest) > towerRange && distance(goal, dest) <= reach);
    assert.ok(distance(goal, dest) > reach - 60);
    Object.assign(enemy, { x: f.x - 110 });
    b.teamAI(f);
    assert.ok(f.mx > 0);
  });
test('深推残血先脱战再攻击，不拿危险方向的血包，恢复后归队', () => {
  const { b, f, tower, enemy } = setup();
  Object.assign(f, {
    x: tower.x - 1440,
    hp: f.max * 0.19,
    lastHurt: b.time,
    farm: { x: 900, y: 900 },
    nextPlan: 80,
  });
  Object.assign(enemy, { x: f.x - 90 });
  const before = f.x;
  b.step(1 / 60);
  assert.equal(f.retreat, true);
  assert.ok(f.x > before && f.mx > 0);
  assert.equal(f.farm, null);
  assert.ok(f.sprint);
  Object.assign(f, { x: tower.x + 75, hp: f.max, lastHurt: -20 });
  assert.equal(withdraw(b, f), false);
  assert.equal(f.retreat, false);
});
test('扛塔失去兵线会脱离，受集火提前撤退，单次擦伤不放弃兵线', () => {
  const { b, f, dest, enemy, other } = setup();
  Object.assign(f, { x: dest.x + towerRange - 50, p: 1 });
  const m = { x: dest.x + 100, y: dest.y, team: f.team, hp: 20 };
  b.minions.push(m);
  assert.equal(withdraw(b, f), false);
  m.hp = 0;
  assert.ok(withdraw(b, f) && f.mx > 0);
  Object.assign(f, { x: dest.x + 540, hp: f.max * 0.8, lastHurt: b.time });
  enemy.x = f.x - 100;
  assert.equal(withdraw(b, f), false);
  other.x = f.x - 140;
  assert.ok(withdraw(b, f) && f.mx > 0);
});
test('撤退途中恢复检查点与持续对局保持一致', () => {
  const { b, f, tower, enemy } = setup();
  Object.assign(f, { x: tower.x - 810, hp: f.max * 0.18, lastHurt: b.time });
  b.damageUnit(tower, 12, enemy);
  b.step(1 / 60);
  const copy = restore(checkpoint(b));
  for (let i = 0; i < 90; i++) {
    b.step(1 / 60);
    copy.step(1 / 60);
  }
  assert.equal(canonical(logicalState(b)), canonical(logicalState(copy)));
});
