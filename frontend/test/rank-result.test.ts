import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rankResult } from '../src/render/rank-result';

test('结算只对本局正向竞技分显示加分特效，保留晋级和总分', () => {
  assert.deepEqual(rankResult(40, { rated: 1, delta: 40 }),
    { caption: '青铜 40 分', promotion: false, delta: '+40', change: 'gain' });
  assert.deepEqual(rankResult(105, { rated: 1, delta: 35 }),
    { caption: '晋级！白银 105 分', promotion: true, delta: '+35', change: 'gain' });
});

test('不计排位、积分不变和扣分时不误报加分', () => {
  assert.deepEqual(rankResult(105, { rated: 0, delta: 35 }),
    { caption: '白银 105 分　本局不计排位', promotion: false });
  assert.deepEqual(rankResult(0, { rated: 1, delta: 0 }),
    { caption: '青铜 0 分', promotion: false, delta: '0', change: 'same' });
  assert.deepEqual(rankResult(0, { rated: 1, delta: -4 }),
    { caption: '青铜 0 分', promotion: false, delta: '-4', change: 'loss' });
  assert.throws(() => rankResult(0, { rated: 1, delta: NaN }));
});
