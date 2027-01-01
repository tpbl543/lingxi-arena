import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle.ts';
import { lowerOrigin, worldSize } from '../../shared/world.ts';
import { constrainCity, switchCityBridge } from '../../shared/city/arena.ts';
import { canal, footWidth, mid, rail } from '../../shared/city/map.ts';
import { stop } from '../../shared/input.ts';
import { packInput, unpackInput, type Mode } from '../../shared/protocol.ts';
import { ClickMove } from '../src/click-move.ts';
import { configure, standard, wire } from '../src/render/brush.ts';
import { drawDestination } from '../src/render/destination.ts';

function field(mode: Mode = 'solo') {
  const b = new Battle(0, 1, undefined, null, { mode, seed: 5 });
  if (mode !== 'city') {
    b.blocks = [];
    Object.assign(b.me, { x: 500, y: 500 });
  }
  return b;
}

// Replay real movement through both raw local input and the wire codec. Never
// pass the click position as an aim point or send a destination to simulation.
function walk(b: Battle, move: ClickMove, online: boolean, visit?: () => void) {
  const goal = { ...move.target! }, f = b.me;
  for (let i = 0; i < 2400 && move.target; i++) {
    const d = move.direction(b, i * 1000 / 60);
    assert.ok(Math.hypot(d.x, d.y) <= 1.000001);
    const input = { ...stop, mx: d.x, my: d.y, heading: Math.PI / 2 };
    const { x, y } = f;
    b.control(f, online ? unpackInput(packInput(input)) : input);
    b.walk(f, 1 / 60);
    if (b.city) constrainCity(b, f, x, y);
    assert.equal(f.angle, Math.PI / 2);
    visit?.();
  }
  assert.equal(move.target, undefined);
  assert.ok(Math.hypot(f.x - goal.x, f.y - goal.y) <= 6, JSON.stringify({ x: f.x, y: f.y, goal }));
}

test('点地、改点和取消不改变战局、瞄准或随机流，也不查询其他角色', () => {
  const b = field(), move = new ClickMove();
  b.blocks.push({ x: 640, y: 500, w: 60, h: 160, hp: 1 });
  const before = { ...b.rng }, me = { ...b.me }, blocks = structuredClone(b.blocks);
  const target = Object.freeze({ x: 820, y: 500 });
  Object.defineProperty(b, 'fighters', { get() { throw Error('寻路不得查询角色列表'); } });
  move.set(b, target);
  const heading = move.direction(b, 0);
  assert.notEqual(heading.y, 0);
  assert.deepEqual({ ...b.rng }, before);
  assert.deepEqual({ ...b.me }, me);
  assert.deepEqual(b.blocks, blocks);
  assert.equal(b.me.route, me.route);
  move.set(b, { x: 500, y: 340 });
  assert.deepEqual(move.direction(b, 5), { x: 0, y: -1 });
  move.clear();
  assert.deepEqual(move.direction(b, 8), { x: 0, y: 0 });
  assert.equal(move.target, undefined);
});

test('绕开拐角，贴近目的地平稳停车，直线上的临时墙体随时生效和移除', () => {
  for (const online of [false, true]) {
    const b = field(), move = new ClickMove();
    const wall = { x: 670, y: 500, w: 90, h: 220, hp: 10 };
    move.set(b, { x: 870, y: 500 });
    assert.deepEqual(move.direction(b, 0), { x: 1, y: 0 });
    b.blocks.push(wall);
    assert.notEqual(move.direction(b, 10).y, 0);
    wall.hp = 0;
    assert.deepEqual(move.direction(b, 20), { x: 1, y: 0 });
    wall.hp = 10;
    walk(b, move, online);
    move.set(b, { x: b.me.x - 2, y: b.me.y + 3 });
    assert.deepEqual(move.direction(b, 3000), { x: 0, y: 0 });
    assert.equal(move.target, undefined);
  }
});

test('越界目标限制在本层，死亡退件下层绕障，切层和新回合取消行走', () => {
  const b = field('dispatch'), move = new ClickMove();
  b.me.x += lowerOrigin;
  move.set(b, { x: -worldSize, y: Infinity });
  assert.equal(move.target, undefined);
  move.set(b, { x: -worldSize, y: -50 });
  assert.ok(move.target!.x >= lowerOrigin && move.target!.y > 0);
  b.blocks.push({ x: lowerOrigin + 660, y: 500, w: 50, h: 260, hp: 1 });
  move.set(b, { x: lowerOrigin + 850, y: 500 });
  walk(b, move, true);
  move.set(b, { x: lowerOrigin + 1100, y: 500 });
  b.me.x -= lowerOrigin;
  assert.deepEqual(move.direction(b, 0), { x: 0, y: 0 });
  move.set(b, { x: 300, y: 500 });
  b.round++;
  assert.deepEqual(move.direction(b, 1), { x: 0, y: 0 });
});

