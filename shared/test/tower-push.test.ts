import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, distance, towerFire, towerRange, type Point } from '../battle.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';
import { avoidTower, coverTime, guardOrder, withdraw } from '../tower-bot.ts';

function setup(level = 1, size = 3, rotation = 0) {
  const b = new Battle(0, level, undefined, null, { mode: 'tower', size, rotation, seed: 77 });
  b.time = 40;
  b.blocks = [];
  b.brush = [];
  b.camps = [];
  b.items = [];
  const [enemy, f, other, ally, , far] = b.fighters;
  const tower = b.front(f.team, 1)!;
  const target = b.front(enemy.team, 1)!;
  const sign = f.team ? 1 : -1;
  for (const v of b.fighters)
    Object.assign(v, { x: b.core(v.team).x, y: tower.y, nextSkill: 999, think: 0, ghost: 0 });
  const wave = (point: Point, team: number, hp = 75) => {
    const soldier = {
      x: point.x, y: point.y, team, hp, max: hp, dmg: 1, lane: 1, minion: true, r: 15, reload: 0, spread: 0,
    };
    b.minions.push(soldier);
    return soldier;
  };
  return { b, f, ally, far, enemy, other, tower, target, sign, wave };
}

test('普通以上随真人压塔，保留边线人手；入门和新手沿用原分路', () => {
  for (const rotation of [0, 1]) for (const level of [4, 0, 1, 2, 3]) {
    const { b, f, ally, target, sign } = setup(level, 5, rotation);
    Object.assign(f, { x: target.x + sign * 540, human: true });
    Object.assign(ally, { x: f.x + sign * 60, farm: { x: f.x, y: f.y, hp: 60 } });
    const bots = b.fighters.filter(a => a.team === f.team && !a.human);
    for (const a of bots) b.towerGoal(a, null);
    const group = bots.filter(a => a.botLane === 1);
    if (!b.strategy) {
      assert.deepEqual(bots.map(a => a.botLane), [0, 2, 0, 2]);
      continue;
    }
    assert.equal(group.length, level === 1 ? 1 : 2);
    assert.ok(group.includes(ally));
    assert.equal(ally.farm, null);
    assert.notEqual(b.towerGoal(ally, null).y, f.y);
  }
});

test('兵线到塔前中断打野，优先帮前排兵清线', () => {
  const { b, f, target, wave, enemy } = setup();
  Object.assign(f, { x: target.x + 700, p: 1, botLane: 1, nextRotate: 90 });
  f.farm = { x: f.x + 70, y: f.y, hp: 50 };
  wave({ x: f.x - 200, y: f.y }, f.team);
  wave({ x: f.x + 65, y: f.y }, enemy.team);
  const front = wave({ x: f.x - 225, y: f.y }, enemy.team);
  b.towerGoal(f, null, null);
  assert.equal(f.farm, null);
  assert.equal(f.aim, front);
});

test('按塔装填和友军兵血量决定进退，拦不住下一轮火力的残兵不带近战越塔', () => {
  for (const rotation of [0, 1]) {
    const { b, f, target, sign, wave } = setup(2, 3, rotation);
    Object.assign(f, { p: 21, x: target.x + sign * (towerRange + 55), botLane: 1, nextRotate: 90 });
    const m = wave({ x: target.x + sign * 130, y: target.y }, f.team, 1);
    assert.equal(coverTime(b, target), towerFire.interval);
    assert.ok(distance(b.towerGoal(f, null), target) > towerRange);
    m.hp = m.max = 225;
    target.reload = 0.5;
    assert.equal(coverTime(b, target), 0.5 + 6 * towerFire.interval);
    assert.ok(distance(b.towerGoal(f, null), target) < towerRange);
    f.x = target.x + sign * 110;
    assert.equal(withdraw(b, f), false);
    m.hp = 1;
    target.reload = 0;
    assert.ok(withdraw(b, f));
    assert.ok(sign * f.mx > 0);
  }
});

