import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle, distance, touchRect, type Entity, type Point } from '../battle.ts';
import { Dispatch } from '../dispatch/match.ts';
import { load, save } from '../lockstep/checkpoint.ts';
import { supportsMap } from '../maps.ts';
import { canWalk } from '../navigation.ts';
import { canonical, logicalState } from '../simulation/state.ts';
import { lowerOrigin, walkRadius, worldSize } from '../world.ts';

const point = (x: number, y: number) => ({ x, y });
const wall = (x: number, y: number, w: number, h: number) => ({ x, y, w, h, hp: 400 });
const goal = point(1000, 1200);
function room(blocks: Entity[], from = point(300, 900)) {
  const b = new Battle(0, 1, undefined, null, { seed: 7 });
  b.blocks = blocks;
  b.items = [];
  Object.assign(b.me, from, { human: false });
  return b;
}
function passage(width: number) {
  const top = 1026 - width / 2, bottom = 1026 + width / 2;
  return room([
    wall(600, top / 2, 90, top),
    wall(600, (worldSize + bottom) / 2, 90, worldSize - bottom),
  ]);
}

// Fixed goals isolate path finding from changes of target, weapons and dodges.
// Apply only a direction. Battle.walk runs normal speed, bounds and collisions.
function steer(b: Battle, target: Point) {
  const f = b.me, p = b.waypoint(f, target);
  const length = Math.max(1, distance(f, p));
  const mx = (p.x - f.x) / length, my = (p.y - f.y) / length;
  const reverse = f.mx * mx + f.my * my < -0.15;
  f.mx = mx;
  f.my = my;
  return reverse;
}
function run(b: Battle, target: Point, limit: number, interval = 10) {
  const f = b.me;
  let turns = 0, length = 0;
  for (let i = 0; i < limit; i++) {
    b.time = i / 60;
    if (i % interval === 0 && steer(b, target)) turns++;
    const prev = point(f.x, f.y);
    b.walk(f, 1 / 60);
    length += distance(prev, f);
    if (distance(f, target) < 20) break;
  }
  return { turns, length, remaining: distance(f, target) };
}

test('窄缝对齐真实半径，低频思考、冲刺和贴边通行无需反复掉头', () => {
  for (const interval of [1, 6, 10, 14]) {
    for (const width of [36, 34.5]) {
      const b = passage(width);
      b.me.sprint = interval === 14;
      const { turns, length, remaining } = run(b, goal, 540, interval);
      assert.ok(remaining < 20, `${width} / ${interval} 距离 ${remaining}`);
      assert.equal(turns, 0);
      assert.ok(length < 800);
    }
  }
  const b = passage(33);
  const result = run(b, goal, 540);
  assert.ok(result.remaining > 400);
  assert.equal(result.turns, 0);
  assert.equal(b.me.x, 600 - 45 - walkRadius);
});

test('贴墙能平移和离开，不误认差一单位的通道可走，不跨楼层或越界', () => {
  const b = room([wall(600, 1000, 90, 140)], point(538, 1020));
  const f = b.me;
  assert.ok(canWalk(b, f, point(538, 780)));
  assert.ok(canWalk(b, f, point(20, 1020)));
  assert.ok(!canWalk(b, f, point(539, 780)));
  assert.ok(!canWalk(b, f, point(19, 1020)));
  assert.ok(!canWalk(b, f, point(400, worldSize)));
  assert.ok(!canWalk(b, f, point(lowerOrigin + 200, 780)));
  assert.equal(b.waypoint(f, point(lowerOrigin + 200, 780)), f);
  assert.ok(run(b, point(998, 850), 360).remaining < 20);
});

test('墙内目标落在可达边缘，凹墙和两个掩体挤压的起点都能走出', () => {
  const b = room([wall(600, 1000, 96, 136)], point(280, 960));
  const end = run(b, point(600, 1000), 540);
  assert.equal(end.turns, 0);
  assert.equal(end.remaining, 48 + walkRadius);
  assert.equal(b.me.y, 1000);

  const notch = room([
    wall(600, 1000, 90, 400), wall(430, 830, 248, 64), wall(430, 1170, 248, 64),
  ], point(537, 1000));
  assert.ok(run(notch, point(960, 1036), 540, 14).remaining < 20);

  const academy = new Battle(0, 1, undefined, null, { mode: 'solo', map: 5, seed: 23 });
  Object.assign(academy.me, { x: 884.3334304634482, y: 1454, human: false });
  assert.ok(academy.blocks.some(w => touchRect(academy.me, w, walkRadius)));
  assert.ok(run(academy, point(1639, 1926), 660).remaining < 20);
  assert.ok(!academy.blocks.some(w => touchRect(academy.me, w, walkRadius)));
});

