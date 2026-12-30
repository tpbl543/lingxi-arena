import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle } from '../../shared/battle';
import { Finisher, latestFinish } from '../src/render/finisher';
import { POWERS } from '../../shared/powers';
import { HitMotion } from '../src/render/feedback';

test('重击首帧可见，短暂停顿不影响模拟，同一事件重复到达不会续震', () => {
  const b = new Battle(1, 1), motion = new HitMotion();
  const e = { x: 0, y: 0, d: 0.24, life: 0.24 };
  const start = motion.sample(b, 100, 'full', true, e);
  assert.ok(!start.hold && Math.abs(start.dx) <= 3 && Math.abs(start.dy) <= 3);
  b.step(1 / 60);
  const again = { ...e, life: e.life - b.time };
  assert.ok(motion.sample(b, 122, 'full', true, again).hold);
  assert.ok(!motion.sample(b, 143, 'full', true, again).hold);
  assert.equal(b.time, 1 / 60);
  assert.equal(Math.abs(motion.sample(b, 355, 'full', true, again).dx), 0);
  b.shake = 4;
  assert.deepEqual(motion.sample(b, 362, 'full', false, e), { hold: false, dx: 0, dy: 0 });
  motion.sample(b, 380, 'full', true, e);
  assert.ok(!motion.sample(b, 392, 'wire', true, e).hold);
});

test('终结横幅只采样可见的本人击败，重复帧不重播，换局立刻清除', () => {
  const b = new Battle(1, 1), ribbon = new Finisher();
  const e = { x: 80, y: 80, type: 'elimination', msg: 5, attacker: b.me.id, d: .5, life: .5 };
  b.fx.push(e, { ...e, attacker: b.me.id + 1 }, { ...e, type: 'sigil' });
  assert.equal(latestFinish(b, () => false), undefined);
  assert.equal(latestFinish(b, () => true), e);
  ribbon.sample(b, 100, e);
  assert.equal(ribbon.power, POWERS[1]);
  b.time += .12;
  ribbon.sample(b, 220, { ...e, life: .38 });
  assert.ok(ribbon.progress > .1);
  ribbon.sample(b, 980);
  assert.ok(ribbon.power);
  ribbon.sample(b, 1221);
  assert.equal(ribbon.power, undefined);
  b.time += 2;
  ribbon.sample(b, 2100, e);
  assert.ok(ribbon.power);
  b.round++;
  ribbon.sample(b, 2110);
  assert.equal(ribbon.power, undefined);
});
