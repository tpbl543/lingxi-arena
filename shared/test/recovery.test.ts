import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Timeline, initialClock, digest } from '../lockstep/timeline.ts';
import { Receiver } from '../lockstep/receiver.ts';
import { createGame, stepGame } from '../simulation/kernel.ts';
import { sample, setup, modes } from './scenario.ts';
import { checkpointID } from '../lockstep/batch.ts';
import { load } from '../lockstep/checkpoint.ts';

for (const mode of modes)
  test(mode + ' 掉线追帧、版本和摘要检查', () => {
    const config = setup(mode, false);
    const game = createGame(config, 25);
    const log = new Timeline(config, 25, false);
    let clock = initialClock(game);
    let peer = new Receiver();
    for (const packet of log.recover(0)) peer.decode(packet);
    for (let tick = 1; tick <= 1456 && !game.rank; tick++) {
      const inputs = log.take({ 0: sample('fire', tick, 0) }, log.initial);
      clock = stepGame(game, clock, inputs);
      if (tick % 4 && !game.rank) continue;
      const packet = log.flush(game, clock)!;
      peer.decode(packet);
      if ([124, 724, 964, 1444].includes(tick)) {
        const packets = log.recover(0);
        const wrong = packets[0].slice();
        wrong[1]++;
        assert.throws(() => new Receiver().decode(wrong));
        if (tick >= 720) {
          assert.equal(packets[1][0], checkpointID);
          assert.throws(() => load(packets[1].slice(0, 10)));
          const guest = new Receiver(false);
          guest.decode(packets[0]);
          guest.decode(packets[1]);
          assert.ok(guest.replica.tick > 0);
        }
        peer = new Receiver();
        for (const frame of packets) peer.decode(frame);
        assert.throws(() => peer.decode(packet));
      }
      if (tick % 180 === 0 || tick === 1456)
        assert.equal(
          digest(game, clock, tick, log.commands),
          digest(peer.replica.game!, peer.replica.clock, tick, peer.replica.commands),
        );
    }
  });

import { save } from '../lockstep/checkpoint.ts';
import { groupHistory, readHistory, historyID } from '../lockstep/history.ts';
import { isWorldFrame, worldView } from '../snapshot.ts';

test('未更新的主持端保持原倒计时摘要，不展示限时撤回入口', () => {
  const config = setup('bomb', false);
  config.shopRefund = true;
  const game = createGame(config, 25);
  const f = game.me;
  game.shoppingStep(10, .2, {keys:['buy1']});
  assert.deepEqual(game.refunds, {0:[{item:1,price:550,hp:f.hp}]});
  assert.equal(worldView(game, 9.8, 0).state.refunds, undefined);
  game.shoppingStep(8, .2, {keys:['refund']});
  assert.deepEqual(game.refunds, {0:[]});
  assert.equal(f.gold, 850);
});

