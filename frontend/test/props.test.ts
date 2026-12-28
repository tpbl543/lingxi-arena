import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Battle } from '../../shared/battle.ts';
import { CAST } from '../../shared/powers.ts';
import { configure, standard, wire } from '../src/render/brush.ts';
import { groundScale } from '../src/render/projection.ts';
import { drawPickups, raisedBomb, raisedMail, raisedPack, raisedTower, raisedTreasure } from '../src/render/props.ts';
import { treasures } from '../src/render/winter.ts';

function recorder() {
  const scales: number[][] = [];
  const origins: number[][] = [];
  const labels: string[] = [];
  let depth = 0;
  const c: Partial<CanvasRenderingContext2D> = {
    save() { depth++; },
    restore() { assert.ok(depth > 0); depth--; },
    translate(x, y) { origins.push([x, y]); },
    scale(x, y) { scales.push([x, y]); },
    transform(...values) { assert.ok(values.every(Number.isFinite)); },
    rotate(angle) { assert.ok(Number.isFinite(angle)); },
    fillText(value) { labels.push(value); },
    createRadialGradient: () => ({ addColorStop() {} }),
    moveTo(x, y) { assert.ok(Number.isFinite(x + y)); },
    lineTo(x, y) { assert.ok(Number.isFinite(x + y)); },
    arc(x, y, r) { assert.ok(Number.isFinite(x + y + r) && r > 0); },
    fillRect(x, y, w, h) { assert.ok(Number.isFinite(x + y + w + h)); },
    beginPath() {}, closePath() {}, stroke() {}, fill() {}, strokeText() {},
  };
  return { c: c as CanvasRenderingContext2D, origins, scales, labels, balanced: () => assert.equal(depth, 0) };
}

test('补给仅在立体模式补偿地图纵轴，镜头外物品不绘制', () => {
  const items = [
    Object.freeze({ x: 43, y: 17, kind: 'hp' }),
    Object.freeze({ x: 301, y: 42, kind: 'energy' }),
  ];
  for (const policy of [standard, wire]) for (const depth of [false, true]) {
    const { c, origins, scales, balanced } = recorder();
    configure(c, policy);
    drawPickups(c, items, 1, x => x < 100, depth);
    const raised = depth && policy === standard;
    assert.equal(scales.some(([x, y]) => x === 1 && y === 1 / groundScale), raised);
    assert.equal(origins[0][0], items[0].x);
    if (raised) assert.equal(origins[0][1], items[0].y);
    assert.ok(!origins.some(([x]) => x === items[1].x));
    balanced();
  }
});

test('金币和节日礼物保留分值，小地图和黑白线稿不抬高物件', () => {
  const b = new Battle(0, 1, undefined, CAST, { mode: 'gift', size: 4, map: 9, seed: 2027 });
  const values = b.gifts!.ground.map(p => '+' + p.value);
  assert.ok(values.length);
  for (const policy of [standard, wire]) for (const unit of [1, .05]) for (const depth of [true, false]) {
    const { c, scales, labels, balanced } = recorder();
    configure(c, policy);
    treasures(c, b, unit, undefined, depth);
    const showValue = unit === 1 && policy === standard;
    assert.equal(scales.length > 0, showValue && depth);
    assert.deepEqual(labels.filter(text => text.startsWith('+')), showValue ? values : []);
    balanced();
  }
});

test('塔、核心、血包、炸药和信件绘制后恢复画布变换', () => {
  const b = new Battle(0, 1, undefined, CAST, { mode: 'tower', size: 4, map: 0, seed: 2027 });
  const { c, balanced } = recorder();
  assert.ok(b.towers.some(tower => tower.core) && b.towers.some(tower => !tower.core));
  for (const tower of b.towers) raisedTower(c, Object.freeze(tower), '#66ccff', 1);
  for (const state of [true, false]) {
    raisedBomb(c, 16, 18, state, 1);
    raisedTreasure(c, 90, 70, 5, state, 2);
  }
  raisedMail(c, 14, 16, '#ffdb78', 1);
  raisedPack(c, 70, 24, 1);
  balanced();
});
