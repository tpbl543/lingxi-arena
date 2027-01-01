import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultKeyboard, defaultTouch, keyboardLayouts, keyOrder, storedControls, validControls } from '../controls';

test('默认键盘移动，指针方案只绑定右键移动，互不占用键位', () => {
  const config = defaultKeyboard();
  const { keys } = config;
  assert.ok(validControls(config));
  assert.deepEqual(keys.move, []);
  assert.deepEqual(config.otherKeys.move, ['mouse2']);
  assert.deepEqual(defaultKeyboard('pointer').keys, config.otherKeys);
  for (const key of 'wasd') assert.deepEqual(config.otherKeys[key], []);
  assert.deepEqual(keys.j, ['mouse0']);
  assert.equal(config.castMode, 'release');
  assert.deepEqual(keys.cancelCast, ['z']);
  assert.deepEqual(config.otherKeys.cancelCast, ['z']);
  assert.deepEqual(keys.pan, ['mouse1']);
  assert.deepEqual(keys.arrowright, ['period']);
  assert.deepEqual(keys.lens, ['backquote']);
  assert.deepEqual(keys.blackout, ['f8']);
  assert.deepEqual(keyOrder.slice(-2), ['lens', 'blackout']);
  assert.equal(config.movement, 'wasd');
  for (const key of 'wasd') assert.deepEqual(keys[key], [key]);
  assert.deepEqual(keys.stop, []);
  for (const binding of ['j', 'arrowright']) assert.ok(!Object.values(keys).flat().includes(binding));
  assert.ok(Object.values(keys).every((bindings) => bindings.length <= 1));
});

test('旧键位补打断键时避开已占用的 Z，共用释放方式不覆盖各自的打断键', () => {
  const {keys, otherKeys} = defaultKeyboard();
  delete keys.cancelCast;
  delete otherKeys.cancelCast;
  keys.r.push('z');
  const saved = storedControls({device:'keyboard', movement:'wasd', keys, otherKeys});
  assert.ok(saved?.device === 'keyboard');
  const current = keyboardLayouts(saved);
  assert.equal(current.castMode, 'release');
  assert.deepEqual(current.keys.r, ['r', 'z']);
  assert.deepEqual(current.keys.cancelCast, []);
  assert.deepEqual(current.otherKeys.cancelCast, ['z']);
  current.castMode = 'click';
  current.keys.r.pop();
  current.otherKeys.cancelCast = ['k', 'mouse2'];
  assert.equal(validControls(current), false);
  current.otherKeys.cancelCast = ['k', 'l'];
  assert.ok(validControls(current));
  assert.deepEqual(keyboardLayouts(current), current);
  for (const castMode of ['invalid', null, true, 1])
    assert.equal(validControls({...current, castMode}), false);
  assert.equal(validControls({...current, keys}), false);
});

test('每个动作可留空、换键或追加，多绑定顺序在保存后保留', () => {
  const config = defaultKeyboard();
  config.otherKeys.move = ['k', 'arrowright', 'mouse2'];
  config.keys.j.push('j');
  config.keys.c = [];
  config.keys.lens = ['backslash', 'f4'];
  config.keys.w = ['w', 'arrowup'];
  config.keys[1].push('numpad1');
  assert.ok(validControls(config));
  assert.deepEqual(storedControls(JSON.parse(JSON.stringify(config))), config);
  assert.deepEqual(defaultKeyboard().keys.j, ['mouse0']);
  assert.deepEqual(storedControls(defaultTouch()), defaultTouch());
});

test('旧的共用键位保留自定义项，隐藏的方向键和点地绑定不能进入新方案', () => {
  const { keys } = defaultKeyboard();
  keys.j.push('k');
  keys.move = ['mouse2'];
  keys.w = ['arrowup'];
  const split = keyboardLayouts({ device: 'keyboard', movement: 'pointer', keys });
  assert.deepEqual(split.keys.w, []);
  assert.deepEqual(split.keys.move, ['mouse2']);
  assert.deepEqual(split.otherKeys.w, ['arrowup']);
  assert.equal(split.otherKeys.move.length, 0);
  split.keys.j.pop();
  assert.deepEqual(split.otherKeys.j, ['mouse0', 'k']);
  assert.ok(validControls(split));
  split.keys.a.push('a');
  assert.equal(validControls(split), false);
  split.keys.a = [];
  split.otherKeys.move.push('mouse2');
  assert.equal(validControls(split), false);
  split.otherKeys.move = [];
  split.otherKeys.q.push('k');
  assert.equal(validControls(split), false);
});

