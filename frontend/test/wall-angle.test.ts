import assert from 'node:assert/strict';
import { test } from 'node:test';
import { behindWall, wallLift } from '../src/render/depth.ts';

const wall = Object.freeze({ x: 200, y: 180, w: 120, h: 160, hp: 1, type: 'building' });
const left = wall.x - wall.w / 2, right = wall.x + wall.w / 2;
const top = wall.y - wall.h / 2, bottom = wall.y + wall.h / 2;

test('墙体背面和左右边角允许勾勒遮挡部分，正面、远处与碎片不遮挡', () => {
  for (const type of ['building', 'ice', 'box', 'barricade', 'car']) {
    const block = { ...wall, type };
    assert.ok(behindWall({ x: wall.x, y: top - 20 }, block));
    assert.ok(behindWall({ x: left - 20, y: wall.y }, block));
    assert.ok(behindWall({ x: right + 20, y: wall.y }, block));
    assert.ok(!behindWall({ x: wall.x, y: bottom + 20 }, block));
    assert.ok(!behindWall({ x: left - 50, y: wall.y }, block));
    assert.ok(!behindWall({ x: left - 20, y: wall.y }, { ...block, hp: 0 }));
  }
});

test('屋顶竖直抬升，左右两角的轮廓显示范围对称', () => {
  const lift = wallLift(wall);
  const y = top - lift;
  for (const [edge, sign] of [[left, -1], [right, 1]]) {
    assert.ok(behindWall({ x: edge + sign * 25, y }, wall));
    assert.ok(!behindWall({ x: edge + sign * 27, y }, wall));
    assert.ok(!behindWall({ x: edge, y: y - 40 }, wall));
  }
});
