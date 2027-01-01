import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, distance } from '../battle.ts';
import { bombRole } from '../bomb-bot.ts';
import { basicRange } from '../powers.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';

const dt = 1 / 60;
function planted(level = 2, size = 3, map = 0, site = 0) {
  const b = new Battle(0, level, undefined, null, {
    mode: 'bomb', size, online: true, map, seed: map * 3 + site + 44, openingCarrier: 0,
  });
  b.time = 10;
  b.timer = 20;
  b.nextIncome = 999;
  const q = b.bomb;
  Object.assign(q, b.sites[site], { site, owner: null });
  const attackers = b.fighters.filter(f => f.team === b.attacking);
  const defenders = b.fighters.filter(f => f.team !== b.attacking);
  for (const f of attackers) Object.assign(f, { human: false, x: q.x - 50, y: q.y + f.id * 15 });
  for (const f of defenders) Object.assign(f, { human: true, x: 3800, y: 1944 });
  return { b, q, attackers, defenders };
}

test('爆破八图双点的守包队员分散站位，近战、远程都能直接攻击装置处的敌人', () => {
  for (let map = 0; map < 8; map++) for (let site = 0; site < 2; site++) {
    const { b, q, attackers } = planted(1 + (map + site) % 3, 5, map, site);
    attackers[0].p = 21;
    attackers[1].p = 22;
    for (let i = 0; i < 180; i++) b.step(dt);
    for (const f of attackers) {
      assert.ok(distance(f, q) <= basicRange(f.p) && b.clearLine(f, q, 6), [map, site, f.id].join('/'));
      assert.ok(attackers.every(a => a === f || distance(a, f) >= 55));
    }
  }
});

test('五人同时到包点只由持工具者拆除，末段其他队员散开掩护', () => {
  for (const level of [1, 2, 3]) {
    const { b, q, attackers, defenders } = planted(level, 5);
    for (const a of attackers) a.dead = true;
    for (const d of defenders) Object.assign(d, { human: false, x: q.x, y: q.y });
    defenders[4].gear[13] = 1;
    b.timer = 2.2;
    for (let i = 0; i < 119; i++) {
      b.step(dt);
      assert.deepEqual(defenders.filter(d => d.action > 0).map(d => d.id), [defenders[4].id]);
    }
    assert.ok(defenders.slice(0, 4).every(d => distance(d, q) > 88));
    b.step(dt);
    assert.equal(b.reason, '拆除成功');
  }
});

test('掩护真人拆除，真人被打断后 AI 接替，主拆阵亡后其余人接手', () => {
  const { b, q, attackers, defenders } = planted();
  const [player, bot, reserve] = defenders;
  for (const d of defenders) Object.assign(d, { x: q.x, y: q.y, human: d === player });
  bot.gear[13] = 1;
  player.action = 0.5;
  player.interact = true;
  const threat = attackers[0];
  Object.assign(threat, { x: q.x - 250, y: q.y });
  bot.p = 21;
  for (const f of [bot, reserve]) {
    assert.equal(bombRole(b, f)?.actor, player);
    b.teamAI(f);
    assert.ok(!f.interact);
  }
  const screen = b.bombGoal(bot, threat);
  assert.ok(screen.x > threat.x && screen.x < player.x && Math.abs(screen.y - player.y) < 1);
  b.stagger(player, 1);
  assert.equal(bombRole(b, reserve)?.actor, bot);
  bot.dead = true;
  b.teamAI(reserve);
  assert.ok(reserve.interact);
  assert.equal(bombRole(b, reserve)?.actor, reserve);
});

test('接包避开原主冷却与隔墙队员，接近后用互动距离接力', () => {
  const { b, q, attackers } = planted();
  const [dropper, behind, open] = attackers;
  Object.assign(q, { site: -1, from: dropper.id, unlock: b.time + 1 });
  Object.assign(dropper, { x: q.x, y: q.y });
  Object.assign(behind, { x: q.x - 75, y: q.y });
  Object.assign(open, { x: q.x + 100, y: q.y });
  b.blocks = [{ x: q.x - 40, y: q.y, w: 18, h: 250, hp: 100 }];
  assert.equal(bombRole(b, behind)?.actor, open);
  for (const f of attackers) b.teamAI(f);
  assert.ok(open.interact && !dropper.interact && !behind.interact);
  b.tickBomb(dt);
  assert.equal(q.owner, open.id);
});

