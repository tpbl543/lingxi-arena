import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle.ts';
import { stop } from '../../shared/input.ts';
import { unpackInput } from '../../shared/protocol.ts';
import { keyboardMove } from '../src/keyboard-move.ts';
import { InputStream } from '../src/network/input.ts';
import { groundScale, stickVector } from '../src/render/projection.ts';

test('键盘普攻按投影后的实际方向减速，斜走不能绕过，松开立即恢复', () => {
  for (const scale of [1, groundScale]) {
    for (const [x, y] of [[1, 0], [0, -1], [1, 1], [-1, 1]]) {
      const base = stickVector(x, y, scale);
      const forward = Math.atan2(base.y, base.x);
      let previous = Infinity;
      for (const [degrees, speed] of [[0, 1], [45, .6 + Math.SQRT2 / 5], [90, .6], [135, .6 - Math.SQRT2 / 5], [180, .2]]) {
        for (const side of [-1, 1]) {
          const move = keyboardMove(x, y, scale, forward + side * degrees * Math.PI / 180);
          assert.ok(Math.abs(Math.hypot(move.x, move.y) - speed) < 1e-10);
          assert.ok(Math.abs(move.x * base.y - move.y * base.x) < 1e-10);
        }
        assert.ok(speed < previous);
        previous = speed;
      }
      assert.deepEqual(keyboardMove(x, y, scale), base);
    }
  }
  assert.deepEqual(keyboardMove(0, 0, 1, 0), {x: 0, y: 0});
});

test('单机、常驻服和好友直连复用移动输入，侧射和倒射保留冲刺倍率', () => {
  for (const mode of ['practice', 'server', 'rtc']) {
    const b = new Battle(0, 1, undefined, null, { mode: 'solo', seed: 5 });
    b.blocks = [];
    const f = b.me;
    Object.assign(f, { x: 500, y: 500 });
    const stream = new InputStream(mode === 'rtc');
    let now = 100;
    for (const sprint of [false, true]) {
      for (const heading of [0, Math.PI / 2, -Math.PI / 2, Math.PI, undefined]) {
        const move = keyboardMove(1, 0, 1, heading);
        const input = { ...stop, sprint, mx: move.x, my: move.y, attack: heading != null, heading };
        const actual = mode === 'practice' ? input : unpackInput(stream.next(input, now += 50, 0)!);
        b.control(f, actual);
        b.walk(f, 1 / 60);
        const expected = !heading ? 1 : heading === Math.PI ? .2 : .6;
        const ratio = f.vx / (b.walkSpeed(f) * (sprint ? 1.42 : 1));
        assert.ok(Math.abs(ratio - expected) <= (mode === 'practice' ? 1e-10 : .5 / 127), mode);
        assert.equal(f.vy, 0);
      }
    }
  }
});