test('压塔时接应真人集火，失去视野或超过协作窗口后重新攻塔', () => {
  const { b, f, target, ally, enemy } = setup();
  Object.assign(f, { p: 22, x: target.x + 520, botLane: 1, nextRotate: 90 });
  Object.assign(ally, { human: true, x: f.x + 40 });
  enemy.x = f.x - 385;
  enemy.contributors[ally.id] = b.time;
  b.towerGoal(f, enemy);
  assert.equal(f.focus, enemy.id);
  assert.equal(f.aim, enemy);
  enemy.invis = 3;
  b.towerGoal(f, enemy);
  assert.equal(f.aim, target);
  enemy.invis = 0;
  b.time += 1.1;
  b.towerGoal(f, enemy);
  assert.equal(f.aim, target);
});

test('队友视野外的敌兵不触发回防，有视野时在兵线进塔前接应', () => {
  const { b, f, enemy, tower, wave } = setup();
  const m = wave({ x: tower.x - 105, y: tower.y }, enemy.team);
  assert.equal(guardOrder(b, f), undefined);
  m.x = tower.x - towerRange - 45;
  f.x = tower.x + 30;
  assert.equal(guardOrder(b, f)?.wave[0], m);
  b.brush.push({ x: m.x, y: m.y, r: 125 });
  assert.equal(guardOrder(b, f), undefined);
});

test('核心只有小兵时派一人清线，敌方英雄加入时全员回救', () => {
  const { b, f, enemy, wave } = setup();
  const home = b.core(f.team);
  for (const t of b.towers) if (t.team === f.team && t.lane === 1) t.hp = 0;
  wave({ x: home.x - 250, y: home.y }, enemy.team);
  const defenders = () => b.fighters.filter(a => a.team === f.team && guardOrder(b, a)?.tower === home);
  assert.equal(defenders().length, 1);
  enemy.x = home.x - 225;
  assert.equal(defenders().length, 3);
});

test('转线绕开无兵敌塔，遇到危险地面时改走另一侧', () => {
  const { b, f, enemy, target } = setup();
  f.x = target.x + towerRange + 55;
  const goal = { x: target.x - 560, y: f.y };
  const first = avoidTower(b, f, goal);
  assert.notEqual(first.y, f.y);
  assert.ok(distance(first, target) > towerRange);
  b.fields.push({ ...first, f: enemy, r: 80, life: 2 });
  const second = avoidTower(b, f, goal);
  assert.ok((second.y - f.y) * (first.y - f.y) < 0);
});

test('被多人集火时撤向侧后方队友，保留归队机会', () => {
  const { b, f, ally, enemy, other } = setup();
  Object.assign(f, { x: 1950, hp: f.max * 0.78, lastHurt: b.time, dash: 1 });
  enemy.x = f.x - 130;
  other.x = f.x - 140;
  Object.assign(ally, { x: f.x + 275, y: f.y + 365 });
  assert.ok(withdraw(b, f));
  assert.equal(f.retreat, false);
  assert.ok(f.mx > 0 && f.my > 0);
});

test('撤离时能自疗加速，不回溯到原交战点', () => {
  for (const p of [3, 16]) {
    const { b, f } = setup();
    Object.assign(f, { p, x: 1950, hp: f.max * 0.2, nextSkill: 0, history: [{ x: 1720, y: f.y, hp: f.max }] });
    const before = f.hp;
    assert.ok(withdraw(b, f));
    assert.ok(f.mx > 0);
    if (p === 3) assert.ok(f.hp > before && f.boost > 0);
    else assert.equal(f.x, 1950);
  }
});

test('5v5 同路推进、中途恢复后连续 300 个固定步的逻辑状态一致', () => {
  const { b, f, ally, target, wave } = setup(3, 5);
  f.x = target.x + 490;
  ally.x = target.x + 470;
  wave({ x: target.x + 125, y: target.y }, f.team, 200);
  b.step(1 / 60);
  const copy = restore(checkpoint(b));
  for (let i = 0; i < 300; i++) {
    b.step(1 / 60);
    copy.step(1 / 60);
  }
  assert.ok(target.hp < target.max);
  assert.equal(canonical(logicalState(b)), canonical(logicalState(copy)));
});
