import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Battle} from '../../shared/battle';
import {CAST} from '../../shared/powers';
import {configure, wire, standard} from '../src/render/brush';
import {giftHud} from '../src/render/winter';
import {giftCounts, giftSummary, giftRecap, giftRow, giftRecord} from '../src/gift-score';

test('金币结算按枚计数，包含重捡和未送回的金币',()=>{
  const b=new Battle(0,1,undefined,CAST,{mode:'gift',size:4,map:9,seed:2027});
  b.me.delivered=2;
  b.me.objectives=12;
  b.giftDrops![0]=1;
  b.gifts!.counts[0]=3;
  assert.equal(giftCounts(b,b.me),'6 / 2 / 1');
  assert.match(giftRecap(b), /累计拾取<\/dt><dd>6.*送达分<\/dt><dd>12/s);
  assert.deepEqual([...giftRow(b, b.me).matchAll(/<span>(\d+)<\/span>/g)].map(m => Number(m[1])),[6,2,1,3,12]);
  assert.doesNotMatch(giftRow(b), /击败|阵亡|助攻|伤害/);
  assert.equal(giftSummary(b,b.me),'拾取 6 枚　送回 2　掉落 1　未送回 3　送达 12 分');
});

test('已记录的零枚与旧战绩中缺失的拾取数分开显示', () => {
  assert.equal(giftRecord(), '未记录金币明细');
  assert.equal(giftRecord(undefined, 0), '送回 0 枚　未记录拾取数');
  assert.match(giftRecord({carried:0, delivered:0, dropped:0, points:0}), /^拾取 0 枚/);
});

test('线稿与普通 HUD 同时显示拾取枚数和计时，文字与底色可区分', () => {
  const b=new Battle(0,1,undefined,CAST,{mode:'gift',size:4,map:9,seed:2027});
  b.me.delivered=3;
  b.giftDrops![0]=1;
  b.gifts!.counts[0]=2;
  b.gifts!.bags[0]=6;
  for (const policy of [wire, standard]) {
    let background: string | CanvasGradient | CanvasPattern;
    const lines: string[] = [];
    const ctx = {
      fillRect() { background = ctx.fillStyle; },
      fillText(value: string) {
        assert.notEqual(ctx.fillStyle, background);
        lines.push(String(value));
      },
    } as unknown as CanvasRenderingContext2D;
    configure(ctx, policy);
    giftHud(ctx, b, 420);
    assert.match(lines.join(' '), /拾取 6.*携带 2 枚/);
    assert.match(lines.join(' '), /5:00/);
  }
});
