import assert from 'node:assert/strict';
import test from 'node:test';
import { Battle, distance, type Fighter, type Point } from '../battle.ts';
import { cityCanCarry, face, gates, lanes, L, mid, midX, onBridge, rail } from '../city/arena.ts';
import { cityBot } from '../city/bot.ts';
import { blocks, clear, moveRadius } from '../city/map.ts';
import { carryingCity, cityRules } from '../city/objectives.ts';
import { canonical, checkpoint, logicalState, restore } from '../simulation/state.ts';

const dt = 1 / 60;
const point = (p: Point) => ({ x: p.x, y: p.y });

function fixture(level = 1, mode = 0) {
  const b = new Battle(0, level, undefined, null, { mode: 'city', size: 5, seed: 42 });
  const city = b.city!;
  b.time = 10;
  city.mode = mode;
  city.next = (mode + 1) % 3;
  city.switchAt = b.time + 30;
  for (const a of b.fighters) Object.assign(a, { dead: true, ghost: 0, respawn: 30, think: 30 });
  for (const t of city.towers) t.back = 30;
  function stand(id: number, x: number, y: number, track = Number(y > mid)) {
    const f = b.fighters[id];
    Object.assign(f, { dead: false, x, y, p: 0 });
    city.players[id].lane = track;
    return f;
  }
  function tower(id: number, at: Point, carrier?: Fighter) {
    const t = city.towers[id];
    Object.assign(t, point(at), { back: 0 });
    if (carrier) Object.assign(t, {
      team: carrier.team, stolen: carrier.team !== id >> 1, carrier: carrier.id, last: carrier.id,
      lane: city.players[carrier.id].lane,
    });
    return t;
  }
  return { b, city, stand, tower };
}

function advance(b: Battle, frames: number) {
  for (let i = 0; i < frames; i++) b.tick(dt, {}, {});
}

test('持塔绕开两岸桥口新出现的窄墙，墙移动后立即重新选路', () => {
  for (const team of [0, 1]) {
    const { b, stand, tower } = fixture();
    const f = stand(2 + team, face(team, 860), lanes[0]);
    const t = tower(team * 2, f, f);
    cityBot(b, f, dt);
    assert.equal(f.route?.goal.x, face(team, L));
    const wall = { x: face(team, 990), y: lanes[0], w: 28, h: 158, hp: 100, type: 'building' };
    b.blocks.push(wall);
    cityBot(b, f, dt);
    assert.ok(Math.abs(f.my) > 0.3);
    wall.x = face(team, 1140);
    advance(b, 300);
    assert.equal(t.carrier, f.id);
    assert.ok(onBridge(f.x), '持塔者应在五秒内绕墙上桥');
    assert.equal(wall.hp, 100);
  }
});

test('守桥冰墙留有空隙时绕行，交叉桥斜坡完全封闭时用普攻清障', () => {
  for (const mode of [0, 1]) {
    const { b, stand, tower } = fixture(1, mode);
    const x = 1690;
    const f = stand(2, x - 190, rail(mode, 0, x - 190), 0);
    tower(0, f, f);
    const wall = { x, y: rail(mode, 0, x), w: 28, h: 158, hp: 76, type: 'ice', life: 5 };
    b.blocks.push(wall);
    if (mode === 0) f.nextShot = 999;
    advance(b, 240);
    assert.ok(f.x > wall.x + 60);
    assert.equal(wall.hp, mode === 0 ? 76 : 0);
  }
});

test('栈道边缘继续靠近取塔，持塔后走宽桥绕过栈道', () => {
  const { b, stand, tower } = fixture();
  const f = stand(2, 603, mid);
  const t = tower(0, { x: 585, y: mid });
  assert.ok(!cityCanCarry(b, f));
  advance(b, 12);
  assert.equal(t.carrier, f.id);
  for (let i = 0; i < 840 && !onBridge(f.x); i++) {
    advance(b, 1);
    assert.equal(t.carrier, f.id);
    assert.ok(cityCanCarry(b, f));
  }
  assert.ok(onBridge(f.x));
});

test('汇聚桥同侧异轨先走到分岔再回头接塔，交叉桥由同轨队友接塔', () => {
  for (const mode of [1, 2]) {
    const { b, stand, tower } = fixture(1, mode);
    const x = mode === 1 ? midX : L + 170;
    const wrong = stand(4, x, rail(mode, 1, x), 1);
    const t = tower(0, { x, y: rail(mode, 0, x) });
    const runner = mode === 1 ? stand(6, x - 220, rail(mode, 0, x - 220), 0) : wrong;
    cityBot(b, wrong, dt);
    assert.equal(t.carrier, -1);
    if (mode === 2) assert.ok(wrong.mx > 0);
    for (let i = 0; i < 300 && t.carrier < 0; i++) advance(b, 1);
    assert.equal(t.carrier, runner.id);
  }
});

