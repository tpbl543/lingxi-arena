import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SkillPreview } from '../src/skill-preview';

test('松开只释放当前技能，取消、切换或清空输入后旧按键都失效', () => {
  const preview = new SkillPreview();
  preview.select('r');
  preview.cancel();
  assert.equal(preview.release('r'), false);
  preview.select('q');
  preview.select('e');
  assert.equal(preview.release('q'), false);
  assert.ok(preview.release('e'));
  preview.reset();
  assert.equal(preview.release('e'), false);
  assert.equal(preview.confirmAttack(), false);
});

test('点击模式切换预览、重复取消和确认，确认后的整次按压都不会开火', () => {
  const preview = new SkillPreview();
  preview.select('q', 'click');
  assert.equal(preview.release('q'), false);
  preview.select('q', 'click');
  assert.equal(preview.confirmAttack(), false);
  preview.select('r', 'click');
  preview.select('e', 'click');
  assert.equal(preview.key, 'e');
  assert.ok(preview.confirmAttack());
  preview.cancel();
  assert.ok(preview.blocksAttack);
  assert.equal(preview.release('e'), false);
  assert.ok(preview.blocksAttack);
  preview.release('j');
  assert.equal(preview.blocksAttack, false);
  assert.equal(preview.confirmAttack(), false);
  preview.select('r', 'click');
  assert.ok(preview.confirmAttack());
  preview.reset();
  assert.equal(preview.blocksAttack, false);
  assert.equal(preview.key, '');
});
