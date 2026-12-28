import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Config } from '../../shared/protocol';
import { DuelRound, paired } from '../src/duel-series';

const config = (): Config => ({
  mode: 'duel', online: true, size: 2, map: 0, level: 1,
  seats: [{ name: '小满', p: 2 }, { name: '白露', p: 7 }],
  duelScore: { wins: [6, 9], draws: 2 },
});

test('本次交手从零开始，双方视角相反，重复结算不多加分，不改历史数据', () => {
  const c = config();
  const a = new DuelRound(c, 0), b = new DuelRound(c, 1);
  assert.deepEqual(b.names, ['白露','小满']);
  assert.deepEqual(b.score, { wins: [0, 0], draws: 0 });
  assert.deepEqual(b.history, { wins: [9, 6], draws: 2 });
  b.finish(null);
  a.finish(1);
  b.finish(1);
  b.finish(1);
  assert.deepEqual(a.score.wins, [0, 1]);
  assert.deepEqual(b.score.wins, [1, 0]);
  assert.deepEqual(b.history?.wins, [10, 6]);
  assert.deepEqual(c, config());
});

test('换角色、换位后连胜延续，平局不加胜场、打断连胜，换人或离房清零', () => {
  const c = config();
  const first = new DuelRound(c, 0);
  first.finish(0);
  c.seats.reverse();
  c.seats[1]!.p = 15;
  const second = new DuelRound(c, 1, first);
  second.finish(1);
  assert.equal(second.number, 2);
  assert.equal(second.streak, 2);
  assert.deepEqual(second.score.wins,[2,0]);
  const tie = new DuelRound(c, 1, second);
  tie.finish(-1);
  assert.equal(tie.streak, 0);
  assert.deepEqual(tie.score, { wins: [2, 0], draws: 1 });
  assert.equal(new DuelRound(c, 1, tie).number, 4);
  assert.equal(new DuelRound(c, 1).number, 1);
  c.seats[0]!.name = '立春';
  assert.equal(new DuelRound(c, 1, tie).number, 1);
  c.seats[0]!.takeover = true;
  assert.ok(!paired(c));
  c.seats[0] = null;
  assert.ok(!paired(c));
});

test('直连返房沿用本房比分，再战不重复计算；练习独立累计到追平', () => {
  const c = config();
  c.directId = 'rtc';
  c.seats = [{p:0},{p:1}];
  c.duelScore = { local: true, wins: [1, 2], draws: 0 };
  const first = new DuelRound(c, 1);
  assert.equal(first.number, 4);
  assert.deepEqual(first.score.wins, [2,1]);
  first.finish(0);
  assert.equal(first.momentum, '比分追平');
  c.duelScore.wins[0]++;
  const next = new DuelRound(c, 1, first);
  assert.deepEqual(next.score.wins,[2,2]);
  assert.equal(next.history, undefined);
  const practice = new DuelRound(undefined, 0);
  practice.finish(1);
  const retry = new DuelRound(undefined, 0, practice);
  retry.finish(0);
  assert.equal(retry.momentum, '比分追平');
  assert.deepEqual(retry.score.wins,[1,1]);
});
