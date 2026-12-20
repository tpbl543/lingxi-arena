import test from 'node:test';
import assert from 'node:assert/strict';
import { Battle, type Fighter, type Point } from '../battle.ts';
import { arenas } from '../maps.ts';
import { CAST } from '../powers.ts';
import { rules, validFreight, job, threatened, beacon, freightBot, freightKey, dropFreight } from '../freight.ts';
import { capacity, FrameDecoder, FrameEncoder, packInput, unpackInput } from '../protocol.ts';
import { encodeWorld } from '../snapshot.ts';

function game(firstSide = 0, map = 0) {
  const b = new Battle(0, 1, () => {}, CAST, { mode: 'freight', online: true, firstSide, map });
  for (const f of b.fighters) f.human = true;
  assert.ok(b.freight);
  return b as Battle & Required<Pick<Battle, 'freight'>>;
}
function move(f: Fighter, p: Point, offset = 0) {
  f.x = p.x + offset;
  f.y = p.y;
}
function hold(b: Battle, n: number, slot = -1) {
  for (let i = 0; i < n; i++)
    b.step(
      1 / 60,
      { interact: slot === 0, aim: { x: 3600, y: b.me.y } },
      slot > 0 ? { [slot]: { interact: true } } : {},
    );
}
function take() {
  const b = game();
  b.blocks = [];
  move(b.me, b.freight.parcels[0].from);
  hold(b, 26, 0);
  assert.equal(b.freight.parcels[0].owner, 0);
  hold(b, 122);
  return b;
}
test('亡命快递九图、三种首席，十人分组，出生和目标可达', () => {
  for (const [i] of arenas.entries())
    for (const team of [0, 1, 2]) {
      const b = game(team, i),
        s = b.freight;
      assert.equal(capacity(b), 10);
      assert.deepEqual(
        [0, 1, 2].map((k) => b.fighters.filter((f) => f.team === k).length),
        [4, 4, 2],
      );
      assert.equal(b.me.team, team);
      assert.ok(validFreight(s));
      for (const p of [...b.fighters, s.market, s.garage, ...s.parcels.flatMap((q) => [q.from, q.to])])
        assert.ok(!b.blocks.some((o) => Math.abs(p.x - o.x) < o.w / 2 + 18 && Math.abs(p.y - o.y) < o.h / 2 + 18));
    }
});
test('椎罗地宫是亡命快递专属复杂地图，其他模式不能载入', () => {
  const b = game(0, 8);
  assert.equal(b.map, 8);
  assert.equal(arenas[8].name, '椎罗地宫');
  assert.equal(arenas[8].freightOnly, true);
  assert.ok(b.blocks.length > 50);
  assert.deepEqual(b.freight.parcels[0].from, { x: 470, y: 680 });
  assert.deepEqual(b.freight.parcels[0].to, { x: 3418, y: 680 });
  assert.deepEqual(b.freight.parcels[1].from, { x: 470, y: 3208 });
  assert.deepEqual(b.freight.market, { x: 3260, y: 1944 });
  assert.deepEqual(b.freight.garage, { x: 1944, y: 3430 });
  const solo = new Battle(0, 1, () => {}, CAST, { mode: 'solo', map: 8 });
  assert.equal(solo.map, 0);
});

