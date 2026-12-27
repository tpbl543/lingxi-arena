import assert from 'node:assert/strict';
import { test } from 'node:test';
import { behindWall, wallLift } from '../src/render/depth.ts';
import { azimuth } from '../src/render/projection.ts';

const wall = Object.freeze({ x: 200, y: 180, w: 120, h: 160, hp: 1, type: 'building' });
const left = wall.x - wall.w / 2, right = wall.x + wall.w / 2;
const top = wall.y - wall.h / 2, bottom = wall.y + wall.h / 2;

test('斜视时沿背面和左侧经过的角色可透视，右侧和正面保持实体', () => {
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

test('屋顶随偏航向左上投影，背后两个角的透视范围随之偏移', () => {
  const lift = wallLift(wall);
  const x = lift * Math.sin(azimuth), y = top - lift * Math.cos(azimuth);
  assert.ok(x > 0);
  assert.ok(behindWall({ x: left - 26 - x / 2, y }, wall));
  assert.ok(!behindWall({ x: right + 26 - x / 2, y }, wall));
  assert.ok(!behindWall({ x: left - x, y: y - 40 }, wall));
});
