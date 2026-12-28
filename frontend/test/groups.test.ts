import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modeNames } from '../../shared/modes';
import { pages, selectGroups } from './groups';

test('默认全量，原有页面和对局选项保持可用', () => {
  const all = selectGroups([]);
  assert.deepEqual([...all.ui], Object.keys(pages));
  assert.deepEqual([...all.games], Object.keys(modeNames));
  assert.deepEqual(selectGroups(['--ui']).games, new Set());
  assert.deepEqual(selectGroups(['--games']), selectGroups([], true));
  assert.deepEqual(selectGroups(['--games', '--ui']), all);
});

test('局部回归按组去重，纯离线跳过服务，拒绝错拼与无效直连分组', () => {
  assert(selectGroups(['city-lobby']).staticOnly);
  const city = selectGroups(['city-lobby', 'city']);
  assert(!city.staticOnly);
  assert.deepEqual([...city.ui], ['city-lobby']);
  assert.deepEqual([...city.games], ['city']);
  assert.deepEqual([...selectGroups(['city'], true).games], ['city']);
  assert(selectGroups(['touch', 'slider']).staticOnly);
  const part = selectGroups(['touch', 'gift', 'gift']);
  assert(!part.staticOnly);
  assert.deepEqual([...part.games], ['gift']);
  assert.deepEqual([...part.ui], ['touch']);
  assert(!selectGroups(['admin']).staticOnly);
  assert.deepEqual([...selectGroups(['--games', 'duel'], true).games], ['duel']);
  assert(selectGroups(['duel', '--no-rematch'], true).skipRematch);
  assert.throws(() => selectGroups(['--no-rematch']));
  assert.throws(() => selectGroups(['touch'], true));
  assert.throws(() => selectGroups(['gfit']));
});
