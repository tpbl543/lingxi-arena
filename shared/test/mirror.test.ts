import assert from 'node:assert/strict';
import { test } from 'node:test';
import { load, save } from '../lockstep/checkpoint';
import { MIRROR, POWERS, skillTargetRange } from '../powers';
import { createGame, stepGame } from '../simulation/kernel';
import { canonical, logicalState } from '../simulation/state';
import { setup } from './scenario';

function team(ability = 1) {
  const config = setup('gift', true, MIRROR);
  config.seats[2] = { p: ability };
  const b = createGame(config, 101);
  b.blocks = [];
  b.brush = [];
  const [me, enemy, ally] = b.fighters;
  for (const f of b.fighters)
    Object.assign(f, { x: 2000 + f.id * 50, y: 1000, ghost: 0, human: true });
  me.x = 1000;
  ally.x = 1130;
  enemy.x = 1250;
  return { b, me, ally, enemy };
}

test('镜花水月按准星选择队友或敌人，复制来源不影响普攻、其他角色和敌方锁定', () => {
  const { b, me, ally, enemy } = team();
  assert.equal(b.aimInfo(me, ally).source, ally);
  assert.equal(b.aimInfo(me, enemy).source, enemy);
  assert.equal(b.aimInfo(me, { x: 1190, y: me.y }).source, enemy);
  assert.equal(b.aimInfo(me, ally).target, enemy);
  assert.equal(b.aimInfo(ally, me).source, null);
  assert.equal(b.aimInfo(ally, me).target, enemy);
  assert.deepEqual(b.targets(me).map(f => f.id), [1, 3, 5, 7]);
  assert.equal(b.autoAim(me), enemy);
  assert.ok(b.cast(me, 0, enemy));
  assert.ok(b.fx.some(e => e.type === 'spell' && e.msg === enemy.p * 3));
});

test('三招均可只借队友，消耗和冷却归骆泽，复制另一位骆泽沿用重力系', () => {
  for (const ability of [1, MIRROR]) {
    for (let i = 0; i < 3; i++) {
      const { b, me, ally, enemy } = team(ability);
      enemy.x = me.x + 800;
      const power = ability === MIRROR ? 0 : ability;
      assert.equal(b.aimInfo(me, ally).power, power);
      assert.ok(b.cast(me, i, ally));
      assert.equal(me.energy, 100 - POWERS[MIRROR].skills[i][2]);
      assert.equal(me.cd[i], POWERS[MIRROR].skills[i][3]);
      assert.equal(ally.energy, 100);
      assert.equal(ally.cd[i], 0);
      if (i === 2) assert.equal(me.windup?.power, power);
      else assert.ok(b.fx.some(e => e.type === 'spell' && e.msg === power * 3 + i));
    }
  }
});

test('复制排除自己、死亡、视野外和超距角色，保留 600 的边界', () => {
  const { b, me, ally, enemy } = team();
  enemy.invis = 3;
  ally.x = me.x + skillTargetRange;
  assert.equal(b.aimInfo(me, enemy).source, ally);
  ally.x += 1;
  assert.equal(b.aimInfo(me, ally).source, null);
  ally.x = me.x + 50;
  ally.dead = true;
  assert.equal(b.aimInfo(me, me).source, null);
  ally.dead = false;
  b.screened = true;
  ally.hidden = enemy.hidden = true;
  assert.equal(b.aimInfo(me, ally).source, null);
  assert.equal(b.cast(me, 1, ally), false);
  assert.equal(me.energy, 100);
  assert.equal(me.cd[1], 0);
});

test('借队友锁敌技时不能转控、伤害或交换队友，没有可见敌人不扣费', () => {
  for (const [ability, slot] of [[14, 0], [14, 2], [17, 0], [17, 1], [19, 0]]) {
    const { b, me, ally, enemy } = team(ability);
    const { x, y, hp, slow, root } = ally;
    enemy.invis = 3;
    assert.equal(b.cast(me, slot, ally), false);
    assert.equal(me.cd[slot], 0);
    assert.equal(me.energy, 100);
    enemy.invis = 0;
    const before = enemy.hp;
    const start = me.x, end = enemy.x;
    assert.ok(b.cast(me, slot, ally));
    if (slot === 2) for (let i = 0; i < 35; i++) stepGame(b, 0, {});
    if (ability === 14 && slot === 0) {
      assert.deepEqual([me.x, enemy.x], [end, start]);
      assert.equal(enemy.slow, 1);
      assert.equal(enemy.hp, before);
    } else assert.ok(enemy.hp < before);
    assert.deepEqual([ally.x, ally.y, ally.hp, ally.slow, ally.root], [x, y, hp, slow, root]);
  }
});

test('复制大招确认后借招者离开，检查点恢复与连续复算仍施放同一招', () => {
  const { b, me, ally } = team();
  const r = { x: ally.x, y: ally.y };
  b.step(1 / 60, { keys: ['r'], casts: { r } });
  assert.equal(me.windup?.power, 1);
  const { game } = load(save(b, 1, 0, 255, {}));
  for (const match of [b, game]) {
    match.fighters[2].x += 800;
    for (let frame = 0; frame < 36; frame++) stepGame(match, 0, {});
    assert.ok(match.fx.some(e => e.type === 'spell' && e.msg === 5));
  }
  assert.equal(canonical(logicalState(b)), canonical(logicalState(game)));
});