test('盗贼不能击杀或捡普通掉件，离开范围和交接打断偷盗，背后读条缩短', () => {
  const b = take(),
    [f, t, , ally] = b.fighters,
    q = b.freight.parcels[0];
  move(t, f, 95);
  assert.equal(job(b, t)?.duration, rules.steal);
  hold(b, 24, 1);
  assert.ok(threatened(b, f));
  t.x += 300;
  hold(b, 1, 1);
  assert.equal(t.action, 0);
  move(t, f, -95);
  assert.equal(job(b, t)?.duration, rules.steal * 0.75);
  hold(b, 22, 1);
  move(ally, f, 40);
  b.step(1 / 60, { keys: ['g'] }, { 1: { interact: true } });
  assert.equal(t.action, 0);
  assert.equal(q.owner, ally.id);
  b.hit(ally, t, 1e5);
  assert.equal(ally.hp, 1);
  b.hit(ally, b.fighters[2], 1e5);
  assert.equal(q.owner, null);
  move(t, ally);
  assert.equal(job(b, t), null);
  hold(b, 12 * 60 + 2);
  assert.ok(!ally.dead);
});
test('偷盗后定时暴露位置，销赃到五分立即结算，失败阵营不获金牌', () => {
  const b = take(),
    [f, t] = b.fighters,
    s = b.freight,
    q = s.parcels[0];
  move(t, f, -84);
  hold(b, Math.ceil(45 * rules.steal), 1);
  assert.equal(q.owner, 1);
  assert.equal(s.people[1].thefts, 1);
  move(t, s.market);
  hold(b, 1);
  assert.equal(beacon(b, f, q), null);
  hold(b, 481);
  assert.deepEqual(beacon(b, f, q), q.lastPing);
  b.score[1] = 4;
  hold(b, 46, 1);
  assert.equal(b.winner, 1);
  assert.equal(b.bestPlayer()?.team, 1);
  assert.equal(b.me.rank, 2);
});
test('交易仅计一次，保单防采样，运输车可被摧毁，第三份新样本可再启动车辆', () => {
  const b = take(),
    [f, t, clerk] = b.fighters,
    s = b.freight,
    q = s.parcels[0];
  move(clerk, f, 60);
  b.score[2] = 2;
  b.step(1 / 60, { keys: ['3', 'deal1', 'deal2'] });
  assert.equal(b.score[2], 3);
  assert.equal(s.people[2].sales, 1);
  assert.ok(q.insured && s.truck);
  b.damageUnit(s.truck, 1e5, clerk);
  assert.equal(s.truck.hp, rules.truckHP);
  b.damageUnit(s.truck, 1e5, t);
  hold(b, 1);
  assert.equal(b.score[2], 2);
  assert.equal(s.truck, null);
  dropFreight(b, f);
  assert.ok(q.safeUntil > b.time);
  assert.equal(job(b, clerk), null);
  hold(b, 301);
  assert.equal(job(b, clerk), null);
  hold(b, 26, 0);
  freightKey(b, f, '3');
  assert.equal(b.score[2], 2);
  move(f, s.parcels[0].to);
  hold(b, 46, 0);
  assert.equal(b.score[0], 1);
  assert.ok(!s.parcels[0].sampled);
  move(f, s.parcels[1].from);
  hold(b, 26, 0);
  dropFreight(b, f);
  move(clerk, f, 40);
  hold(b, 90, 2);
  b.hit(clerk, f, 5);
  hold(b, 1, 2);
  assert.equal(clerk.action, 0);
  hold(b, 200, 2);
  assert.equal(s.launches, 2);
  hold(b, rules.escape * 60 + 2);
  assert.equal(b.winner, 2);
});
test('AI 体力紧张时交给前方队友，避免原地反复传件', () => {
  const b = take(),
    [f, t, , ally] = b.fighters;
  move(t, f, -84);
  move(ally, f, 140);
  hold(b, 24, 1);
  f.energy = 25;
  f.think = 0;
  freightBot(b, f, 1 / 60);
  assert.equal(b.freight.parcels[0].owner, ally.id);
  freightKey(b, ally, 'g');
  assert.equal(b.freight.parcels[0].owner, ally.id);
});
test('新指令与快照可往返，基准丢失拒绝增量帧，重连和结算取全量', () => {
  const b = take();
  const keys = ['deal1', 'deal2', 'g', '3'];
  assert.deepEqual(
    unpackInput(
      packInput({ keys, mx: 0, my: 0, interact: true, aim: null, attack: false, sprint: false, casts: {} }),
    ).keys,
    keys,
  );
  const enc = new FrameEncoder(),
    dec = new FrameDecoder();
  const packet = (tick: number) => enc.encode(JSON.parse(encodeWorld(b, 0)), tick);
  const first = packet(1);
  assert.ok(dec.decode(first));
  move(b.me, b.freight.parcels[0].to);
  hold(b, 2);
  const delta = packet(3);
  assert.equal(new FrameDecoder().decode(delta), undefined);
  assert.deepEqual(dec.decode(delta), JSON.parse(encodeWorld(b, 0)));
  enc.reset();
  assert.ok(new FrameDecoder().decode(packet(4)));
  b.score[0] = 4;
  hold(b, 46, 0);
  assert.equal(b.winner, 0);
  assert.ok(new FrameDecoder().decode(packet(51))?.result);
  b.freight.parcels[0].owner = 12;
  assert.ok(!validFreight(b.freight));
});
