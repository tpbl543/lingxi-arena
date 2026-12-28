import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Battle, distance } from '../../shared/battle';
import { modeNames } from '../../shared/modes';
import type { Mode, Input } from '../../shared/protocol';
import { Scenario } from '../src/scenarios';
import { groundScale, stickVector } from '../src/render/projection';

function setup(mode: Mode, stage: number, right?: { x: number; y: number }) {
  return new Scenario(
    new Battle(0, 0, () => {}, null, {
      mode,
      size: mode === 'spy' ? 6 : 3,
      map: mode === 'freight' ? 8 : 0,
      firstSide: 0,
      openingCarrier: 0,
    }),
    stage, right,
  );
}
test('不同俯角下，爆破演练按屏幕向右经过炸药包和 A 点中心，换边仍然对齐', () => {
  for (const scale of [1, groundScale]) {
    const right = stickVector(1, 0, scale);
    for (const stage of [0, 1, 2]) {
      const s = setup('bomb', stage, right);
      const { me, sites, bomb } = s.b;
      for (const target of stage ? [sites[0]] : [bomb, sites[0]]) {
        const dx = target.x - me.x, dy = target.y - me.y;
        assert.ok(dx > 0);
        assert.ok(Math.abs(dx * right.y - dy * right.x) < 1e-8);
      }
    }
  }
});

function play(s: Scenario) {
  const b = s.b,
    f = b.me;
  let last = -1;
  for (let tick = 0; tick < 60 * 60; tick++) {
    const { point: p, title } = s.goal((k) => k, false);
    const d = p ? distance(p, f) : 0;
    const i = s.stage;
    const input: Partial<Input> = {};
    const walk = (range: number) => {
      if (p && d > range) {
        input.mx = (p.x - f.x) / d;
        input.my = (p.y - f.y) / d;
      }
    };
    if (b.mode === 'bomb' || b.mode === 'spy' || b.mode === 'freight') {
      walk(40);
      input.interact = d <= 40 && last === i;
      if (b.mode === 'freight' && i === 1) input.keys = ['1'];
    } else if (b.mode === 'tower') {
      walk(i ? 240 : 10);
      if (i) {
        input.attack = true;
        input.aim = p;
      }
    } else if (b.mode === 'solo' && i < 2) walk(5);
    else if (b.mode === 'duel' && !i) input.keys = [' '];
    else {
      walk(210);
      input.attack = true;
      input.aim = p;
    }
    last = i;
    b.step(1 / 60, input);
    const event = s.update();
    if (event === 'won') return;
    if (event === 'retry' || tick === 3599) {
      throw Error(
        JSON.stringify({
          mode: b.mode,
          i,
          title,
          tick,
          d,
          rank: b.rank,
          x: f.x,
          y: f.y,
          hp: f.hp,
          damage: f.total,
          siege: f.siegeDamage,
          owner: b.bomb?.owner,
          score: b.score,
          reason: b.reason,
          enemy: b.fighters[1].hp,
        }),
      );
    }
  }
}
for (const mode of Object.keys(modeNames).filter(m=>m!=='gift') as Mode[]) {
  test(mode + ' 教程可从开局和每个检查点操作到结算', (t) => {
    let seed = 42;
    t.mock.method(Math, 'random', () => ((seed = Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
    for (let step = 0; step < 3; step++) {
      const s = setup(mode, step);
      play(s);
      assert.equal(s.stage, 2);
      assert.equal(s.b.rank, 1);
    }
  });
}

test('没有实际操作不会推进任何演练', () => {
  for (const mode of Object.keys(modeNames).filter(m=>m!=='gift') as Mode[]) {
    const lesson = setup(mode, 0);
    for (let i = 0; i < 120; i++) {
      lesson.b.step(1 / 60);
      assert.equal(lesson.update(), undefined, mode);
    }
    assert.equal(lesson.stage, 0);
  }
});

test('卧底演练跳过验货送出假件时要求重练，保留已完成的取件步骤', () => {
  const lesson = setup('spy', 1);
  const b = lesson.b;
  b.me.x = b.caseFile!.to.x;
  b.me.y = b.caseFile!.to.y;
  let result;
  for (let i = 0; i < 90 && !result; i++) {
    b.step(1 / 60, { interact: true });
    result = lesson.update();
  }
  assert.equal(result, 'retry');
  assert.equal(lesson.stage, 1);
  assert.equal(b.rank, 2);
});
