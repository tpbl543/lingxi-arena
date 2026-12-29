import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../simulation/kernel.ts';
import { load, save } from '../lockstep/checkpoint.ts';
import { logicalState, canonical } from '../simulation/state.ts';
import { POWERS } from '../powers.ts';
import { setup } from './scenario.ts';
import { W, H } from '../city/map.ts';
import { WORLD } from '../maps.ts';
import { carryingCity, cityTarget, validCity } from '../city/objectives.ts';
import { gates, prisons } from '../city/arena.ts';
import { packInput, unpackInput } from '../protocol.ts';
import { stop } from '../input.ts';

const dt=1/60;
function fixture(mode:'tower'|'city',power=0) {
  const config=setup(mode,true);
  config.seats[0]!.p=power;
  const b=createGame(config,223);
  b.blocks=[]; b.brush=[]; b.camps=[]; b.items=[];
  const f=b.me;
  Object.assign(f,{x:520,y:972,energy:100,charge:100});
  Object.assign(b.fighters[1],{x:620,y:972,ghost:0,shield:0,p:1});
  b.drop({x:640,y:972},'hp');
  return b;
}
test('双港与推塔共用地图尺寸，所有角色 Q E R、觉醒、普攻使用相同战斗路径',()=>{
  assert.deepEqual([W,H],[WORLD,WORLD]);
  for(const [power,card] of POWERS.entries()){
    for(const key of ['q','e','r','t','attack']){
      const sample=(mode:'tower'|'city')=>{
        const b=fixture(mode,power),f=b.me;
        const aim={x:620,y:972};
        const input=unpackInput(packInput({...stop,aim,attack:key==='attack',keys:key==='attack'?[]:[key],casts:{[key]:aim}}));
        b.control(f,input);
        if(key==='r'){
          assert.ok(f.windup,card.name+' R 起手');
          for(let n=0;n<60&&f.windup;n++){b.time+=dt;b.tickCasting(f,dt)}
          assert.ok(f.ultTime>0,card.name+' R 释放');
        }
        if(key==='t')assert.ok(f.awake>0,card.name+' 觉醒');
        if(key==='attack')assert.ok(f.attack>0,card.name+' 普攻');
        if('qer'.includes(key))assert.ok(f.cd['qer'.indexOf(key)]>0,card.name+' '+key);
        return [f.energy,f.cd,f.awake,f.ultTime,f.charge,f.attack,b.shots.map(s=>[s.type,s.vx,s.vy]),b.doubles.length,b.beasts.length,b.fields.length];
      };
      assert.deepEqual(sample('city'),sample('tower'),card.name+' '+key);
    }
  }
});
test('双港搬塔、部署、抢夺、计分与中途恢复',()=>{
  const b=createGame(setup('city',true),77);
  assert.ok(validCity(b.city,10));
  const use=unpackInput(packInput({...stop,keys:['cityUse']}));
  b.tick(dt,use,{});
  assert.equal(carryingCity(b,b.me)?.id,0);
  const gate=gates.find(g=>g.team===1)!;
  b.me.x=gate.x;b.me.y=gate.y;
  b.tick(dt,stop,{});
  b.tick(dt,use,{});
  const copy=load(save(b,3,0,1023,{})).game;
  for(const game of [b,copy]) {
    for(let i=0;i<480;i++)game.tick(dt,stop,{});
    assert.deepEqual(game.score,[2,0]);
    const t=game.city!.towers[2];
    game.me.x=t.x;game.me.y=t.y;
    game.damageUnit(t,1000,game.me);
    for(let i=0;i<180;i++)game.tick(dt,{interact:true},{});
    assert.equal(carryingCity(game,game.me)?.id,2);
    game.me.x=prisons[0].x;game.me.y=prisons[0].y;
    for(let i=0;i<300;i++)game.tick(dt,stop,{});
    assert.deepEqual(game.score,[3,0]);
  }
  assert.equal(canonical(logicalState(b)),canonical(logicalState(copy)));
});

test('修复后立即用普攻击停，防夺保护清零，可直接长按夺塔并从中途恢复', () => {
  const b = createGame(setup('city', true), 77);
  const tower = b.city!.towers[2];
  Object.assign(b.me, { x: tower.x - 88, y: tower.y });
  const held = unpackInput(packInput({ ...stop, interact: true }));
  const run = (game: typeof b, frames: number, input = held) => {
    for (let i = 0; i < frames; i++) game.tick(dt, input, {});
  };
  b.damageUnit(tower, 1000, b.me);
  run(b, 600, stop);
  assert.equal(tower.lock, 10);
  assert.equal(cityTarget(b, b.me), null);
  assert.equal(cityTarget(b, b.me, 'protected'), tower);
  const fire = unpackInput(packInput({ ...stop, attack: true, heading: 0 }));
  let elapsed = 0;
  while (!tower.down && elapsed < 300) {
    run(b, 1, fire);
    elapsed++;
  }
  assert.ok(tower.down > 9.9);
  assert.equal(tower.lock, 0);
  assert.equal(cityTarget(b, b.me), tower);
  assert.equal(cityTarget(b, b.me, 'protected'), null);
  run(b, 60);
  assert.ok(Math.abs(b.city!.players[0].hold - 1) < 1e-8);
  const copy = load(save(b, 660 + elapsed, 0, 1023, { 0: held })).game;
  for (const game of [b, copy]) {
    const t = game.city!.towers[2];
    const p = game.city!.players[0];
    run(game, 1, stop);
    assert.equal(p.hold, 0);
    run(game, 179);
    assert.equal(t.carrier, -1);
    run(game, 1);
    assert.equal(t.carrier, game.me.id);
    assert.ok(t.stolen);
    assert.equal(p.hold, 0);
  }
  assert.equal(canonical(logicalState(b)), canonical(logicalState(copy)));
});

test('返场保护还剩整整 10 秒时击停，蓝红双方都能在第 180 步夺走敌塔', () => {
  for (const seat of [0, 1]) {
    const b = createGame(setup('city', true), 77);
    const f = b.fighters[seat];
    const t = b.city!.towers.find(t => t.team !== f.team)!;
    t.back = dt;
    b.tick(dt, stop, {});
    assert.equal(t.lock, 10);
    Object.assign(f, { x: t.x + (f.team ? 88 : -88), y: t.y });
    b.damageUnit(t, 1000, f);
    assert.equal(t.lock, 0);
    assert.equal(t.down, 10);
    const hold = { ...stop, interact: true };
    for (let i = 0; i < 180; i++) {
      assert.equal(t.carrier, -1);
      b.tick(dt, seat === 0 ? hold : stop, { [seat]: hold });
    }
    assert.equal(t.carrier, seat);
    assert.equal(t.team, f.team);
    assert.ok(t.stolen);
  }
});