test('拒绝重复绑定、越界值、伪造动作及不支持的设备', () => {
  const config = defaultKeyboard();
  for (const changes of [
    { w: ['w', 'w'] }, { q: ['mouse0'] }, { pan: ['k'] }, { pan: [], blackout: ['mouse1'] },
    { j: [], lens: ['mouse0'] }, { a: 'a' }, { g: [null] }, { e: [1] }, { r: [['mouse1']] },
    { d: [''] }, { b: ['mouse3'] }, { q: ['escape'] }, { x: ['onload=bad'] }, { bogus: ['z'] },
  ]) {
    const value = { ...config, keys: { ...config.keys, ...changes } };
    assert.equal(validControls(value), false);
    assert.equal(storedControls(value), undefined);
  }
  delete config.keys.j;
  config.keys.injected = [];
  assert.equal(validControls(config), false);
});

function legacy() {
  const actions = [...'wasdj', 'shift', ' ', ...'qertfgb123c', 'arrowright'];
  return { device: 'keyboard', keys: Object.fromEntries(actions.map((k) => [k, k])), lens: 'Backquote' };
}
test('仅在读取时升级旧配置，旧默认值升级为新默认，保留玩家显式设置', () => {
  const old = legacy();
  assert.equal(validControls(old), false);
  assert.deepEqual(storedControls(old), defaultKeyboard());
  Object.assign(old.keys, { j: 'k', w: 'arrowup', q: 'm', arrowright: 'h' });
  old.lens = 'F4';
  const migrated = storedControls(old);
  assert.ok(migrated?.device === 'keyboard');
  assert.ok(validControls(migrated));
  assert.deepEqual(migrated.keys.j, ['mouse0', 'k']);
  assert.deepEqual(migrated.keys.w, ['arrowup']);
  assert.deepEqual(migrated.keys.q, ['m']);
  assert.deepEqual(migrated.keys.m, []);
  assert.deepEqual(migrated.keys.arrowright, ['h']);
  assert.deepEqual(migrated.keys.h, []);
  assert.deepEqual(migrated.keys.lens, ['f4']);
  const assigned = legacy();
  assigned.keys.q = 'z';
  const converted = storedControls(assigned);
  assert.ok(converted?.device === 'keyboard');
  assert.deepEqual(converted.keys.cancelCast, []);
  assert.deepEqual(converted.keys.q, ['z']);
  old.keys.e = 'k';
  assert.equal(storedControls(old), undefined);
  assert.equal(storedControls({ ...legacy(), lens: 'F8' }), undefined);
});

test('未选过移动方式的多键配置恢复空闲方向键，不覆盖自定义按键，显式选择可往返保存', () => {
  const { keys } = defaultKeyboard();
  for (const key of 'wasd') keys[key] = [];
  keys.q = ['w'];
  keys.a = ['arrowleft'];
  const old = { device: 'keyboard', keys };
  const next = storedControls(old);
  assert.ok(next?.device === 'keyboard' && validControls(next));
  assert.equal(next.movement, 'wasd');
  assert.deepEqual(next.keys.w, []);
  assert.deepEqual(next.keys.a, ['arrowleft']);
  assert.deepEqual(next.keys.s, ['s']);
  assert.deepEqual(keys.d, []);
  for (const movement of ['pointer', 'wasd']) {
    const profile = { ...old, movement };
    assert.deepEqual(storedControls(profile), profile);
  }
  for (const movement of [true, null, 'typo', 1]) assert.equal(storedControls({ ...old, movement }), undefined);
});
