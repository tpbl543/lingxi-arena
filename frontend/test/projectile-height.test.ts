import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boltRadius } from '../../shared/ballistics';
import { projectHeight } from '../src/render/projection';
import { projectileHeight } from '../src/render/power-effects';

test('不同弹道使用明确的离地高度，普通子弹不再贴着地面飞行', () => {
  const bolt = projectileHeight({ type: 'bolt', r: boltRadius });
  const pierce = projectileHeight({ type: 'pierce', r: boltRadius });
  const pellet = projectileHeight({ type: 'pellet', r: boltRadius });
  assert.ok(bolt > 0 && pellet > 0 && pierce > 0);
  assert.ok(pierce > bolt, '穿透弹的圆柱体应比普通弹更高');
  assert.ok(projectHeight(bolt) > 0, '高度必须转换为当前俯角下的屏幕抬升');
});

test('未知弹道也有不会落到地面的最小高度', () => {
  assert.ok(projectileHeight({ type: 'unknown', r: 1 }) >= 30);
  assert.ok(projectileHeight({ type: 'unknown', r: 12 }) >= 40.8);
});
