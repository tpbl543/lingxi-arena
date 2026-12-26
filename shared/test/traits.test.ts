import { test } from 'node:test';
import assert from 'node:assert/strict';
import { baseHealth, Battle } from '../battle.ts';
import { beastView, callWolf, readPack } from '../beasts.ts';
import { doubleView, readDoubles, split } from '../doubles.ts';
import { plain } from '../festival.ts';
import { Receiver } from '../lockstep/receiver.ts';
import { digest, initialClock, Timeline } from '../lockstep/timeline.ts';
import { basicInterval, baseMoveSpeed, POWERS } from '../powers.ts';
import { ArenaRoom } from '../room.ts';
import { createGame, stepGame } from '../simulation/kernel.ts';
import { canonical, logicalState } from '../simulation/state.ts';
import { heroDamage, validSelection, withSelection } from '../traits.ts';
import { sample, modes, setup } from './scenario.ts';

const near = (a:number, b:number) => assert.ok(Math.abs(a-b)<1e-7, a+' vs '+b);
const duel = (power:number, trait:number, skin=0) =>
  new Battle(power, 1, undefined, null, {mode:'duel', seed:2527, loadout:{skin, trait}});

test('原皮、星辉和指定皮肤只能装配同一项，外观不影响逻辑摘要', () => {
  const base = duel(0,1);
  for (const [slot,skin] of [[1,4],[0,2]]) {
    const game = duel(0,slot,skin);
    assert.equal(game.me.skin,skin);
    assert.equal(game.me.trait,'迅捷');
    assert.equal(canonical(logicalState(game)),canonical(logicalState(base)));
  }
  assert.notEqual(canonical(logicalState(base)),canonical(logicalState(duel(0,0))));
  assert.equal(duel(0,8).me.trait, undefined);
  assert.equal(validSelection({skin:5}),false);
  assert.equal(validSelection({skin:4,trait:1.2}),false);
  assert.deepEqual(withSelection(plain(),{skin:2,trait:1,expires:90},90),{...plain(),skin:0,trait:1});
});

test('25 位角色三种免费属性均与对应付费及星辉选择同值', () => {
  for (let p=0;p<POWERS.length;p++) for(let slot=0;slot<3;slot++) {
    const variant=[0,slot+1,4].map(tier=>duel(p,slot,tier));
    for(const b of variant) {
      for(let tick=0;tick<60;tick++) b.step(1/60,sample('fire',tick,0));
      assert.equal(canonical(logicalState(b)),canonical(logicalState(variant[0])));
    }
  }
});

test('自然回复、移动、技能和普攻分别生效，急速连射保持自身间隔', () => {
  const energy = duel(0,0);
  energy.me.energy = 50;
  energy.step(1/60);
  near(energy.me.energy,50+10*1.05/60);
  const swift = duel(0,1);
  near(swift.walkSpeed(swift.me),baseMoveSpeed(0)*1.02);
  const skill = duel(0,2);
  assert.ok(skill.cast(skill.me,0,skill.fighters[1]));
  near(skill.me.cd[0],POWERS[0].skills[0][3]*0.97);
  const rapid = duel(4,1);
  rapid.fire(rapid.me,0);
  near(rapid.me.attack,basicInterval(4)/1.03);
  rapid.me.attack = 0;
  rapid.me.rapid = 1;
  rapid.fire(rapid.me,0);
  near(rapid.me.attack,basicInterval(4)*0.145/0.3);
});

test('生命在升级和复活后仍保留，治疗回溯遵守单次上限', () => {
  const b = new Battle(6,1,undefined,null,{mode:'tower',loadout:{skin:0,trait:0}});
  const f = b.me;
  const hp = baseHealth(6,'tower');
  assert.equal(f.max,hp+8);
  b.reward(f,0,100);
  assert.equal(f.max,hp+8+5);
  f.dead=true;
  b.revive(f);
  assert.equal(f.hp,f.max);
  const game = duel(16,1);
  game.me.hp=1;
  game.heal(game.me,20);
  near(game.me.hp,22);
  game.me.history=[{...game.me,hp:game.me.max,time:0}];
  assert.ok(game.cast(game.me,0,game.me));
  near(game.me.hp,22+game.me.max*.25);
});

