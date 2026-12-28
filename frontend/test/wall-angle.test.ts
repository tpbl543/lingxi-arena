import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundSkew } from '../src/render/projection.ts';
import { behindWall, wallLift } from '../src/render/depth.ts';

const wall = Object.freeze({ x: 200, y: 180, w: 120, h: 160, hp: 1, type: 'building' });
const left = wall.x - wall.w / 2, right = wall.x + wall.w / 2;
const top = wall.y - wall.h / 2, bottom = wall.y + wall.h / 2;

test('墙体背面与左侧允许勾勒遮挡部分，正面、右侧、远处与碎片不遮挡', () => {
  for (const type of ['building', 'ice', 'box', 'barricade', 'car']) {
    const block = { ...wall, type };
    assert.ok(behindWall({ x: wall.x, y: top - 20 }, block));
    assert.ok(behindWall({ x: left - 20, y: wall.y }, block));
    assert.ok(!behindWall({ x: right + 20, y: wall.y }, block));
    assert.ok(!behindWall({ x: wall.x, y: bottom + 20 }, block));
    assert.ok(!behindWall({ x: left - 50, y: wall.y }, block));
    assert.ok(!behindWall({ x: left - 20, y: wall.y }, { ...block, hp: 0 }));
  }
});

test('取景倾斜后，竖直轮廓的两侧边界随遮挡深度平移', () => {
  const lift = wallLift(wall);
  const y = top - lift;
  const start = lift * groundSkew;
  const end = (lift + 22) * groundSkew;
  for (const [edge, sign] of [[left - end, -1], [right - start, 1]]) {
    assert.ok(behindWall({ x: edge + sign * 25, y }, wall));
    assert.ok(!behindWall({ x: edge + sign * 27, y }, wall));
    assert.ok(!behindWall({ x: edge, y: y - 40 }, wall));
  }
});