test('普通以上分配双路护送，敌塔进圈时优先分人回防', () => {
  for (const level of [1, 2, 3]) {
    const { b, stand, tower } = fixture(level);
    const player = stand(0, 940, lanes[0]), carrier = stand(2, 940, lanes[1]);
    const near = stand(4, 530, lanes[0]), far = stand(6, 220, lanes[0]);
    const top = tower(0, player, player), bottom = tower(1, carrier, carrier);
    for (const f of [near, far]) cityBot(b, f, dt);
    assert.deepEqual(near.route?.goal, point(top));
    assert.deepEqual(far.route?.goal, point(bottom));
    const incoming = tower(2, gates[0]);
    cityBot(b, far, dt);
    assert.deepEqual(far.route?.goal, point(incoming));
    assert.equal(cityBot(b, far, dt), incoming);
  }
});

test('抢回移动中的己塔时一人持续跟进，其他人不重复长按', () => {
  const { b, city, stand, tower } = fixture();
  const thief = stand(1, 1540, lanes[0]);
  thief.human = true;
  const a = stand(2, 1460, lanes[0]), z = stand(4, 1480, lanes[0]);
  const t = tower(0, thief, thief);
  for (let i = 0; i < 90; i++) {
    b.tick(dt, {}, { 1: { mx: 1 } });
    assert.equal(city.players[a.id].hold, 0);
    if (i < 89) assert.ok(city.players[z.id].hold > 0);
  }
  assert.ok(thief.x - 1540 > cityRules.reach);
  assert.equal(carryingCity(b, z), t);
  assert.equal(city.players[z.id].recovers, 1);
});

test('真人正在夺塔时 AI 不抢进度，中断后可接手，短于完整长按时间也不放弃已有进度', () => {
  const { b, city, stand, tower } = fixture();
  const p = stand(0, 1520, lanes[0]), ally = stand(2, 1480, lanes[0]);
  const t = tower(2, { x: 1550, y: lanes[0] });
  Object.assign(t, { hp: 0, down: 4 });
  for (let i = 0; i < 30; i++) b.tick(dt, { interact: true }, {});
  assert.ok(city.players[p.id].hold > 0);
  assert.equal(city.players[ally.id].hold, 0);
  advance(b, 180);
  assert.equal(t.carrier, ally.id);
  assert.equal(t.stolen, true);
});

test('汇聚桥不因敌方守卫在视野外或隐身而换出口，队友看到才调整', () => {
  const { b, stand, tower } = fixture(3, 2);
  const f = stand(2, midX, mid, 0);
  tower(0, f, f);
  const enemy = stand(1, gates[2].x, gates[2].y);
  cityBot(b, f, dt);
  assert.equal(f.my, 0);
  stand(4, enemy.x - 190, enemy.y);
  cityBot(b, f, dt);
  assert.ok(f.my > 0);
  enemy.invis = 5;
  cityBot(b, f, dt);
  assert.equal(f.my, 0);
});

test('召唤物没有玩家席位，仍可沿岸绕过水道和选择桥口', () => {
  const { b, stand } = fixture(1, 1);
  b.blocks = [];
  const copy = { ...stand(0, 510, 1280), id: -1, owner: 0 };
  const canal = b.waypoint(copy, { x: 920, y: 1280 });
  assert.ok(clear(copy, canal, blocks(false), moveRadius(false)));
  assert.ok(distance(canal, copy) > 20);
  Object.assign(copy, { x: L - 150, y: lanes[1], route: null });
  const entrance = b.waypoint(copy, { x: L + 100, y: rail(1, 1, L + 100) });
  assert.deepEqual(point(entrance), { x: L, y: lanes[1] });
});

test('绕墙、变桥和中途恢复后固定步模拟一致', () => {
  const { b, city, stand, tower } = fixture(2);
  const f = stand(2, 900, lanes[0]);
  tower(0, f, f);
  b.blocks.push({ x: 1140, y: lanes[0], w: 28, h: 158, hp: 100, type: 'building' });
  city.switchAt = b.time + 4;
  advance(b, 50);
  const copy = restore(checkpoint(b));
  advance(b, 360);
  advance(copy, 360);
  assert.equal(city.mode, 1);
  assert.ok(onBridge(f.x));
  assert.equal(canonical(logicalState(b)), canonical(logicalState(copy)));
});
