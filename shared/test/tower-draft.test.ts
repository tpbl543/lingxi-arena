import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle } from '../battle.ts';
import { ArenaRoom } from '../room.ts';
import { towerConflict, towerShooter } from '../tower-draft.ts';

test('推塔补位优先分配两名射手，尊重真人后选和换边，满员队不抢角色', () => {
  for (const size of [3, 5])
    for (const p of [0, 13, 22])
      for (const rotation of [0, 1]) {
        const b = new Battle(p, 2, undefined, null, { mode: 'tower', size, rotation, seed: 51 });
        for (const team of [0, 1])
          assert.equal(b.fighters.filter((f) => f.team === team && towerShooter(f.p)).length, 1);
        assert.equal(b.me.p, p);
        assert.equal(new Set(b.fighters.map((f) => f.p)).size, size * 2);
      }
  const seats = [{ p: 0 }, null, { p: 1 }, null, { p: 2 }, { p: 22 }];
  const b = new Battle(0, 2, undefined, null, { mode: 'tower', size: 3, seats, seed: 42 });
  assert.equal(b.fighters[5].p, 22);
  assert.ok(b.fighters.every((f) => f.p !== 13));
});

test('推塔直连禁止同队双射手和换队绕过，允许自己改选与对面选择', () => {
  const room = new ArenaRoom('TOWER', { mode: 'tower', size: 3, map: 0, level: 2 }, false);
  const link = { readyState: 1, bufferedAmount: 0, send() {}, terminate() {}, close() {} };
  const host = room.join(link, 13)!;
  const enemy = room.join(link, 0)!;
  const ally = room.join(link, 1)!;
  room.command(ally, { type: 'pick', p: 22 }, 1);
  assert.equal(room.config.seats[2]?.p, 1);
  room.command(host, { type: 'pick', p: 22 }, 1);
  room.command(enemy, { type: 'pick', p: 13 }, 1);
  room.command(enemy, { type: 'swap' }, 1);
  assert.equal(room.config.seats[0]?.p, 22);
  assert.equal(room.config.seats[1]?.p, 13);
  assert.equal(towerConflict({ ...room.config, mode: 'city' }, 2, 13), false);
});