test('英雄伤害按命中前生命结算，反弹、地图和推塔不放大', () => {
  const b = duel(22,2);
  const f = b.me, v = b.fighters[1];
  v.trait='守护';
  v.ghost=0;
  const hp = v.hp;
  b.hit(v,f,20);
  near(hp-v.hp,20*0.69*1.03*0.98);
  near(heroDamage(f,v,true),0.98);
  near(heroDamage(duel(22,1).me,{...v,hp:30,max:100},false),0.98);
  near(heroDamage(duel(22,1).me,{...v,hp:29,max:100},false),0.98*1.04);
  const before=v.hp;
  b.hit(v,null,10);
  near(before-v.hp,10);
  const tower = new Battle(22,1,undefined,null,{mode:'tower',loadout:{skin:3,trait:2}});
  const other = new Battle(22,1,undefined,null,{mode:'tower'});
  for (const g of [tower,other]) g.damageUnit(g.towers.find(t=>t.team!==g.me.team && g.structureHits.get(t)?.kind==='outer')!,20,g.me);
  assert.ok(tower.me.siegeDamage > 0);
  near(tower.me.siegeDamage,other.me.siegeDamage);
});

test('驭兽只增强分身和狼王，分席视图按主人装配校验生命', () => {
  const b = duel(23,2,3);
  split(b,b.me,0,b.fighters[1]);
  const rows = b.doubles.map(doubleView);
  assert.equal(rows[0].max,37);
  readDoubles(b,rows,false);
  assert.equal(b.doubles[0].skin,3);
  const c = duel(24,2);
  callWolf(c,c.me,0);
  const pack = c.beasts.map(beastView);
  assert.equal(pack[0].hp,34);
  readPack(c,pack,[],false);
  assert.equal(c.beasts[0].max,34);
  assert.throws(()=>readPack(c,[{...pack[0],hp:35}],[],false));
});

test('手动直连在锁定时读取选择，锁定后拒绝覆盖', () => {
  const r = new ArenaRoom('DIRECT',setup('duel',true),false);
  const link = {readyState:1, bufferedAmount:0, send(){}, close(){}, terminate(){}};
  const seat = r.join(link,6);
  r.command(seat,{type:'lock',loadout:{skin:7}},performance.now());
  assert.ok(!r.config.seats[0]?.locked);
  r.command(seat,{type:'lock',loadout:{skin:0,trait:1}},performance.now());
  r.command(seat,{type:'lock',loadout:{skin:1,trait:0}},performance.now());
  r.launch();
  assert.equal(r.game?.me.trait,'守护');
});

for(const mode of modes) test(mode+' 仅同步开局装配，换席恢复后摘要相同',()=>{
  const config=setup(mode,true,6);
  config.seats.forEach((s,i)=>{
    if(s) {s.name='private';s.look={frame:8,ink:3,title:1,skin:i%5,trait:i%3};}
  });
  const game=createGame(config,2527), log=new Timeline(config,2527);
  let clock=initialClock(game);
  const boot=log.recover(0)[0];
  assert.ok(!new TextDecoder().decode(boot).includes('private'));
  for(let tick=1;tick<=748&&!game.rank;tick++){
    const input=log.take({0:sample('fire',tick,0)},log.initial);
    clock=stepGame(game,clock,input);
    if(tick%4&&!game.rank)continue;
    log.flush(game,clock);
    if(tick!==100&&tick!==748&&!game.rank)continue;
    const peer=new Receiver();
    for(const data of log.recover(1))peer.decode(data);
    const replica=peer.replica;
    assert.equal(replica.game?.fighters[0].trait,'坚韧');
    assert.equal(replica.game?.fighters[1].skin,1);
    assert.equal(digest(replica.game!,replica.clock,replica.tick,replica.commands),digest(game,clock,tick,log.commands));
  }
});