test('旧路线被冰墙截断、同帧换墙和原地拆墙后立即重选', () => {
  const b = room([wall(600, 1000, 90, 360)], point(300, 1000));
  const f = b.me, target = point(1000, 1000);
  const first = b.waypoint(f, target);
  assert.notEqual(first, target);
  b.blocks.push({ ...wall((first.x + f.x) / 2, (first.y + f.y) / 2, 30, 60), type: 'ice' });
  assert.ok(!canWalk(b, f, first));
  const second = b.waypoint(f, target);
  assert.ok(canWalk(b, f, second));
  b.blocks[1] = { ...wall((second.x + f.x) / 2, (second.y + f.y) / 2, 30, 60), type: 'ice' };
  assert.ok(!canWalk(b, f, second));
  const third = b.waypoint(f, target);
  assert.ok(canWalk(b, f, third));
  b.blocks[0].hp = b.blocks[1].hp = 0;
  assert.equal(b.waypoint(f, target), target);
  assert.equal(f.route, null);
});

test('过弯前恢复检查点，冷缓存与已规划路线在同一步转弯并保持摘要一致', () => {
  const b = passage(34.5);
  const f = b.me;
  steer(b, goal);
  assert.ok(f.route?.next);
  for (let i = 0; i < 81; i++) {
    b.time = i / 60;
    if (i % 10 === 0) steer(b, goal);
    b.walk(f, 1 / 60);
  }
  const restored = load(save(b, 81, 0, 0, {})).game;
  assert.deepEqual(restored.me.route, f.route);
  for (let i = 81; i < 238; i++) {
    for (const g of [b, restored]) {
      g.time = i / 60;
      if (i % 10 === 0) steer(g, goal);
      g.walk(g.me, 1 / 60);
    }
    assert.deepEqual(point(restored.me.x, restored.me.y), point(f.x, f.y));
  }
  assert.ok(distance(f, goal) < 20);
  assert.equal(canonical(logicalState(restored)), canonical(logicalState(b)));
});

test('到达拐点前主动停步、转向和真人接管优先于旧路线', () => {
  for (const action of ['stop', 'turn', 'human']) {
    const b = passage(36), f = b.me;
    Object.assign(f, { x: 536, y: 1026 });
    steer(b, goal);
    assert.ok(f.route?.next);
    if (action === 'stop') f.mx = f.my = 0;
    if (action === 'turn') { f.mx = 0; f.my = -1; }
    if (action === 'human') f.human = true;
    const { mx, my } = f;
    b.walk(f, 1 / 60);
    assert.equal(f.mx, mx);
    assert.equal(f.my, my);
  }
});

test('八种共用寻路玩法逐图五组固定起终点，死亡退件覆盖地上地下', () => {
  let seed = 547, count = 0;
  const rand = () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
  for (const mode of ['solo', 'bomb', 'tower', 'duel', 'spy', 'freight', 'gift', 'dispatch'] as const) {
    for (let map = 0; map < 12; map++) {
      if (!supportsMap(mode, map)) continue;
      const Game = mode === 'dispatch' ? Dispatch : Battle;
      const b = new Game(0, 1, undefined, null, { mode, map, seed: 23 });
      b.items = [];
      for (let j = 0; j < 5; j++) {
        const left = mode === 'dispatch' && j % 2 ? lowerOrigin : 0;
        const from = point(75 + left + rand() * 3700, 75 + rand() * 3700);
        const to = point(75 + left + rand() * 3700, 75 + rand() * 3700);
        b.free(from);
        b.free(to);
        Object.assign(b.me, from, { human: false, route: null, mx: 0, my: 0 });
        const result = run(b, to, 2050);
        assert.ok(result.remaining < 20, `${mode} 地图 ${map} 第 ${j} 组剩余 ${result.remaining}`);
        count++;
      }
    }
  }
  assert.equal(count, 255);
});
