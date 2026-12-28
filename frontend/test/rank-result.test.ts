import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankProgress, rankProgressMarkup, rankResult } from '../src/render/rank-result';

test('结算只对本局正向竞技分显示加分特效，保留晋级和总分', () => {
  const bronze = rankResult(40, { rated: 1, delta: 40 });
  assert.equal(bronze.caption, '青铜 40 分');
  assert.equal(bronze.promotion, false);
  assert.equal(bronze.delta, '+40');
  assert.deepEqual(bronze.progress, rankProgress(40, 0));

  const silver = rankResult(105, { rated: 1, delta: 35 });
  assert.equal(silver.caption, '晋级！白银 105 分');
  assert.equal(silver.promotion, true);
  assert.equal(silver.delta, '+35');
  assert.deepEqual(silver.progress, rankProgress(105, 70));
  assert.match(rankProgressMarkup(silver.progress, true), /data-promotion="true"/);
  assert.match(rankProgressMarkup(silver.progress, true), /距离黄金还差 95 分/);
});

test('不计排位、积分不变和扣分时不误报加分', () => {
  const casual = rankResult(105, { rated: 0, delta: 35 });
  assert.deepEqual(casual, { caption: '白银 105 分　本局不计排位', promotion: false });
  const same = rankResult(0, { rated: 1, delta: 0 });
  assert.equal(same.progress?.startPoints, 0);
  assert.equal(same.progress?.percent, 0);
  assert.equal(same.delta, '0');
  const loss = rankResult(0, { rated: 1, delta: -4 });
  assert.equal(loss.progress?.points, 0);
  assert.equal(loss.progress?.remaining, 100);
  assert.equal(loss.delta, '-4');
  assert.throws(() => rankResult(0, { rated: 1, delta: NaN }));
});

test('段位进度条在段位边界前后使用当前段位的相对进度', () => {
  assert.deepEqual(rankProgress(99, 70), {
    points: 99, startPoints: 70, floor: 0, next: 100,
    percent: .99, startPercent: .7, remaining: 1, label: '青铜', nextLabel: '白银',
  });
  assert.deepEqual(rankProgress(100, 99), {
    points: 100, startPoints: 99, floor: 100, next: 200,
    percent: 0, startPercent: .99, remaining: 100, label: '白银', nextLabel: '黄金',
  });
  assert.equal(rankProgress(600, 588).percent, 1);
  const max = rankProgress(9999, 9999);
  assert.equal(max.next, null);
  assert.equal(max.remaining, 0);
  assert.match(rankProgressMarkup(max), /已达到最高段位/);
});