test('死亡和长时间卡住时停止，短暂禁锢不丢目标', () => {
  const b = field(), move = new ClickMove();
  move.set(b, { x: 740, y: 500 });
  move.direction(b, 0);
  b.me.root = 2;
  move.direction(b, 1500);
  b.me.root = 0;
  assert.ok(move.direction(b, 1600).x > 0);
  assert.deepEqual(move.direction(b, 3000), { x: 0, y: 0 });
  move.set(b, { x: 700, y: 500 });
  b.me.dead = true;
  assert.deepEqual(move.direction(b, 3010), { x: 0, y: 0 });
  b.me.dead = false;
  assert.deepEqual(move.direction(b, 3030), { x: 0, y: 0 });
});

test('网络位置采样跨过目标时不反向折返，擦身而过则继续移动', () => {
  const b = field(), move = new ClickMove();
  move.set(b, { x: 525, y: 530 });
  move.direction(b, 0);
  b.me.x = 550;
  assert.ok(move.direction(b, 90).y > 0);
  move.set(b, { x: 570, y: 500 });
  move.direction(b, 100);
  b.me.x = 585;
  assert.deepEqual(move.direction(b, 250), { x: 0, y: 0 });
  assert.equal(move.target, undefined);
});

test('迁城沿桥自动补偿斜率，换桥跟踪桥面落点，携塔绕过步道', () => {
  for (const mode of [0, 1, 2]) {
    const b = field('city'), move = new ClickMove();
    b.city!.mode = mode;
    move.set(b, { x: 2550, y: rail(mode, 0, 2550) + 90 });
    walk(b, move, true);
    b.city!.next = (mode + 1) % 3;
    move.set(b, { x: 1600, y: rail(mode, 0, 1600) });
    switchCityBridge(b);
    move.direction(b, 0);
    assert.equal(move.target!.y, rail(b.city!.mode, 0, 1600));
    walk(b, move, true);
    move.set(b, { x: 3150, y: 970 });
    walk(b, move, true);
  }
  const b = field('city'), move = new ClickMove();
  b.blocks = [];
  b.city!.towers[0].carrier = b.me.id;
  Object.assign(b.me, { x: canal - 220, y: mid });
  move.set(b, { x: canal + 220, y: mid });
  walk(b, move, true, () => {
    if (Math.abs(b.me.x - canal) < 10) assert.ok(Math.abs(b.me.y - mid) > footWidth);
  });
});

test('普通和线稿使用同一空心落点、同一地面坐标', () => {
  for (const policy of [wire, standard]) {
    const path: number[][] = [];
    const c = { save() {}, restore() {}, beginPath() {}, rotate() {}, moveTo() {}, stroke() {},
      translate(x: number, y: number) { path.push([x, y]); },
      arc(x: number, y: number, r: number) { path.push([x, y, r]); },
      lineTo(x: number, y: number) { path.push([x, y]); },
    } as unknown as CanvasRenderingContext2D;
    configure(c, policy);
    drawDestination(c, { x: 320, y: 280 }, 0);
    assert.deepEqual(path[0], [320, 280]);
    assert.deepEqual(path[1], [0, 0, 5]);
    assert.ok(path.length >= 10);
  }
});

test('短按保留目的地，长按连续转向，松开即停，经过脚下仍可继续转向', () => {
  const b = field(), move = new ClickMove();
  const right = { x: 800, y: 500 }, down = { x: 500, y: 800 };
  move.begin(b, right, right, 0);
  move.release(60);
  assert.deepEqual(move.direction(b, 80), { x: 1, y: 0 });
  move.begin(b, right, right, 100);
  move.follow(b, down, down, 120);
  assert.deepEqual(move.direction(b, 120), { x: 0, y: 1 });
  move.follow(b, b.me, b.me, 150);
  assert.deepEqual(move.direction(b, 150), { x: 0, y: 0 });
  move.follow(b, right, right, 200);
  assert.deepEqual(move.direction(b, 200), { x: 1, y: 0 });
  move.release(205);
  assert.equal(move.target, undefined);
  move.begin(b, right, right, 250);
  move.follow(b, down, right, 500);
  assert.deepEqual(move.direction(b, 500), { x: 0, y: 1 });
  move.release(501);
  assert.equal(move.pressed, false);
  assert.equal(move.target, undefined);
});

test('手动接管、换层和回合切换终止长按，旧指针不会续走', () => {
  for (const cancel of ['clear', 'floor', 'round', 'dead']) {
    const b = field(), move = new ClickMove();
    const p = { x: 800, y: 500 };
    move.begin(b, p, p, 0);
    if (cancel === 'clear') move.clear();
    if (cancel === 'floor') b.me.x += lowerOrigin;
    if (cancel === 'round') b.round = 2;
    if (cancel === 'dead') b.me.dead = true;
    move.follow(b, p, p, 250);
    assert.equal(move.pressed, false);
    assert.equal(move.target, undefined);
  }
});
