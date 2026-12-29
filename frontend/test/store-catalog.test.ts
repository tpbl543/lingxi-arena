import assert from 'node:assert/strict';
import { test } from 'node:test';
import { collection, emptyStats, opening, plain, shop, signAwards, type FestivalPage, type Slot } from '../../shared/festival';
import { CAST } from '../../shared/powers';
import { catalog, prices, availability } from '../src/store-catalog';

const page: FestivalPage = {
  now: opening, points: 0, look: plain(), stats: emptyStats(), coins: 0, diamonds: 0, owned: [],
  year: { games: 0, kills: 0, mvp: 0, wins: 0, losses: 0, peak: 0 },
};

test('首页推荐和分类使用同一商品编号，活动装扮不可购买', () => {
  const featured = catalog('featured');
  assert.equal(new Set(featured.map(item => item.key)).size, featured.length);
  for (const tab of Object.keys(collection) as Slot[]) {
    const items = catalog(tab);
    assert.equal(items.length, collection[tab].length);
    for (const item of items) {
      assert.ok(item.kind !== 'skin');
      assert.equal(item.name, collection[tab][item.id]);
      if (item.index < 0) {
        assert.deepEqual(prices(item), []);
        assert.equal(availability(item, page).state, item.id ? 'locked' : 'wearing');
        continue;
      }
      assert.deepEqual(shop[item.index], [tab, item.id, item.coins, item.diamonds]);
      assert.ok(featured.includes(item));
      assert.equal(availability(item, page).state, 'sale');
      assert.equal(availability(item, { ...page, owned: [item.index] }).state, 'owned');
    }
  }
  for (const [days, kind, id] of signAwards) {
    const reward = catalog(kind).find(item => item.id === id)!;
    assert.equal(availability(reward, page).label, '连续签到 ' + days + ' 天');
    assert.equal(availability(reward, { ...page, milestones: [days] }).state, 'owned');
  }
});

test('混合标价同时扣款，皮肤支持二选一，原皮和熟练度专属皮肤不出售', () => {
  const dual = catalog('frame').find(item => item.coins && item.diamonds)!;
  assert.deepEqual(prices(dual), [{ coins: dual.coins, diamonds: dual.diamonds }]);
  const skins = catalog('skin');
  assert.equal(skins.length, CAST.length * 3);
  for (const item of skins) {
    assert.ok(item.kind === 'skin' && [1, 2, 3].includes(item.id));
    assert.ok(catalog('skin', item.id).includes(item));
    assert.equal(prices(item).length, Number(!!item.coins) + Number(!!item.diamonds));
    assert.ok(prices(item).every(cost => Boolean(cost.coins) !== Boolean(cost.diamonds)));
  }
});
