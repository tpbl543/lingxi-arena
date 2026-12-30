import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle, bombRules } from '../../shared/battle';
import { motion } from '../../models/runtime/motion';
import { FinalMoments } from '../src/render/finale';

function sample(mode: 'duel' | 'bomb' | 'tower' = 'duel', hidden = false) {
  const b = new Battle(0, 1, undefined, null, { mode, map: 0, size: mode === 'duel' ? 2 : 3, seed: 9 });
  const track = new FinalMoments();
  const foe = b.fighters[1];
  const shot = { x: 100, y: 10, vx: 500, vy: 0, type: 'bolt', color: '#ffffff', r: 8 };
  b.shots.push(shot);
  const capture = (ms: number) => {
    b.time = ms / 1000;
    const record = track.record(b, { viewer: b.me, x: b.me.x, y: b.me.y }, ms, () => true)!;
    record(b.me, motion(b, b.me));
    if (!hidden) record(foe, motion(b, foe));
  };
  capture(0);
  foe.x += 12;
  shot.x += 20;
  capture(40);
  b.shots.length = 0;
  return { b, foe, track };
}

test('终局回放仅使用已绘制的姿势，按慢动作时间插值且不改写战局', () => {
  const { b, foe, track } = sample();
  b.hit(foe, b.me, 9999);
  b.winner = b.me.id;
  b.rank = 1;
  const { x, y } = foe;
  const clip = track.finish(b, 60)!;
  assert.equal(clip.target.text, 'KO');
  const halfway = clip.sample(clip.lead / 2);
  assert.equal(halfway.actors[1].x, x - 6);
  assert.equal(halfway.shots[0].x, 110);
  assert.equal(clip.sample(clip.lead).actors[1].flash, 1);
  assert.equal(clip.sample(clip.duration).actors.length, 1);
  assert.equal(b.shots.length, 0);
  assert.deepEqual([foe.x, foe.y, foe.dead, b.rank, b.time], [x, y, true, 1, .04]);
  assert.equal(track.finish(b, 61), undefined);
});

test('被击败显示被 KO，已隐藏的对手不能被结算包重新带进回放', () => {
  const { b, foe, track } = sample('duel', true);
  b.hit(b.me, foe, 9999);
  b.winner = foe.id;
  b.rank = 2;
  const clip = track.finish(b, 60)!;
  assert.equal(clip.target.text, '被 KO');
  assert.deepEqual(clip.sample(20).actors.map(f => f.id), [b.me.id]);
  const other = sample('duel', true);
  other.b.hit(other.foe, other.b.me, 9999);
  other.b.winner = 0;
  other.b.rank = 1;
  assert.equal(other.track.finish(other.b, 60), undefined);
});

test('只在整场决胜爆炸或核心摧毁时播放，普通回合、超时、跨局、掉帧不误播', () => {
  for (const kind of ['round', 'bomb', 'timeout', 'tower', 'different', 'gap']) {
    const { b, track } = sample(kind === 'tower' ? 'tower' : 'bomb');
    b.bomb = { x:100, y:200, site:0, owner:null };
    if (kind !== 'round') b.score[0] = bombRules.wins - 1;
    if (kind === 'tower') b.towers.find(t => t.core)!.hp = 0;
    b.endRound(0, kind === 'tower' ? '摧毁核心' : kind === 'timeout' ? '守住据点' : '引爆成功');
    if (kind === 'different') b.round++;
    const clip = track.finish(b, kind === 'gap' ? 800 : 60);
    assert.equal(clip?.target.text, kind === 'tower' ? '核心摧毁' : kind === 'bomb' ? '引爆成功' : undefined);
  }
});
