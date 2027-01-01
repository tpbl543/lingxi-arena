import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, type Fighter } from '../battle.ts';
import { UDON } from '../doubles.ts';
import { freightBot, rules } from '../freight.ts';
import { freightPlan, seenCarrier } from '../freight-bot.ts';
import { load, save } from '../lockstep/checkpoint.ts';
import { canWalk } from '../navigation.ts';
import { canonical, logicalState } from '../simulation/state.ts';

function scene(alive: number[], level = 1) {
  const b = new Battle(0, level, undefined, null, { mode: 'freight', online: true, seed: 282 });
  b.blocks = [];
  b.brush = [];
  b.items = [];
  for (const f of b.fighters)
    Object.assign(f, { dead: !alive.includes(f.id), human: false, respawn: 300, x: 1700, y: 1400, p: 0, think: 0, cd: [10, 10, 10] });
  const s = b.freight!, [q, other] = s.parcels;
  other.ready = 30;
  return { b, s, q, other };
}

function carry(b: Battle, f: Fighter) {
  Object.assign(b.freight!.parcels[0], { x: f.x, y: f.y, owner: f.id, stolen: f.team === 1, nextPing: 8 });
}

test('普通以上各阵营按出生位置分走两线，首席轮换后仍有人接件、护送和截件', () => {
  for (const level of [1, 2, 3]) for (const rotation of [0, 1, 2, 3, 4]) {
    const b = new Battle(0, level, undefined, null, { mode: 'freight', online: true, seed: 77, rotation, firstSide: 2 });
    for (const f of b.fighters) f.human = false;
    for (const side of [0, 1, 2]) {
      const team = b.fighters.filter(f => f.team === side);
      const plans = team.map(f => freightPlan(b, f, 0));
      for (const lane of [0, 1]) {
        const chosen = plans.filter(p => p.target.lane === lane);
        assert.equal(chosen.length, team.length / 2);
        assert.equal(chosen.filter(p => !p.support).length, 1);
      }
    }
  }
});

test('盗贼在公开路线后段截件，主手接近时避开侦察窗口使用隐身', () => {
  for (const scan of [0, 2]) {
    const { b, q } = scene([0, 1, 7]);
    const [carrier, thief, , , , , , guard] = b.fighters;
    const ambush = freightPlan(b, thief, 0);
    assert.equal(ambush.target, q);
    assert.ok(ambush.goal.x > (q.from.x + q.to.x) / 2);
    carrier.scan = scan;
    carrier.x += 250;
    guard.x -= 70;
    carry(b, carrier);
    for (const f of [thief, guard]) freightBot(b, f, 1 / 60);
    assert.equal(!!thief.invis, !scan);
    assert.ok(!guard.invis);
  }
});

test('盗贼赶路预留体力，出现持件人、掉包或撤离时恢复冲刺', () => {
  for (const phase of ['ambush', 'intercept', 'pickup', 'escape']) {
    const { b, q } = scene([0, 1]);
    const [courier, thief] = b.fighters;
    thief.energy = 40;
    courier.x += 350;
    if (phase === 'intercept') carry(b, courier);
    if (phase === 'pickup') Object.assign(q, { x: courier.x, y: courier.y, stolen: true, dropped: 1 });
    if (phase === 'escape') carry(b, thief);
    freightBot(b, thief, 1 / 60);
    assert.ok(thief.mx > 0, phase);
    assert.equal(thief.sprint, phase !== 'ambush', phase);
  }
});

test('护卫从没有墙体的一侧接应真人，优先攻击正在偷盗的敌人', () => {
  const { b, q, s } = scene([0, 1, 4, 6]);
  const [carrier, thief, , , other, , guard] = b.fighters;
  Object.assign(carrier, { human: true, vx: 180 });
  carry(b, carrier);
  Object.assign(guard, { x: 1780, y: 1440 });
  Object.assign(thief, { x: 1620, action: 0.4 });
  s.people[thief.id].job = q.serial + '/偷盗/' + carrier.id;
  Object.assign(other, { x: 1800, y: 1540 });
  b.blocks.push({ x: 1815, y: 1335, w: 40, h: 40, hp: 100 });
  const plan = freightPlan(b, guard, 0);
  assert.equal(plan.owner, carrier);
  assert.ok(plan.goal.x > carrier.x && plan.goal.y > carrier.y && canWalk(b, carrier, plan.goal));
  freightBot(b, guard, 1 / 60);
  assert.equal(guard.focus, thief.id);
  assert.ok(guard.aim.x < guard.x);
  assert.equal(guard.interact, false);
  assert.equal(q.owner, carrier.id);
});

test('一人停火贴身偷盗，另一人掩护。移动中不会因反复更换主手中断读条', () => {
  const { b, q, s } = scene([0, 1, 7]);
  const [carrier, thief, , , , , , guard] = b.fighters;
  carrier.human = true;
  carry(b, carrier);
  thief.x -= 68;
  guard.x -= 132;
  b.step(1 / 60, { mx: 1, aim: q.to });
  assert.ok(thief.interact && thief.action > 0 && !thief.attack);
  assert.ok(!guard.interact && guard.attack > 0);
  for (let i = 1; i <= rules.steal * 60 && q.owner === carrier.id; i++)
    b.step(1 / 60, { mx: 1, aim: q.to });
  assert.equal(q.owner, thief.id);
  assert.equal(s.people[thief.id].thefts, 1);
  assert.equal(s.people[guard.id].attempts, 0);
});

