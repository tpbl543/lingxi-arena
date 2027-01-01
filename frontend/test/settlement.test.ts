import { test } from 'node:test';
import assert from 'node:assert/strict';
import { credits, progressOf, walletAt, type Settlement } from '../src/settlement';

const match: Settlement = {
  balance: { coins: 417, diamonds: 12, fragments: 9, crystals: 700 },
  income: { coins: 17, diamonds: 2, points: 680 },
  current: { season: '2026', mode: 'duel', points: 110, games: 3, peak: 110 },
  receipt: { uuid: 'a', mode: 'duel', gain: 10 }, heroes: [],
  experience: 105, last: { uuid: 'a', power: 0, rated: 1, delta: 40, xp: 16, played: 1, feat: 0 },
};

test('结算从到账余额倒推本局入账数，不把结晶或碎片总数当作新增', () => {
  assert.deepEqual(walletAt(match, 0), { coins:400, diamonds:10, fragments:9, crystals:700 });
  assert.deepEqual(walletAt(match, 1), match.balance);
  assert.equal(walletAt(match, .5).coins, 415);
  const synced = { ...match, previous: {coins:417, diamonds:12, fragments:8, crystals:660} };
  assert.deepEqual(credits(synced), { coins:17, diamonds:2, fragments:1, crystals:40 });
  assert.equal(walletAt(synced, 0).crystals, 660);
  assert.equal(walletAt(synced, 1).crystals, 700);
  const pending = walletAt({ ...match, balance: undefined }, 1);
  assert.equal(pending.coins, undefined);
  assert.equal(pending.crystals, 680);
});

test('账号升级和段位晋级分别计算。只有经验的休闲局不沿用竞技分', () => {
  const { xp, rank } = progressOf(match);
  assert.equal(xp.gain, 10);
  assert.equal(xp.leveled, true);
  assert.deepEqual(xp.bars, { '--rank-from': .95, '--rank-to': .05 });
  assert.equal(rank?.promotion, true);
  const casual = progressOf({ ...match, last: undefined, income: undefined, receipt: { uuid: 'b', mode: 'gift', gain: 3 } });
  assert.equal(casual.rank, undefined);
  assert.equal(casual.xp.gain, 3);
  assert.equal(casual.details.length, 0);
  for (const festivalGifts of [0, 3]) {
    const delivery = progressOf({ ...match, last: undefined, income: undefined,
      receipt: { uuid: 'g', mode: 'gift', gain: 3, festivalGifts } });
    assert.deepEqual(delivery.details, ['钟城对局已计入活动，个人送回 ' + festivalGifts + ' 件礼物']);
    assert.equal(delivery.rank, undefined);
  }
});
