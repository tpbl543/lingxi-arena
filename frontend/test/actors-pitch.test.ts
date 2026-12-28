import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrthographicCamera, Vector3 } from 'three';
import { modelHeading, projectGround } from '../src/render/projection';
import { Battle } from '../../shared/battle.ts';
import { motion } from '../../models/runtime/motion.ts';
import {
  actorFrame, cameraFocus, cameraHalfHeight, groundScale, orbit, pitch,
} from '../../models/runtime/stage.ts';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, `${a} ≠ ${b}`);

test('固定俯角下脚底对准角色中心，朝向与任意角度的地面弹道一致', () => {
  const h = cameraHalfHeight;
  const camera = new OrthographicCamera(-h, h, h, -h, 0.01, 25);
  function screen(v: Vector3) {
    v.project(camera);
    return {
      x: actorFrame.x + (1 + v.x) * actorFrame.width / 2,
      y: (actorFrame.y + (1 - v.y) * actorFrame.height / 2) * groundScale,
    };
  }
  close(pitch, 52 * Math.PI / 180);
  close(groundScale, Math.sin(pitch));
  close(actorFrame.height * groundScale, actorFrame.width);
  const unit = actorFrame.width / (2 * h);
  for (let i = 0; i < 72; i++) {
    const angle = (i - 36) * Math.PI / 36;
    camera.position.set(...orbit(modelHeading(angle)));
    camera.lookAt(0, cameraFocus, 0);
    camera.updateMatrixWorld();
    const feet = screen(new Vector3());
    close(feet.x, 0);
    close(feet.y, 0);
    const forward = screen(new Vector3(0, 0, 1));
    const direction = projectGround(Math.cos(angle), Math.sin(angle));
    const length = Math.hypot(direction.x, direction.y);
    close(forward.x, direction.x * unit / length);
    close(forward.y, direction.y * unit * groundScale / length);
    const up = screen(new Vector3(0, 1, 0));
    close(up.x, 0);
    close(up.y, -Math.cos(pitch) * unit);
  }
});

test('侧移时沿实际齐射方向出手，跨过正负 π 也不受移动和预瞄干扰', () => {
  const b = new Battle(0, 1);
  const f = b.me;
  Object.assign(f, { vx: 0, vy: 180, angle: Math.PI / 2 });
  motion(b, f);
  b.time += .1;
  const heading = Math.PI - .027;
  for (const delta of [-.12, 0, .12]) b.shoot(f, heading + delta);
  const shot = motion(b, f, .5);
  close(shot.heading, heading);
  close(shot.pose.heading, heading);
  b.time += .03;
  close(motion(b, f, .5).pose.heading, heading);
  assert.equal(f.angle, Math.PI / 2);
  assert.equal(f.vx, 0);
  assert.equal(f.vy, 180);
});

test('由横移切到后退时只反转步频，原版图集仍按实际移动距离播放', () => {
  const b = new Battle(0, 1);
  const f = b.me;
  Object.assign(f, { vx: 0, vy: 140, angle: 0 });
  motion(b, f);
  b.time += .07;
  const side = motion(b, f);
  Object.assign(f, { vx: -140, vy: 0 });
  b.time += .07;
  const back = motion(b, f);
  assert.ok(side.pose.stride > 0);
  close(back.pose.stride, 0);
  close(back.dist, 140 * .14);
  close(motion(b, f).pose.stride, back.pose.stride);
});
