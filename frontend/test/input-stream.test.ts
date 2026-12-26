import { stop } from '../../shared/input.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputStream } from '../src/network/input.ts';
import { unpackInput } from '../../shared/protocol.ts';
test('静止游标不上传，首发与松开不受合并窗口或排队影响', () => {
  const s = new InputStream(),
    aim = { x: 230, y: 190 };
  assert.equal(s.next({ ...stop, aim }, 1000, 0), undefined);
  const attack = { ...stop, attack: true, heading: 0, aim };
  assert.equal(s.next(attack, 1010, 0)?.length, 3);
  assert.equal(s.next(stop, 1011, 9000)?.length, 1);
  assert.equal(s.next(stop, 5000, 0), undefined);
  const move = { ...stop, mx: 1, aim };
  assert.equal(s.next(move, 5010, 0)?.length, 1);
  assert.equal(s.next(move, 5200, 0), undefined);
  assert.ok(s.next(move, 5260, 0));
  assert.ok(s.next({ ...move, interact: true }, 5261, 4000));
  assert.ok(s.next({ ...move, mx: -1 }, 5262, 4000));
  assert.ok(s.next(stop, 5263, 4000));
  assert.deepEqual(unpackInput(s.next({ ...stop, aim, keys: [' '] }, 5300, 0)!).aim, aim);
  assert.deepEqual(
    unpackInput(s.next({ ...stop, aim, keys: ['e'], casts: { e: aim } }, 5350, 0)!).casts.e,
    aim,
  );
  assert.deepEqual(unpackInput(s.next({ ...stop, aim }, 5400, 0, true)!).aim, aim);
});

test('常驻服和直连的观战快进按下与松开不被限流吞掉', () => {
  for (const direct of [false, true]) {
    const stream = new InputStream(direct);
    stream.next(stop, 10, 0);
    assert.ok(unpackInput(stream.next({ ...stop, fast: true }, 11, 4000)!).fast);
    assert.equal(stream.next({ ...stop, fast: true }, 12, 0), undefined);
    assert.deepEqual(unpackInput(stream.next(stop, 13, 4000)!), stop);
  }
});
