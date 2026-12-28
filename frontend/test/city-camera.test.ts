import assert from 'node:assert/strict';
import { test } from 'node:test';
import { H, W, mid, midX } from '../../shared/city/map';
import { cityCamera } from '../src/render/city/camera';
import { fieldCamera, groundPosition, screenOffset, stickVector } from '../src/render/projection';

const center = { x: midX, y: mid };
const origin = { x: 0, y: 0 };
const corners = [origin, { x: 0, y: H }, { x: W, y: 0 }, { x: W, y: H }];
const sizes = [[1440, 850], [844, 390], [390, 844], [320, 568], [2560, 1080]];

test('双港全景完整包围两岸，跟随比例沿用推塔，横移与瞄准共用逆投影', () => {
  for (const [w, h] of sizes) {
    const overview = cityCamera(w, h, center, false);
    const normal = fieldCamera(w, h, center, true, origin);
    for (const point of corners) {
      const offset = screenOffset(overview, point);
      assert.ok(Math.abs(offset.x) < w / 2 && Math.abs(offset.y) < h / 2);
      const view = cityCamera(w, h, point, true);
      assert.equal(view.s, normal.s);
      const player = screenOffset(view, point);
      assert.ok(Math.abs(player.x) < w / 2 && Math.abs(player.y) < h / 2);
      const camera = cityCamera(w, h, point, true, { x: 63, y: -34 });
      const moved = screenOffset(camera, point);
      assert.ok(Math.abs(moved.x - player.x - 63) < 1e-6);
      assert.ok(Math.abs(moved.y - player.y + 34) < 1e-6);
      const aim = groundPosition(camera, moved.x, moved.y);
      assert.ok(Math.hypot(aim.x - point.x, aim.y - point.y) < 1e-6);
    }
  }
});

test('竖直推摇杆时不因 20 度斜投影偏航，水平过桥只输入横向位移', () => {
  const view = cityCamera(844, 390, center, true);
  const up = stickVector(0, -1, view.groundY);
  const delta = screenOffset(view, { x: view.x + up.x, y: view.y + up.y });
  assert.ok(Math.abs(delta.x) < 1e-6 && delta.y < 0);
  assert.deepEqual(stickVector(1, 0, view.groundY), { x: 1, y: 0 });
});
