import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HealthFeedback } from '../src/render/health';

test('受击后的血条保留短暂的掉血拖尾和冲击脉冲', () => {
  const feedback = new HealthFeedback();
  const unit = { hp: 100, max: 100 };
  feedback.begin(0);
  feedback.track(unit);

  feedback.begin(100);
  unit.hp = 58;
  feedback.track(unit);

  assert.ok(feedback.intensity(unit) > 0.9, '刚受击时应有明显脉冲');
  assert.ok(feedback.trail(unit) > unit.hp, '掉血拖尾应暂时保留原血量位置');
  assert.ok(feedback.trail(unit) <= 100, '拖尾不能超过受击前血量');

  feedback.begin(600);
  feedback.track(unit);
  assert.equal(feedback.trail(unit), unit.hp, '动画结束后拖尾应回到当前血量');
  assert.equal(feedback.intensity(unit), 0, '动画结束后冲击脉冲应消失');
});

test('血量上限变化会重置旧的受击拖尾', () => {
  const feedback = new HealthFeedback();
  const unit = { hp: 80, max: 100 };
  feedback.begin(0);
  feedback.track(unit);
  feedback.begin(50);
  unit.max = 160;
  unit.hp = 120;
  feedback.track(unit);
  assert.equal(feedback.trail(unit), 120);
  assert.equal(feedback.intensity(unit), 0);
});