test('春之国中路绕墙跨过横坐标 1450 不在包抄和回援之间反复掉头', () => {
  const { b, q, attackers } = planted(2, 5, 7);
  const [carrier, escort, flank] = attackers;
  Object.assign(q, { site: -1, owner: carrier.id });
  Object.assign(carrier, { x: 1200, y: 727 });
  Object.assign(escort, { x: 1170, y: 717 });
  Object.assign(flank, { x: 1448, y: 2060 });
  Object.assign(b.plan, { site: 0, style: 2, next: 100 });
  b.time = b.roundStart + 5.8;
  b.timer = 79.2;
  const towardMid = b.bombGoal(flank, null);
  flank.x = 1454;
  assert.deepEqual(b.bombGoal(flank, null), towardMid);
  b.time += 0.5;
  const reinforce = b.bombGoal(flank, null);
  assert.ok(distance(reinforce, carrier) < 210);
  flank.x = 1448;
  assert.deepEqual(b.bombGoal(flank, null), reinforce);
});

test('同队不会对同一拆包者连续叠烟', () => {
  const { b, q, attackers, defenders } = planted();
  const [player, ...cover] = defenders;
  for (const a of attackers) a.dead = true;
  Object.assign(player, { x: q.x, y: q.y, action: 0.5, interact: true });
  for (const f of cover) {
    Object.assign(f, { x: q.x + 120, y: q.y, human: false });
    f.gear[4] = 1;
    b.teamAI(f);
  }
  assert.equal(b.grenades.length, 1);
  b.tickGrenades(0.7);
  for (const f of cover) {
    f.nextPlan = 0;
    b.teamAI(f);
  }
  assert.equal(b.clouds.length, 1);
  assert.equal(b.grenades.length, 0);
});

test('末段改走最近据点，守方优先选择预计能及时拆除且不必绕墙的队员', () => {
  const { b, q, attackers, defenders } = planted();
  const [behind, direct, absent] = defenders;
  absent.dead = true;
  Object.assign(behind, { human: false, x: q.x - 130, y: q.y });
  Object.assign(direct, { human: false, x: q.x + 170, y: q.y });
  b.blocks = [{ x: q.x - 75, y: q.y, w: 30, h: 300, hp: 100 }];
  b.timer = 3.7;
  assert.equal(bombRole(b, behind)?.actor, direct);
  assert.equal(bombRole(b, direct)?.rush, true);
  b.plan.site = 1;
  b.plan.style = 2;
  Object.assign(q, { site: -1, owner: attackers[0].id });
  assert.equal(b.bombGoal(attackers[0], null), b.sites[0]);
});

test('看包优先用闪光打断可见读条，烟雾遮挡后不跟踪拆除者位置或投掷', () => {
  const { b, q, attackers, defenders } = planted();
  const f = attackers[0], d = defenders[0];
  Object.assign(f, { x: q.x + 150, y: q.y, hp: 35, p: 21 });
  f.gear[4] = f.gear[5] = 1;
  Object.assign(d, { x: q.x, y: q.y, action: 0.25 });
  b.clouds.push({ x: q.x, y: q.y, r: 120, life: 5 });
  const expected = b.bombGoal(f, null);
  assert.ok(distance(expected, q) < 90);
  for (const dy of [-55, 55]) {
    d.y = q.y + dy;
    assert.deepEqual(b.bombGoal(f, d), expected);
    b.teamAI(f);
    assert.equal(b.grenades.length, 0);
  }
  b.clouds = [];
  f.nextPlan = 0;
  b.teamAI(f);
  assert.equal(b.grenades[0]?.i, 5);
  assert.equal(f.gear[4], 1);
});

test('读条中恢复检查点后，同步步数、走位、拆除结果与随机流一致', () => {
  const { b, q, attackers, defenders } = planted(3);
  for (const a of attackers) a.dead = true;
  for (const d of defenders) Object.assign(d, { human: false, x: q.x, y: q.y });
  for (let i = 0; i < 50; i++) b.step(dt);
  const copy = restore(checkpoint(b));
  for (let i = 0; i < 135; i++) {
    b.step(dt);
    copy.step(dt);
  }
  assert.equal(copy.reason, '拆除成功');
  assert.equal(canonical(logicalState(copy)), canonical(logicalState(b)));
});

test('入门和新手仍用原本爆破决策', () => {
  for (const level of [4, 0]) {
    const { b, q, attackers } = planted(level);
    const f = attackers[1];
    assert.equal(bombRole(b, f), null);
    assert.ok(Math.abs(distance(b.bombGoal(f, null), q) - 210) < 1e-6);
  }
});
