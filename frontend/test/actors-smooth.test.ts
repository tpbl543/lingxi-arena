import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group, VectorKeyframeTrack } from 'three';
import { Battle } from '../../shared/battle.ts';
import { clipNames, createPlayer } from '../../models/runtime/clips.ts';
import { motion } from '../../models/runtime/motion.ts';
import { showcase } from '../../models/runtime/pose.ts';

function close(actual: number, expected: number) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);
}

// Give idle and every cast a deliberately wide stance. The support poses in
// run only occur at a quarter-cycle for L and three quarters for R.
function samplePlayer() {
  const actor = new Group();
  const joints = ['Hips', 'Spine', 'Foot_L', 'Foot_R'].map((name) => {
    const node = new Group();
    node.name = name;
    actor.add(node);
    return node;
  });
  const clips = clipNames.map((name, index) => {
    const times = [0, .25, .5, .75, 1];
    const tracks = joints.map((joint, i) => {
      const values = times.flatMap((t) => {
        if (joint.name === 'Spine') return [index, 0, 0];
        if (joint.name === 'Hips') return [0, index, 0];
        const side = i === 2 ? 1 : -1;
        if (name !== 'run') return [side * 2, 0, 0];
        const phase = t * Math.PI * 2;
        return [side * .5, Math.max(0, -side * Math.sin(phase)), side * Math.cos(phase)];
      });
      return new VectorKeyframeTrack(joint.name + '.position', times, values);
    });
    return new AnimationClip(name, 1, tracks);
  });
  const [hips, spine, left, right] = joints.map((joint) => joint.position);
  return { ...createPlayer(actor, clips), hips, spine, left, right };
}

test('慢走以各腿着地姿势收短步幅，两脚不退回待机的宽站姿', () => {
  const actor = samplePlayer();
  const run = showcase(0, 0, 2);
  for (const reach of [.4, .7, 1]) {
    actor.apply({ ...run, reach });
    close(actor.left.x - actor.right.x, 1);
    close(actor.left.z - actor.right.z, 2 * reach);
    actor.apply({ ...run, reach, stride: Math.PI / 2 });
    close(actor.left.y, 0);
    close(actor.right.y, reach);
    actor.apply({ ...run, reach, stride: -Math.PI / 2 });
    close(actor.left.y, reach);
    close(actor.right.y, 0);
  }
  actor.dispose();
});

test('各技能、普攻和蓄力保持当前脚步，重复采样同皮肤的角色相互独立', () => {
  const actor = samplePlayer();
  const walk = { ...showcase(0, 0, 2), reach: .65, stride: .73 };
  actor.apply(walk);
  const left = actor.left.clone(), right = actor.right.clone();
  for (const skill of [-1, 0, 1, 2]) {
    for (const charged of [true, false]) {
      actor.apply(showcase(0, 0, 0));
      close(actor.left.x - actor.right.x, 4);
      actor.apply({ ...walk, skill, charge: +charged, strike: +!charged });
      close(actor.spine.x, skill + 3);
      close(actor.hips.y, 1);
      close(actor.left.distanceTo(left), 0);
      close(actor.right.distanceTo(right), 0);
    }
  }
  actor.apply({ ...walk, evade: .5 });
  close(actor.hips.y, 6);
  actor.apply(walk);
  close(actor.left.distanceTo(left), 0);
  actor.dispose();
});

test('步幅和步频随移速分别增加，横移和后退不停步，停下后平滑归位', () => {
  const b = new Battle(0, 1);
  const f = b.me;
  f.angle = 0;
  motion(b, f);
  function advance(vx: number, vy: number) {
    Object.assign(f, { vx, vy });
    const before = motion(b, f).pose.stride;
    for (let i = 0; i < 30; i++) {
      b.time += 1 / 60;
      motion(b, f);
    }
    const pose = motion(b, f).pose;
    return { ...pose, delta: pose.stride - before };
  }
  const walk = advance(55, 0), normal = advance(190, 0), run = advance(275, 0);
  assert.ok(walk.delta > 0 && walk.delta < normal.delta && normal.delta < run.delta);
  assert.ok(walk.reach! < normal.reach! && normal.reach! < run.reach!);
  close(walk.speed, 1);
  const side = advance(0, 190);
  close(side.delta, normal.delta);
  const back = advance(-190, 0);
  assert.ok(back.delta < 0);
  const idle = advance(0, 0);
  close(idle.speed, 0);
  close(idle.delta, 0);
  b.time = 0;
  close(motion(b, f).pose.stride, 0);
});
