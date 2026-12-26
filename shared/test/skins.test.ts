import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAST } from '../powers.ts';
import { grades, skinFor, skinIndex, traitText } from '../skins.ts';

test('每位角色原皮与星辉分开，三款可购买的皮肤价格组合唯一',()=>{
  const prices=new Set<string>();
  for(const hero of CAST) {
    const items=grades.map((_,tier)=>skinFor(hero.p,tier)!);
    assert.ok(skinIndex(hero.p)>=0);
    assert.equal(new Set(items.map(s=>s.name)).size,5);
    assert.deepEqual(items.map(s=>s.bonus),[0,5,10,15,15]);
    assert.ok(items[1].coins>0 && items[1].coins<items[2].coins);
    assert.ok(items[1].diamonds<items[2].diamonds && items[2].diamonds<items[3].diamonds);
    assert.equal(items[3].coins,0);
    for(const n of [0,4]) assert.equal(items[n].coins+items[n].diamonds,0);
    for(const item of items) assert.ok(traitText[item.trait]);
    prices.add(items.map(s=>s.diamonds).join('/'));
  }
  assert.equal(prices.size,25);
  assert.equal(skinFor(-1,1),undefined);
  for(const bad of [-1,5,1.5,NaN]) assert.equal(skinFor(0,bad),undefined);
});
