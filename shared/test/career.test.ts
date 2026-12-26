import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle } from '../battle.ts';
import { levelOf, tiers, tier, feats, milestones } from '../career.ts';
import { CAST, POWERS } from '../powers.ts';
import { callWolf, tame } from '../beasts.ts';
import { afterDuel } from '../protocol.ts';

function arrange(p: number) {
  const b = new Battle(p,1,undefined,null,{seed:11});
  b.blocks = [];
  b.brush = [];
  b.fighters.forEach((f,id) => Object.assign(f,{x:1000+id*90,y:1000,hp:id ? 1 : 160,human:true,ghost:0}));
  return b;
}
test('所有角色各有独立成就，等级奖励和段位边界一致',() => {
  assert.equal(feats.length,POWERS.length);
  assert.equal(new Set(CAST.map(c => feats[c.p][0])).size,POWERS.length);
  assert.deepEqual([0,25,70,140,320,1200,5000,13000,28000,40000,60000].map(levelOf),milestones.map(m=>m[0]));
  assert.deepEqual([59999,60000,60001].map(levelOf),[99,100,100]);
  assert.deepEqual(tiers.map((_,i)=>tier(i*100)),tiers);
  assert.equal(tier(10000),'灵犀王者');
});
test('乌冬分身挡在弹道与残血真身间才算救命，足够血量不计',() => {
  for (const hp of [2,140]) {
    const b = arrange(23), f = b.me, enemy = b.fighters[1];
    enemy.x = 1160;
    f.hp = hp;
    assert.ok(b.cast(f,0,enemy));
    b.shoot(enemy,Math.PI,40);
    for (let n=0;n<22;n++) b.moveShots(1/60);
    assert.equal(f.hp,hp);
    assert.equal(!!f.feat,hp === 2);
  }
});
test('唐不甩两发返还击败两人，普通击败和超过间隔的返还不计',() => {
  for (const gap of [2,7]) {
    const b = arrange(6), f = b.me;
    b.hit(b.fighters[3],f,20);
    for (const n of [1,2]) {
      b.time = gap*n;
      b.fighters[n].x=1090;
      f.cd[1]=0;
      f.energy=100;
      b.cast(f,1,b.fighters[n]);
      for(let i=0;i<10;i++) b.moveShots(1/60);
      b.shots=[];
      assert.equal(!!f.feat,n===2 && gap===2);
    }
  }
});
test('骆泽复制天火，延迟区域击败原角色才解锁',() => {
  for (const original of [true,false]) {
    const b=arrange(7), target=b.fighters[1];
    target.p=1;
    b.fighters[2].p=2;
    if (!original) target.hp=160;
    b.cast(b.me,2,target,1);
    b.tickZones(.12);
    assert.equal(!!b.me.feat,original);
  }
});
test('夏萝可的一狼两驯兽需要同时在场',() => {
  const b=arrange(24), f=b.me;
  callWolf(b,f,0);
  b.hit(b.fighters[1],f,30);
  assert.ok(!f.feat);
  for(let n=0;n<30 && b.beasts.length<3;n++) tame(b,f,f);
  assert.equal(b.beasts.length,3);
  b.hit(b.fighters[2],f,30);
  assert.ok(f.feat);
});
test('单挑结算从开场分数派生，平局不改变双方胜场，重复绘制不重加',() => {
  const score = {wins:[5,3] as [number,number],draws:1};
  assert.deepEqual(afterDuel(score,1).wins,[5,4]);
  assert.deepEqual(afterDuel(score,1).wins,[5,4]);
  assert.deepEqual(afterDuel(score,-1),{wins:[5,3],draws:2});
});
