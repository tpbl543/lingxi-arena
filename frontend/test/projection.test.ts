import assert from 'node:assert/strict';
import { test } from 'node:test';
import { projectileContact, boltRadius } from '../../shared/ballistics';
import { WORLD } from '../../shared/maps';
import { CameraPan } from '../src/render/camera-pan';
import {
  fieldCamera, followSubject, groundDirection, groundPosition, groundScale, screenDirection, screenOffset, stickVector,
} from '../src/render/projection';

const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' ≠ ' + expected);
const center = { x: WORLD / 2, y: WORLD / 2 };

test('觉醒拉远时平面和俯视的鼠标落点仍对准判定中心，地图四角仍受限', () => {
  for (const tilted of [false, true]) {
    const look = { x: 50, y: -50 };
    const base = fieldCamera(1000, 660, center, tilted, look);
    const wide = fieldCamera(1000, 660, center, tilted, look, .94);
    close(wide.s, base.s * .94);
    const cursor = screenOffset(wide, center);
    const point = groundPosition(wide, cursor.x, cursor.y);
    close(point.x, center.x);
    close(point.y, center.y);
    for (const x of [0, WORLD]) for (const y of [0, WORLD]) {
      const edge = fieldCamera(1000, 660, { x, y }, tilted, look, .94);
      for (const u of [-500, 500]) for (const v of [-330, 330]) {
        const p = groundPosition(edge, u, v);
        assert.ok(Math.min(p.x, p.y) >= -1e-8 && Math.max(p.x, p.y) <= WORLD + 1e-8);
      }
    }
  }
});

test('斜视与平视都能从屏幕位置还原原有判定圆，模型高度不参与命中', () => {
  for (const tilted of [false, true]) {
    const camera = fieldCamera(1280, 720, center, tilted, { x: 148, y: -81 });
    assert.equal(camera.groundY, tilted ? groundScale : 1);
    for (let i = 0; i < 32; i++) {
      const angle = i * Math.PI / 16;
      for (const [distance, hit] of [[24, true], [26, false], [60, false]] as const) {
        const shot = { x: center.x + Math.cos(angle) * distance, y: center.y + Math.sin(angle) * distance };
        const cursor = screenOffset(camera, shot);
        const restored = groundPosition(camera, cursor.x, cursor.y);
        close(restored.x, shot.x);
        close(restored.y, shot.y);
        assert.equal(projectileContact(center, restored, boltRadius), hit);
      }
    }
  }
});

test('摇杆、瞄准和引导箭头在斜视下指向同一个屏幕方向，保留摇杆力度', () => {
  for (const scale of [1, groundScale]) {
    for (const x of [-.6, 0, .4]) for (const y of [-.5, 0, .8]) {
      const move = stickVector(x, y, scale);
      close(Math.hypot(move.x, move.y), Math.hypot(x, y));
      const aim = groundDirection(x, y, scale);
      close(Math.atan2(move.y, move.x), aim);
      if (x || y) {
        const screen = screenDirection(aim, scale);
        close(Math.cos(screen), x / Math.hypot(x, y));
        close(Math.sin(screen), y / Math.hypot(x, y));
      } else assert.deepEqual(move, { x: 0, y: 0 });
    }
  }
});

test('拖动仅影响俯视相机，第二个指针不会接管，松手回中，场地四边不会露出空白', () => {
  const pan = new CameraPan();
  assert.ok(pan.begin(7, 100, 110));
  assert.ok(!pan.begin(8, 45, 60));
  pan.move(8, 1, 1);
  pan.move(7, 101, 111);
  assert.deepEqual(pan.sample(0, false), { x: 0, y: 0 });
  pan.move(7, 250, 250);
  pan.end(8, 20);
  const drag = pan.sample(30, false);
  assert.deepEqual(drag, { x: 150, y: 140 });
  for (const tilted of [true, false]) {
    const view = fieldCamera(844, 390, center, tilted, drag);
    const p = screenOffset(view, center);
    close(p.x, tilted ? -150 : 0);
    close(p.y, tilted ? -140 : 0);
  }
  pan.end(7, 50);
  assert.equal(pan.dragging, false);
  close(pan.sample(130, false).x, 37.5);
  assert.deepEqual(pan.sample(210, false), { x: 0, y: 0 });
  pan.begin(5, 0, 0);
  pan.move(5, 50, 90);
  pan.end(5, 300);
  assert.deepEqual(pan.sample(300, true), { x: 0, y: 0 });
  for (const [w, h] of [[844, 390], [390, 844], [3840, 2160], [250, 7800]]) {
    for (const x of [0, WORLD]) for (const y of [0, WORLD]) {
      const view = fieldCamera(w, h, { x, y }, true, { x: x ? w : -w, y: y ? h : -h });
      for (const dx of [-w / 2, w / 2]) for (const dy of [-h / 2, h / 2]) {
        const corner = groundPosition(view, dx, dy);
        assert.ok(corner.x >= -1e-8 && corner.y >= -1e-8 && corner.x <= WORLD + 1e-8 && corner.y <= WORLD + 1e-8);
      }
    }
  }
});

test('斜视镜头在地图四角仍能看见自己和头顶标记，松手后能从拖动视角回到角色', () => {
  for (const [w, h] of [[1360, 800], [844, 390], [390, 844]]) {
    for (const x of [20, WORLD - 20]) for (const y of [20, WORLD - 20]) {
      const focus = { x, y }, still = { x: 0, y: 0 };
      const camera = followSubject(fieldCamera(w, h, focus, true, still), focus, w, h, still);
      const p = screenOffset(camera, focus);
      assert.ok(Math.abs(p.x) + 40 * camera.s < w / 2);
      assert.ok(p.y - 115 * camera.s > -h / 2 && p.y + 30 * camera.s < h / 2);
      const hit = groundPosition(camera, p.x, p.y);
      close(hit.x, x);
      close(hit.y, y);
    }
  }
});
