import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAST, POWERS } from '../../shared/powers.ts';
import { grades, skinIndex } from '../../shared/skins.ts';
import { motionProfile } from '../../models/motions.ts';
import type { Gesture, MotionProfile } from '../../models/rig/types.ts';

const gestures = new Set<Gesture>(['thrust', 'sweep', 'raise', 'guard', 'burst']);

test('每套皮肤使用对应角色目录的步态、普攻与三个技能动作', async () => {
  for (const { p, alias } of CAST) {
    const id = skinIndex(p);
    const folder = String(id).padStart(2, '0') + '-' + alias;
    const { default: local }: { default: Record<(typeof grades)[number], MotionProfile> } =
      await import(`../../models/characters/${folder}/motions.ts`);
    assert.deepEqual(Object.keys(local), grades);
    for (const [tier, grade] of grades.entries()) {
      const motion = motionProfile(id, tier);
      const label = alias + ' · ' + grade;
      assert.equal(motion, local[grade], label);
      assert.equal(motion.gait, alias === '夏娃' ? 'seated' : 'run', label);
      assert.ok(motion.lead === -1 || motion.lead === 1, label);
      for (const n of [motion.stride, motion.swing, motion.bounce])
        assert.ok(n >= 0.6 && n <= 1.35, label);
      assert.ok(motion.attack && gestures.has(motion.attack), label);
      assert.equal(motion.skills.length, POWERS[p].skills.length, label);
      assert.ok(motion.skills.every(skill => gestures.has(skill)), label);
    }
  }
});

test('双手抱箱、抱猫、持伞和托茶盘的动作比原皮收敛', () => {
  for (const [id, tier] of [[0, 2], [5, 1], [5, 2], [11, 1]]) {
    const base = motionProfile(id, 0);
    const held = motionProfile(id, tier);
    assert.ok(held.swing < base.swing);
    assert.ok(held.bounce < base.bounce);
  }
  assert.equal(motionProfile(11, 1).lead, 1);
  assert.equal(motionProfile(5, 4).lead, -1);
});

test('无效的角色与皮肤编号不能借用其他动作', () => {
  for (const value of [-1, 0.1, NaN, Infinity, CAST.length])
    assert.throws(() => motionProfile(value, 0), RangeError);
  for (const value of [-1, 0.1, NaN, Infinity, grades.length])
    assert.throws(() => motionProfile(0, value), RangeError);
});
