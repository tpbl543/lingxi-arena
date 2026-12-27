import test from 'node:test';
import assert from 'node:assert/strict';
import { seasonDelta } from '../career';

test('排位分区分胜利、奖牌和未完成对局，乱斗前四可以获得银牌奖励', () => {
  const win = { rated: true, win: true };
  const loss = { rated: true, win: false };
  const gold = { mvp: 1 }, silver = { mvp: 0, silver: 1 };
  assert.equal(seasonDelta(win, { mvp: 0 }), 30);
  assert.equal(seasonDelta(win, gold), 40);
  assert.equal(seasonDelta(win, silver), 35);
  assert.equal(seasonDelta(loss, { mvp: 0 }), -15);
  assert.equal(seasonDelta(loss, silver), -10);
  for (const medal of [gold, silver]) {
    assert.equal(seasonDelta({ ...loss, disconnected: true }, medal), 0);
    assert.equal(seasonDelta({ ...win, rated: false }, medal), 0);
  }
});