test('购物重连恢复撤回记录，分席只投影自己的最后一件，旧房间不启用', () => {
  const config = setup('bomb', false);
  assert.equal(createGame(config, 25).refunds, undefined);
  config.shopRefund = 'timed';
  const game = createGame(config, 25);
  const log = new Timeline(config, 25);
  let clock = initialClock(game);
  function batch(key: string) {
    for (let i = 0; i < 4; i++) {
      const inputs = log.take(i ? {} : { 1: {...sample('idle', 0, 1), keys:[key]} }, log.initial);
      clock = stepGame(game, clock, inputs);
    }
    return log.flush(game, clock)!;
  }
  batch('buy1');
  assert.equal(game.fighters[1].gold, 300);
  assert.deepEqual(worldView(game, clock, 0).state.refunds, {});
  assert.deepEqual(worldView(game, clock, 1).state.refunds, game.refunds);
  const point = load(save(game, log.tick, clock, log.commands.control, log.commands.held));
  assert.deepEqual(point.game.refunds, game.refunds);
  const remote = new Receiver();
  for (const packet of log.recover(1)) remote.decode(packet);
  assert.deepEqual(remote.replica.game!.refunds, game.refunds);
  remote.decode(batch('refund'));
  const sim = remote.replica;
  assert.equal(sim.game!.fighters[1].gold, 850);
  assert.equal(digest(game, clock, log.tick, log.commands), digest(sim.game!, sim.clock, sim.tick, sim.commands));
  while (clock > 0) remote.decode(batch(''));
  remote.decode(batch('buy1'));
  assert.equal(worldView(game, clock, 1).state.refunds?.[1]?.[0].price, 550);
  assert.deepEqual(worldView(game, clock, 0).state.refunds, {});
  const restored = load(save(game, log.tick, clock, log.commands.control, log.commands.held));
  assert.deepEqual(restored.game.refunds, game.refunds);
  const peer = new Receiver();
  for (const packet of log.recover(1)) peer.decode(packet);
  peer.decode(batch('refund'));
  assert.equal(peer.replica.game!.fighters[1].gold, 850);
  assert.equal(digest(game, clock, log.tick, log.commands),
    digest(peer.replica.game!, peer.replica.clock, peer.replica.tick, peer.replica.commands));
  peer.decode(batch('buy1'));
  for (let i = 0; i < 15; i++) peer.decode(batch(''));
  assert.deepEqual(worldView(game, clock, 1).state.refunds, {});
  peer.decode(batch('refund'));
  assert.equal(game.fighters[1].gold, 300);
  assert.equal(digest(game, clock, log.tick, log.commands),
    digest(peer.replica.game!, peer.replica.clock, peer.replica.tick, peer.replica.commands));
});

test('休闲本机检查点只补发缺失批次，冷加入按块压缩，拒绝远端注入检查点',()=>{
  const cfg=setup('tower',true);
  const log=new Timeline(cfg,52,true);
  const original=new Receiver();
  original.decode(log.recover(1)[0]);
  const sim=original.replica;
  let local: Uint8Array | undefined;
  for(let t=4;t<=760;t+=4) {
    for(let j=0;j<4;j++)log.take({0:sample('fire',t,0)},log.initial);
    original.decode(log.flush(undefined,0)!);
    if(t===720)local=save(sim.game!,t,sim.clock,sim.commands.control,sim.commands.held);
  }
  assert.ok(local);
  const resumed=new Receiver(true,local);
  const [boot,...rest]=log.recover(1,720);
  assert.equal(rest.length,10);
  assert.equal(log.recover(1,1440).length,191);
  assert.throws(()=>new Receiver().decode(boot));
  resumed.decode(boot);
  assert.throws(()=>resumed.decode(local!));
  for(const packet of rest) resumed.decode(packet);
  const cold=new Receiver();
  const [start,...raw]=log.recover(1);
  cold.decode(start);
  const groups=groupHistory(raw);
  assert.equal(groups[0][0],historyID);
  assert.throws(()=>readHistory(groups[0].subarray(0,5)));
  for(const packet of groups)
    for(const batch of packet[0]===historyID?readHistory(packet):[packet]) cold.decode(batch);
  for(const peer of [cold.replica,resumed.replica]){
    assert.equal(peer.tick,760);
    assert.equal(digest(peer.game!,peer.clock,peer.tick,peer.commands),digest(sim.game!,sim.clock,sim.tick,sim.commands));
  }
});

test('卧底各席按共同种子模拟，只向本地界面投影自己的提示',()=>{
  const cfg=setup('spy',true);
  const log=new Timeline(cfg,2527);
  const game=createGame(cfg,2527);
  for(const slot of cfg.seats.keys()){
    const peer=new Receiver();
    const view=peer.decode(log.recover(slot)[0])!;
    assert.ok(isWorldFrame(view));
    assert.ok(view.personal && view.caseFile);
    const spies=game.secret!.spies;
    assert.equal(view.personal.agent,spies.includes(slot));
    assert.deepEqual(view.personal.partners,spies.includes(slot)?spies:[]);
    const before=digest(peer.replica.game!,3,0,peer.replica.commands);
    view.caseFile.down[slot]=true;
    view.personal.partners.push(99);
    assert.equal(digest(peer.replica.game!,3,0,peer.replica.commands),before);
  }
});
