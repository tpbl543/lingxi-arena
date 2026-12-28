import { test } from 'node:test';
import assert from 'node:assert/strict';
import { match, step, idle, switchBridge, hz, maxTicks, finished, scoreWait, seats } from '../city/match';
import { rail, midX, gates, prisons, dist, moveRadius } from '../city/map';
import { escortStep } from '../city/route';
test('双塔开场，换桥不丢塔，固定输入可重放及中途恢复', () => {
  const s = match('practice');
  assert.equal(s.towers.length, 4);
  step(s, { ...idle, use: true });
  for (let i = 0; i < 400; i++) step(s, { ...idle, x: 1 });
  s.next = 1;
  switchBridge(s);
  assert.equal(s.towers[0].x, s.players[0].x);
  assert.equal(s.towers[0].y, rail(1, 0, s.players[0].x));
  assert.equal(rail(2, 0, midX), rail(2, 1, midX));
  const restored = structuredClone(s);
  for (const a of [s, restored]) for (let i = 0; i < 300; i++) step(a, { ...idle, x: 1 });
  assert.deepEqual(s, restored);
});
test('部署八秒得两分，十秒后复原', () => {
  const s = match('practice'),
    t = s.towers[0];
  Object.assign(t, { x: gates[2].x, y: gates[2].y });
  for (let i = 0; i < hz * 8; i++) step(s, idle);
  assert.equal(s.scores[0], 2);
  assert.deepEqual(s.objectives[0], { deployments: 1, captures: 0 });
  for (let i = 0; i < hz * 10; i++) step(s, idle);
  assert.equal(t.back, 0);
  assert.equal(t.lock, hz * 10);
});
test('不能抢健康敌塔，停机后需三秒，俘获五秒扣留十五秒', () => {
  const s = match('practice'),
    t = s.towers[2],
    p = s.players[0];
  p.x = t.x - 75;
  const use = { ...idle, use: true };
  step(s, use);
  assert.equal(t.carrier, -1);
  t.down = 600;
  for (let i = 0; i < 179; i++) step(s, use);
  assert.equal(t.carrier, -1);
  step(s, use);
  assert.equal(t.carrier, 0);
  Object.assign(p, { x: prisons[0].x, y: prisons[0].y });
  for (let i = 0; i < hz * 5; i++) step(s, idle);
  assert.equal(s.scores[0], 1);
  assert.deepEqual(s.objectives[0], { deployments: 0, captures: 1 });
  assert.equal(t.back, 15 * hz);
});
test('部署和俘获按受益方计数，同一步多塔得分在恢复后不漏算或重复', () => {
  const s = match('practice', 62, 5);
  for (const t of s.towers) {
    t.stolen = t.id % 2 === 1;
    const target = seats(t)[0];
    t.x = target.x;
    t.y = target.y;
    t.scoreTime = scoreWait(t) - 1;
  }
  const checkpoint = structuredClone(s);
  for (const game of [s, checkpoint]) {
    step(game, idle);
    for (let i = 0; i < 16 * hz; i++) step(game, idle);
    assert.deepEqual(game.scores, [3, 3]);
    assert.deepEqual(game.objectives, [
      { deployments: 1, captures: 1 },
      { deployments: 1, captures: 1 },
    ]);
  }
  assert.deepEqual(checkpoint, s);
});
test('全局计时封顶，重放结果相同', () => {
  const run = () => {
    const s = match('normal', 32);
    for (let i = 0; i < maxTicks && !finished(s); i++) step(s, { ...idle, attack: true });
    return s;
  };
  const s = run();
  assert.deepEqual(run(), s);
  assert.ok(finished(s));
});
import { available, visible } from '../city/match';
import { bushes, canal, mid, move, lanes, L, R, cover, clear, face } from '../city/map';
test('大地图每种桥双向贯通，角色可穿栈道，塔不可穿', () => {
  for (const mode of [0, 1, 2])
    for (const team of [0, 1])
      for (const lane of [0, 1]) {
        const p = { x: face(team, L - 10), y: lanes[lane], lane };
        for (let i = 0; i < 300; i++) move(p, team ? -4 : 4, 0, mode, cover, true);
        assert.ok(face(team, p.x) > R);
        assert.ok(Math.abs(p.y - lanes[mode === 1 ? 1 - lane : lane]) < 0.01);
      }
  for (const heavy of [true, false]) {
    const p = { x: 560, y: mid, lane: 0 };
    for (let i = 0; i < 90; i++) move(p, 4, 0, 0, cover, heavy);
    assert.equal(p.x < canal, heavy);
  }
});
test('两座同队塔近距离共用开炮冷却，出草和搬塔会暴露', () => {
  const s = match('practice'),
    p = s.players[3];
  Object.assign(p, bushes[0]);
  assert.equal(visible(s, p, 0), false);
  s.towers[2].carrier = 3;
  assert.ok(visible(s, p, 0));
  const [a, b] = s.towers;
  b.x = a.x + 10;
  b.y = a.y;
  p.x = a.x + 80;
  p.y = a.y;
  for (let i = 0; i < 56; i++) step(s, idle);
  assert.equal(p.hp, 106);
});
test('掉塔后可用 1.5 秒抢回，再次搬放不能刷塔血', () => {
  const s = match('practice'),
    t = s.towers[0];
  t.stolen = true;
  t.carrier = 3;
  Object.assign(s.players[3], { x: t.x, y: t.y });
  const use = { ...idle, use: true };
  for (let i = 0; i < 89; i++) step(s, use);
  assert.equal(t.carrier, 3);
  step(s, use);
  assert.equal(t.carrier, 0);
  assert.ok(!t.stolen);
  t.hp = 20;
  step(s, idle);
  step(s, use);
  step(s, idle);
  step(s, use);
  assert.equal(t.hp, 20);
});
test('击倒搬运者掉塔，6 秒复活，返场保护禁止夺塔', () => {
  const s = match('practice'),
    t = s.towers[2],
    p = s.players[3];
  Object.assign(p, { x: 540, y: 470, hp: 1 });
  t.carrier = 3;
  t.x = p.x;
  step(s, { ...idle, attack: true });
  assert.equal(t.carrier, -1);
  assert.equal(p.dead, 360);
  for (let i = 0; i < 360; i++) step(s, idle);
  assert.equal(p.dead, 0);
  t.lock = 300;
  t.down = 120;
  s.towers[0].back = 500;
  assert.equal(available(s, s.players[0]), undefined);
});
test('攻击破箱后开路，石墙继续阻挡射线', () => {
  const s = match('practice'),
    p = s.players[0],
    crate = s.walls.find((o) => o.kind === 'crate')!;
  const a = { x: crate.x - 94, y: crate.y },
    b = { x: crate.x + 100, y: crate.y };
  Object.assign(p, a);
  assert.ok(!clear(a, b, s.walls));
  for (let i = 0; i < 80; i++) step(s, { ...idle, aim: crate, attack: true });
  assert.ok(clear(a, b, s.walls));
  assert.ok(!clear({ x: 30, y: 200 }, { x: 300, y: 200 }, s.walls));
});
test('战术指令切换上路和留守，5v5 每队五人', () => {
  const s = match('normal', 8, 5);
  assert.equal(s.players.filter((p) => p.team).length, 5);
  for (let i = 0; i < 530; i++) step(s, { ...idle, order: 1 });
  assert.equal(s.towers[1].carrier, 1);
  assert.ok(s.towers[1].y < mid);
  step(s, { ...idle, order: 3 });
  assert.equal(s.towers[1].carrier, -1);
});
test('护送 AI 分开站位，三人和五人局都不会持续站到搬塔人脚下', () => {
  for (const size of [3, 5] as const) {
    const s = match('normal', 42, size);
    step(s, { ...idle, use: true });
    for (let i = 0; i < 4 * hz; i++) step(s, idle);
    const lead = s.players[0], escort = s.players[2];
    assert.equal(s.towers[0].carrier, lead.id);
    assert.ok(dist(lead, escort) > 70 && dist(lead, escort) < 140);
    if (size === 5) {
      const support = s.players[6];
      assert.ok(dist(lead, support) > 70 && dist(lead, support) < 140);
      assert.ok((support.y - lead.y) * (escort.y - lead.y) < 0);
    }
    const restored = structuredClone(s);
    for (const game of [s, restored]) {
      for (let i = 0; i < 6 * hz; i++) step(game, { ...idle, x: 1, attack: true });
      assert.ok(game.players[0].x > L);
      assert.ok(dist(game.players[0], game.players[2]) > 45);
    }
    assert.deepEqual(s, restored);
  }
});
test('护送时绕开木箱，汇聚桥上不发出会换出口的上下指令', () => {
  const tower = { x: 418, y: 470 };
  const block = { x: 475, y: 390, w: 76, h: 76, kind: 'crate' };
  const p = { x: 380, y: 470 };
  const movement = escortStep(p, tower, 0, false, [block]);
  assert.ok(movement);
  assert.ok(clear(p, { x: p.x + movement.x, y: p.y + movement.y }, [block], moveRadius(false)));
  const center = { x: midX, y: mid };
  assert.deepEqual(escortStep({ x: midX - 64, y: mid }, center, 0, false, []), { x: 0, y: 0 });
});
test('6 分与 8 分钟封盘，桥形不连续重复且间隔在 25 到 35 秒', () => {
  const s = match('practice');
  for (let i = 0; i < 45; i++) {
    assert.notEqual(s.mode, s.next);
    assert.ok(s.switchAt - s.tick >= 25 * hz && s.switchAt - s.tick <= 35 * hz);
    switchBridge(s);
  }
  s.tick = maxTicks - 1;
  step(s, idle);
  assert.ok(finished(s));
  s.tick = 0;
  s.scores[0] = 6;
  step(s, idle);
  assert.equal(s.tick, 0);
});
