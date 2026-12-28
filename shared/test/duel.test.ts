import test from 'node:test';
import assert from 'node:assert/strict';
import { Battle, baseHealth, touchRect } from '../battle.ts';
import { CAST } from '../powers.ts';
import { CENTER, arenas, duel } from '../maps.ts';
import { modeNames } from '../modes.ts';
import { capacity } from '../protocol.ts';
import { valid } from '../room.ts';
import { encodeWorld } from '../snapshot.ts';

const options = { mode: 'duel' as const, size: 2, level: 1, map: 0 };
function pair() {
  return new Battle(0, 1, undefined, CAST, { ...options, online: true, seats: [{ p: 0 }, { p: 1 }] });
}

test('第六种模式固定两席，八张地图中心对称，离线只补一个不同的 AI', () => {
  assert.equal(Object.keys(modeNames)[5], 'duel');
  assert.equal(capacity(options), 2);
  assert.equal(valid(options), true);
  for (const size of [0, 1, 3, 5, 10]) assert.equal(valid({ ...options, size }), false);
  for (const map of arenas.keys()) {
    assert.equal(valid({ ...options, map }), map < 8);
    if (map >= 8) continue;
    const b = new Battle(5, 1, undefined, CAST, { ...options, map });
    assert.equal(b.teamGame, false);
    assert.deepEqual(b.fighters.map(f => f.human), [true, false]);
    assert.notEqual(b.me.p, b.fighters[1].p);
    assert.deepEqual(b.fighters.map(f => f.team), [0, 1]);
    assert.deepEqual(b.fighters.map(({ x, y }) => ({ x, y })), duel.spawns);
    assert.equal(b.me.hp, baseHealth(5, 'duel'));
    assert.equal(b.radius, duel.radius);
    assert.equal(b.items.length, 0);
    assert.ok(b.blocks.length);
    for (const block of b.blocks) {
      assert.ok(b.blocks.some(v => v.x + block.x === 2 * CENTER.x && v.y + block.y === 2 * CENTER.y &&
        v.w === block.w && v.h === block.h));
      assert.ok(b.fighters.every(f => !touchRect(f, block, 17)));
    }
  }
});

test('单挑关闭补给、支线、任务与进化，保留觉醒，按时缩圈', () => {
  const b = pair();
  const f = b.me;
  assert.equal(b.delivery.done, true);
  assert.equal(b.storyEnabled, false);
  f.total = 500;
  f.charge = 100;
  f.hp = 100;
  b.drop(f, 'hp');
  assert.equal(b.items.length, 0);
  b.time = duel.delay - 1;
  b.step(1 / 60, { keys: ['t'] });
  assert.ok(f.awake);
  assert.equal(f.story.done, 0);
  assert.equal(f.level, 0);
  assert.equal(f.gold, 0);
  assert.equal(f.hp, 100);
  assert.equal(b.radius, duel.radius);
  b.time = duel.delay + duel.shrink / 2;
  b.step(1 / 60);
  assert.ok(Math.abs(b.radius - duel.radius / 2) < 1);
  f.gold = 9999;
  assert.equal(b.buyStorySupply(f), false);
  b.purchase(f, 0);
  assert.equal(f.gear[0], 0);
});

test('单挑任意一方击败对手立即结算，快照按席位分发结果，结算后不复活', () => {
  for (const slot of [0, 1]) {
    const b = pair();
    const winner = b.fighters[slot], loser = b.fighters[1 - slot];
    b.hit(loser, winner, 1000);
    b.step(1 / 60);
    assert.equal(b.winner, slot);
    assert.equal(b.rank, slot + 1);
    assert.equal(winner.kills, 1);
    assert.equal(loser.deaths, 1);
    assert.equal(b.bestPlayer(), winner);
    const snapshot = JSON.parse(encodeWorld(b, 0, 1));
    assert.deepEqual(snapshot.result, slot ? [2, 1] : [1, 2]);
    const time = b.time;
    b.step(10);
    assert.equal(b.time, time);
    assert.equal(loser.dead, true);
  }
});

test('安全区完全消失时中心也受伤，同时出局判平，不按席位发奖牌', () => {
  const b = pair();
  b.time = duel.delay + duel.shrink;
  for (const f of b.fighters) Object.assign(f, CENTER, { hp: 0.2 });
  b.step(1 / 60);
  assert.equal(b.radius, 0);
  assert.equal(b.winner, -1);
  assert.equal(b.bestPlayer(), null);
  assert.equal(b.bestPlayer(false, true), null);
  assert.deepEqual(JSON.parse(encodeWorld(b, 0, 0)).result, [2, 2]);
});