test('看不到失窃携带者时只去历史信号或黑市，隐藏位置、速度、隐身者身份不影响行为', () => {
  for (const level of [4, 0, 1, 2, 3]) {
    const trial = (slot: number, sign: number) => {
      const { b, s, q } = scene([0, 1, 4], level);
      const f = b.me;
      for (const v of [b.fighters[1], b.fighters[4]]) Object.assign(v, { x: 1700 + 225 * sign, vx: -sign * 210, invis: 3 });
      carry(b, b.fighters[slot]);
      q.lastPing = { x: 2200, y: 1800 };
      s.people[f.id].radar = 10;
      assert.equal(seenCarrier(b, f, q), undefined);
      freightBot(b, f, 1 / 60);
      assert.equal(b.shots.length, 0);
      assert.ok(f.mx > 0 && f.my > 0);
      return [f.mx, f.my, f.aim, f.sprint, f.focus, f.interact];
    };
    assert.deepEqual(trial(1, 1), trial(4, -1));
  }
});

test('盗贼按可见的持件影像接近，侦察后才识破近处的乌冬分身', () => {
  const { b, q } = scene([0, 1]);
  const [carrier, thief] = b.fighters;
  carrier.p = UDON;
  carrier.cd.fill(0);
  thief.x += 250;
  carry(b, carrier);
  assert.ok(b.cast(carrier, 0, thief));
  const [copy] = b.doubles;
  assert.equal(seenCarrier(b, thief, q), copy);
  thief.scan = 1;
  assert.equal(seenCarrier(b, thief, q), carrier);
  carrier.x = 3200;
  assert.equal(seenCarrier(b, thief, q), undefined);
});

test('超市放弃已采样的线路，真人读条时另一人留在附近掩护，交互只计一次', () => {
  const { b, q, s, other } = scene([2, 5]);
  const clerk = b.fighters[2], guard = b.fighters[5];
  other.sampled = true;
  other.ready = 0;
  clerk.human = true;
  b.time = 10;
  Object.assign(q, { x: clerk.x, y: clerk.y, dropped: 8 });
  guard.x += 55;
  // 真人已经开始读条，AI 在下一步做决定。
  guard.think = 2 / 60;
  for (let i = 0; i < rules.scan * 60; i++) {
    b.step(1 / 60, {}, { [clerk.id]: { interact: true } });
    assert.ok(!guard.interact);
  }
  assert.equal(s.people[clerk.id].scans, 1);
  assert.equal(s.people[guard.id].scans, 0);
  assert.equal(b.score[2], 1);
});

test('普通以上不轻易交出最后一份货样，临近胜点时可用地下通道抢先销赃', () => {
  for (const race of [false, true]) {
    const { b, s, q } = scene([1, 2]);
    const thief = b.fighters[1];
    carry(b, thief);
    b.score = [0, race ? rules.goal - 1 : 0, rules.samples - 1];
    const x = thief.x;
    freightBot(b, thief, 1 / 60);
    assert.equal(!!s.truck, race);
    assert.equal(q.sampled, race);
    assert.equal(thief.x > x, race);
  }
});

test('载货者继续送达，空手队员在射程内拦车，店员分守两翼', () => {
  const { b, s, q } = scene([0, 2, 3, 5, 6, 8]);
  const [carrier, , clerk, attacker, , partner] = b.fighters;
  carry(b, carrier);
  const truck = { ...s.garage, team: 2, r: 64, hp: rules.truckHP, max: rules.truckHP, until: rules.escape };
  s.truck = truck;
  Object.assign(attacker, { x: truck.x - 140, y: truck.y });
  assert.equal(freightPlan(b, carrier, 0).goal, q.to);
  assert.ok(freightPlan(b, attacker, 1).defend);
  const left = freightPlan(b, clerk, 0), right = freightPlan(b, partner, 1);
  assert.ok(left.defend && right.defend);
  assert.ok((left.goal.y - truck.y) * (right.goal.y - truck.y) < 0);
  freightBot(b, attacker, 1 / 60);
  assert.deepEqual(attacker.aim, { x: truck.x, y: truck.y });
  assert.equal(attacker.mx, 0);
  assert.equal(attacker.my, 0);
  for (let i = 0; i < 20; i++) b.moveShots(1 / 60);
  assert.ok(truck.hp < rules.truckHP);
});

test('地宫持件人绕过墙角后完成送达，中途恢复的步号及摘要一致', () => {
  const b = new Battle(0, 1, undefined, null, { mode: 'freight', online: true, seed: 222, map: 8 });
  for (const f of b.fighters) Object.assign(f, { human: false, dead: f !== b.me, respawn: 100 });
  const q = b.freight!.parcels[0];
  Object.assign(b.me, b.freight!.garage);
  carry(b, b.me);
  assert.ok(!canWalk(b, b.me, q.to));
  for (let i = 0; i < 120; i++) b.step(1 / 60);
  const restored = load(save(b, 120, 0, 0, {})).game;
  for (const game of [b, restored]) {
    for (let i = 120; i < 30 * 60 && !game.score[0]; i++) game.step(1 / 60);
    assert.equal(game.score[0], 1);
  }
  assert.equal(restored.time, b.time);
  assert.equal(canonical(logicalState(restored)), canonical(logicalState(b)));
});
