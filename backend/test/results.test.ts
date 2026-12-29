import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculate } from '../src/game/calculate';
import { Battle } from '../../shared/battle';
import { CAST } from '../../shared/powers';

test('席位离线后保留战绩，卧底和休闲仅统计游玩量', () => {
  const players = new Map([
    [0, 1],
    [1, 2],
  ]);
  const seats = [{ p: 0 }, { p: 1 }];
  for (const mode of ['bomb', 'spy'] as const) {
    const b = new Battle(0, 1, () => {}, CAST, { map: 1, mode, size: 5, online: true, seats });
    b.fighters[1].human = false;
    b.fighters[1].kills = 9;
    b.rank = 1;
    b.time = 93;
    b.winner = 0;

    const casual = calculate(b, players, mode + '-casual', 93, true)!;
    assert.equal(casual.rows.length, 0);
    const result = calculate(b, players, mode)!;
    assert.equal(result.session.seconds, 93);
    assert.equal(result.session.participants, 2);
    assert.deepEqual(
      result.rows.map(([id, r]) => [id, r.won, r.kills]),
      mode === 'spy'
        ? []
        : [
            [1, 1, 0],
            [2, 0, 9],
          ],
    );
  }
});

test('中途接管计入参与人数，获胜也不生成个人战绩或奖励', () => {
  const b = new Battle(0, 1, () => {}, CAST, {
    map: 1,
    mode: 'tower',
    size: 3,
    online: true,
    seats: [{ p: 0 }],
  });
  const ai = b.fighters[1];
  ai.kills = 3;
  ai.total = 200;
  ai.human = true;
  ai.feat = true;
  ai.rank = 1;
  b.rank = 2;
  const result = calculate(b, pair, 'replacement', 90, false, new Set([1]), true)!;
  assert.equal(result.session.participants, 2);
  assert.deepEqual(result.rows.map(([id]) => id), [1]);
  assert.deepEqual([...result.details.keys()], [1]);
  assert.equal(result.details.get(1)!.rated, true);
});

test('分项违规等级独立衰减，解除后清零', async () => {
  const { Levels } = await import('../src/anticheat/levels.ts');
  let time = 0;
  const levels = new Levels(() => time);
  assert.equal(levels.add(7, '格式'), 1);
  assert.equal(levels.add(7, '席位'), 1);
  assert.equal(levels.add(7, '格式'), 2);
  time += 300000;
  assert.equal(levels.read(7, '格式'), 1);
  assert.equal(levels.read(7, '席位'), 0);
  levels.clear(7);
  assert.equal(levels.read(7, '格式'), 0);
});
function duel(winner: number) {
  const b = new Battle(0, 1, undefined, null, {
    seed: 1,
    mode: 'duel',
    online: true,
    size: 2,
    seats: [{ p: 0 }, { p: 1 }],
  });
  b.winner = winner;
  for (const f of b.fighters) f.rank = f.id === winner ? 1 : 2;
  b.rank = b.me.rank;
  return b;
}
const pair = new Map([
  [0, 1],
  [1, 2],
]);

test('单挑根据账号确定胜负，真人不足、补位、非竞技及平局不计排位', () => {
  const win = duel(0);
  win.me.feat = true;
  const official = calculate(win, pair, 'a', 100, false, undefined, true)!;
  assert.deepEqual(official.session.duel, { a: 1, b: 2, result: 1 });
  assert.equal(official.details.get(1)?.feat, true);
  assert.equal(official.details.get(1)?.rated, true);
  assert.equal(official.details.get(2)?.feat, false);
  win.me.human = false;
  const left = calculate(win, pair, 'left', 100, false, undefined, true)!.details.get(1)!;
  assert.deepEqual([left.rated, left.win, left.disconnected], [false, false, true]);
  const swapped = calculate(
    duel(1),
    new Map([
      [0, 2],
      [1, 1],
    ]),
    'b',
  )!;
  assert.deepEqual(swapped.session.duel, official.session.duel);
  assert.equal(calculate(duel(1), pair, 'replacement', 12, false, new Set([1]))!.session.duel, undefined);
  const draw = calculate(duel(-1), pair, 'd', 12, false, undefined, true)!;
  assert.equal(draw.session.duel?.result, 0);
  assert.equal(draw.rows.length, 0);
  for (const result of [
    calculate(duel(0), new Map([[0, 1]]), 'ai', 12, false, undefined, true),
    calculate(duel(0), pair, 'custom'),
    calculate(duel(0), pair, 'replacement', 12, false, new Set([1]), true),
    calculate(duel(0), pair, 'casual', 12, true, undefined, true),
  ]) {
    assert(result);
    assert([...result.details.values()].every((detail) => !detail.rated));
  }
});

test('金币争夺战独立记录送达分与枚数，未获奖励也有拾取统计，接管席位除外', () => {
  const game = new Battle(0, 1, undefined, CAST, { mode: 'gift', map: 9, size: 4, seed: 2027 });
  game.time = 300;
  game.rank = 1;
  game.winner = 0;
  Object.assign(game.me, { delivered: 2, objectives: 12 });
  game.giftDrops![0] = 1;
  game.gifts!.counts[0] = 3;
  game.giftDrops![1] = 2;
  const result = calculate(game, new Map([[0, 1], [1, 2], [2, 3]]), 'coins', 300, false, new Set([2]))!;
  assert.deepEqual(result.rows.map(([, row]) => row.gift), [
    { delivered: 2, dropped: 1, carried: 3, points: 12 },
    { delivered: 0, dropped: 2, carried: 0, points: 0 },
  ]);
  assert.equal(result.details.get(1)?.journey?.gifts, 2);
  assert.equal(result.details.get(2)?.journey, undefined);
});
