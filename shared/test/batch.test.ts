import { stop } from '../input.ts';
import { numberedInput, packInput, readInput } from '../protocol.ts';
import { actionKey, actionFor } from '../actions.ts';
import { mergeInput, heldInput } from '../input.ts';
import { Commands } from '../lockstep/commands.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { encodeBatch, decodeBatch } from '../lockstep/batch.ts';
import { sample } from './scenario.ts';
test('十人批次、按下松开、控制切换、空帧、截断和未知席位', () => {
  const c = new Commands(1023);
  const inputs = Object.fromEntries(
    Array.from({ length: 10 }, (_, i) => [i, { ...sample('fire', 10, i), keys: [] }]),
  );
  const first = c.record(inputs, 1023);
  c.apply(first);
  assert.deepEqual(c.record(inputs, 1023).inputs, {});
  const next = c.record({ ...inputs, 1: { ...stop, keys: ['q'] } }, 1023);
  c.apply(next);
  const steps = [first, next, c.record(inputs, 1022), { inputs: {} }];
  const batch = { first: 982, steps, final: false, digest: 0xffffffff };
  const encoded = encodeBatch(batch);
  assert.deepEqual(decodeBatch(encoded, 10), batch);
  for (let i = 0; i < encoded.length; i++) assert.throws(() => decodeBatch(encoded.slice(0, i), 10));
  assert.throws(() => decodeBatch(encoded, 9));
  assert.throws(() => decodeBatch(Uint8Array.from([...encoded, 0]), 10));
  const receiver = new Commands(1023);
  const states = steps.map((s) => receiver.apply(s));
  assert.equal(states[0][1].attack, true);
  assert.deepEqual(states[1][1].keys, ['q']);
  assert.equal(states[1][1].attack, false);
  assert.deepEqual(states[2][1].keys, []);
  assert.equal(receiver.control, 1022);
  assert.ok(encodeBatch({ ...batch, steps: [first], digest: undefined }).length <= 60);
});

test('批内连续变向保留每一模拟步方向和技能，摇杆不丢轴', () => {
  for (const mx of [1, 0.5]) {
    const commands = new Commands(1);
    const steps = [0, 1, 2, 3].map((i) => {
      const step = commands.record(
        { 0: { ...stop, mx, attack: true, heading: i - 1.5, keys: i === 3 ? ['q'] : [] } },
        1,
      );
      commands.apply(step);
      return step;
    });
    const batch = { first: 0, steps, final: false, digest: undefined };
    const binary = encodeBatch(batch);
    assert.deepEqual(decodeBatch(binary, 1), batch);
    const received = Buffer.from(binary);
    assert.deepEqual(decodeBatch(received, 1), batch);
    assert.deepEqual(new Uint8Array(received), binary);
    assert.equal(binary.length, 5 + 4 + 2 * (mx === 1 ? 4 : 6) + 4 + 1);
  }
});

test('跨批次只传方向，需要正确基线，接管时强制全量', () => {
  const c = new Commands(1);
  c.apply(c.record({ 0: { ...stop, mx: 1, attack: true, heading: 0 } }, 1));
  const change = c.record({ 0: { ...stop, mx: 1, attack: true, heading: 1 } }, 1);
  const batch = { first: 4, steps: [change], digest: undefined, final: false };
  const bytes = encodeBatch(batch, c.held);
  assert.equal(bytes.length, encodeBatch(batch).length - 2);
  assert.throws(() => decodeBatch(bytes, 1));
  assert.deepEqual(decodeBatch(bytes, 1, c.held), batch);
  assert.throws(() => decodeBatch(bytes.slice(0, -1), 1, c.held));
  change.control = 0;
  assert.deepEqual(encodeBatch(batch, c.held), encodeBatch(batch));
});

test('规则 4 既有输入、摇杆、落点、交替位图和摘要逐字节保持一致', () => {
  const c = new Commands(1);
  const a = { ...stop, attack: true, heading: 0, mx: 1 };
  const b = {
    ...stop,
    interact: true,
    sprint: true,
    mx: 0.5,
    my: -0.5,
    keys: ['e', 'q'],
    casts: { e: { x: 299.75, y: -14.5 }, q: null },
  };
  const steps = [a, b, a, b].map((v) => c.apply(c.record({ 0: v }, 1)));
  const batch = { first: 4, steps: steps.map((inputs) => ({ inputs })), final: false, digest: 0xff00eeaa };
  const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
  assert.equal(hex(numberedInput(packInput(a), 1)), '01599c20');
  assert.equal(hex(numberedInput(packInput(b), 128)), '80019640c18104afffc600');
  const recorded = Buffer.from(
    '05000004fb080103599c200801099640c18104afffc60003599c20099640c18104afffc600ff00eeaa',
    'hex',
  );
  assert.equal(hex(encodeBatch(batch)), hex(recorded));
  assert.deepEqual(decodeBatch(recorded, 1), batch);
  assert.deepEqual(readInput(Buffer.from('80019640c18104afffc600', 'hex'), 128), steps[1][0]);
});

test('长输入长度转义与方向增量分离，非法重复位图被拒绝', () => {
  const keys = Array.from({ length: 27 }, (_, i) => actionKey(i)!);
  const casts = Object.fromEntries(keys.map((key) => [key, { x: 12, y: -14.5 }]));
  const batch = {
    first: 0,
    steps: [{ inputs: { 0: { ...stop, keys, casts } } }],
    final: false,
    digest: undefined,
  };
  const bytes = encodeBatch(batch);
  assert.equal(bytes[7], 0);
  assert.ok(bytes[8] >= 128);
  assert.deepEqual(decodeBatch(bytes, 1), batch);
  const invalid = bytes.slice();
  invalid[5] |= 8;
  assert.throws(() => decodeBatch(invalid, 1));
  invalid[5] = 0;
  invalid[8] = 1;
  assert.throws(() => decodeBatch(invalid, 1));
});

test('连续动作合并保留首发和技能落点，下一步只保留持续输入', () => {
  const first = mergeInput(undefined, { ...stop, attack: true, heading: 0 });
  const next = mergeInput(first, { ...stop, mx: 1, keys: ['e'], casts: { e: { x: 1.25, y: 2 } } });
  assert.deepEqual(next.keys, ['strike', 'e']);
  assert.deepEqual(next.casts, { strike: { x: 1024, y: 0 }, e: { x: 1.25, y: 2 } });
  assert.deepEqual(heldInput(next), { ...stop, mx: 1 });
  assert.deepEqual(stop.keys, []);
  for (const [key, code] of Object.entries({
    q: 0,
    ready: 9,
    vote0: 13,
    trick5: 28,
    buy0: 29,
    buy21: 50,
    deal1: 51,
    strike: 53,
    refund: 54,
  })) {
    assert.equal(actionKey(code), key);
    assert.equal(actionFor(key)?.code, code);
  }
});
