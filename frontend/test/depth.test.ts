import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cityTowerTags } from '../src/render/city-towers.ts';
import { createGame } from '../../shared/simulation/kernel.ts';
import { setup } from '../../shared/test/scenario.ts';
import { configure, standard, wire } from '../src/render/brush.ts';
import { behindWall, raisedBlock, releaseWalls, wallFootprint, wallLayers, wallLift } from '../src/render/depth.ts';
import { grassMask, raisedGrass, releaseGrass } from '../src/render/foliage.ts';
import { groundScale, groundSkew, screenOffset } from '../src/render/projection.ts';
import { layout } from '../../shared/maps.ts';
import { actorFrame } from '../../models/runtime/stage.ts';

const wall = Object.freeze({ x: 0, y: 100, h: 60, w: 120, hp: 10, type: 'building' });
const actor = Object.freeze({ x: 0, y: 50 });

function recorder() {
  const marks: number[][] = [];
  const faces: number[][] = [];
  const stack: number[][] = [];
  let x = 0, y = 0;
  const c: Partial<CanvasRenderingContext2D> = {
    globalAlpha: 1,
    save() { stack.push([x, y, c.globalAlpha!]); },
    restore() { [x, y, c.globalAlpha] = stack.pop()!; },
    translate(dx, dy) { x += dx; y += dy; },
    transform(a, b, u, v, tx, ty) {
      x += tx;
      y += ty;
      faces.push([a, b, u, v, x, y]);
    },
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    resetTransform() {}, drawImage() {}, ellipse() {}, scale() {},
    fillRect(dx, dy, w, h) {
      assert.ok(w > 0 && h > 0, '立面细节宽高必须为正');
      marks.push([x + dx, y + dy, w, h]);
    },
    beginPath() {}, closePath() {}, fill() {}, stroke() {}, fillText() {}, strokeText() {},
    moveTo(dx, dy) { marks.push([x + dx, y + dy]); },
    lineTo() {}, arc() {}, rotate() {}, quadraticCurveTo() {}, setTransform() {},
  };
  return { c: c as CanvasRenderingContext2D, marks, faces, state: () => [x, y, c.globalAlpha, stack.length] };
}

function trackSurfaces(c: CanvasRenderingContext2D) {
  const sheets: (EventTarget & { width: number })[] = [];
  Object.defineProperty(c, 'canvas', { value: { ownerDocument: {
    createElement() {
      const surface = Object.assign(new EventTarget(), { width: 0, getContext: () => recorder().c });
      sheets.push(surface);
      return surface;
    },
  } } });
  return sheets;
}

test('固定俯角下前景墙体保持不透明，遮挡只考虑可见玩家', () => {
  assert.ok(behindWall(actor, wall));
  assert.ok(!behindWall({ x: 0, y: 160 }, wall));
  assert.ok(!behindWall({ x: 0, y: -100 }, wall));
  assert.ok(!behindWall({ x: 120, y: 50 }, wall));
  assert.ok(!behindWall(actor, { ...wall, hp: 0 }));
  const { c, state } = recorder();
  for (const visible of [[], [actor]]) {
    let calls = 0;
    raisedBlock(c, wall, visible, () => {
      calls++;
      assert.equal(state()[0], -wallLift(wall) * groundSkew);
      assert.equal(state()[1], -wallLift(wall));
      assert.equal(c.globalAlpha, 1);
    });
    assert.equal(calls, 1);
    assert.deepEqual(state(), [0, 0, 1, 0]);
  }
});

test('长墙两端深度相同，隐藏者不参与遮挡排序', () => {
  const low = { ...wall, w: 600, h: 30 };
  const far = { x: 265, y: 64 };
  const front = { x: 265, y: 145 };
  const [layer] = wallLayers([low], [front, far]);
  assert.deepEqual(layer.covered, [far]);
  assert.equal(layer.depth, low.y + low.h / 2);
  assert.deepEqual(wallLayers([low], [front])[0].covered, []);
});

test('建筑、木箱、钢板、车辆和临时冰墙都沿用原地面占位，碎片和线稿不升高', () => {
  const { c, state, marks, faces } = recorder();
  for (const id of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    const { blocks } = layout(id, id === 10 ? 'city' : id === 9 ? 'gift' : id === 8 ? 'freight' : 'solo');
    for (const block of [...blocks, { ...wall, w: 28, h: 158, type: 'ice' }]) {
      marks.length = 0;
      faces.length = 0;
      let roofs = 0;
      raisedBlock(c, Object.freeze(block), [], () => { roofs++; }, id);
      const lift = wallLift(block);
      const top = block.y + block.h / 2 - lift;
      const left = block.x - block.w / 2;
      assert.ok(lift > 0);
      let base = { x: left + block.w, y: top + lift };
      let corner;
      if (block.type === 'car') {
        assert.equal(roofs, 0, '车身由各个立面组成，不能再叠加矩形底板和旧车顶');
        const across = block.w > block.h;
        const front = top + lift - block.h;
        // The left rear corner of the cabin rotates with the wheelbase.
        base = { x: left + (across ? .26 : .16) * block.w, y: front + (across ? .16 : .26) * block.h };
        const vertex = marks.find(([x, y]) =>
          Math.abs(x - base.x + lift * groundSkew) < 1e-8 && Math.abs(y - base.y + lift) < 1e-8);
        assert.ok(vertex, '横停和竖停使用相同的投影高度');
        corner = { x: vertex[0], y: vertex[1] };
      } else {
        assert.equal(roofs, 1);
        assert.ok(marks.some(([x, y, w, h]) =>
          x === left - lift * groundSkew && y === top && w === block.w && h === lift));
        assert.deepEqual(faces, [
          [0, -1, groundSkew, 1, left + block.w - lift * groundSkew, top],
          [1, 0, groundSkew, 1, left - lift * groundSkew, top],
        ]);
        corner = { x: faces[0][4], y: faces[0][5] };
      }
      for (const s of [.64, 1, 2.5]) {
        const view = { x: 115, y: 70, s, groundY: groundScale };
        const l = screenOffset(view, { x: left, y: top + lift });
        const r = screenOffset(view, { x: left + block.w, y: top + lift });
        const back = screenOffset(view, { x: left + block.w, y: top + lift - block.h });
        const roof = screenOffset(view, corner), foot = screenOffset(view, base);
        assert.equal(l.y, r.y, '底边应水平');
        assert.ok(Math.abs(roof.x - foot.x) < 1e-8 && roof.y < foot.y, '立柱竖直，屋顶不漂移');
        assert.ok(Math.abs(Math.atan2(back.x - r.x, r.y - back.y) * 180 / Math.PI - 10) < 1e-8,
          '纵深边向右上方倾斜 10°');
        assert.ok(Math.abs(r.x - l.x - block.w * s) < 1e-8);
        assert.ok(Math.abs(l.y - (block.y + block.h / 2 - view.y) * s * groundScale) < 1e-8);
      }
      assert.deepEqual(state(), [0, 0, 1, 0]);
    }
  }
  marks.length = 0;
  let calls = 0;
  raisedBlock(c, { ...wall, hp: 0 }, [actor], () => calls++);
  configure(c, wire);
  raisedBlock(c, wall, [actor], () => calls++);
  assert.equal(calls, 2);
  assert.equal(marks.length, 0);
});

test('立面只缓存静态材质，耐久、残骸、车漆与丢失的画布独立处理', () => {
  const { c, marks, state } = recorder();
  const surfaces = trackSurfaces(c);
  const crate = Object.freeze({ ...wall, type: 'box', max: 10, w: 56, h: 56 });
  let paints = 0;
  const roof = () => { paints++; };
  raisedBlock(c, crate, [], roof);
  raisedBlock(c, { ...crate, x: 100, hp: 5 }, [], roof);
  assert.equal(paints, 1, '同尺寸异地木箱共享静态图像');
  assert.ok(marks.some(([x, , w, h]) => Math.abs(x - 82 + wallLift(crate) * groundSkew) < 1e-8 && w === 18 && h === 3), '耐久条实时跟随受损的箱子');
  surfaces[0].dispatchEvent(new Event('contextlost'));
  raisedBlock(c, crate, [], roof);
  raisedBlock(c, crate, [], roof, 1);
  assert.equal(paints, 3, '丢失画布和切图后重建');
  const car = { ...wall, type: 'car' };
  for (const style of [1, 1, 2]) raisedBlock(c, { ...car, style }, [], roof, 1);
  assert.equal(surfaces.length, 5, '车漆区分颜色');
  assert.equal(paints, 3);
  assert.equal(surfaces[1].width, 0, '切图释放旧掩体缓存');
  releaseWalls(standard);
  assert.ok(surfaces.slice(2).every(tile => tile.width === 0), '离场释放当前掩体缓存');
  marks.length = 0;
  wallFootprint(c, { ...crate, hp: 0 });
  assert.ok(marks.length > 0);
  marks.length = 0;
  configure(c, wire);
  wallFootprint(c, crate);
  wallFootprint(c, { ...crate, hp: 0 });
  assert.equal(marks.length, 0, '线稿不叠加投影或三维残骸');
  assert.deepEqual(state(), [0, 0, 1, 0]);
});

test('高草前景沿用靠近镜头的草叶，镜头外和线稿不添加细节', () => {
  const patch = Object.freeze({ x: 120, y: 140, r: 92 });
  const { c, state, marks } = recorder();
  c.fillText = () => assert.fail('草丛不再绘制文字');
  c.arc = () => assert.fail('草丛底部不能露出整圆底板');
  c.stroke = () => assert.fail('草叶边缘不能露出描边');
  raisedGrass(c, [patch], () => false);
  assert.equal(grassMask([patch], { x: patch.x + 300, y: patch.y }), undefined);
  assert.equal(marks.length, 0);
  raisedGrass(c, [patch]);
  const original = marks.splice(0);
  grassMask([patch], patch)?.(c);
  assert.ok(marks.length > 0 && marks.length < original.length);
  for (const [x, y] of marks) assert.ok(original.some(([a, b]) => x === a && y === b));
  for (let i = 0; i < marks.length; i += 2) assert.ok(marks[i][1] >= patch.y);
  assert.deepEqual(state(), [0, 0, 1, 0]);
  marks.length = 0;
  configure(c, wire);
  raisedGrass(c, [patch]);
  grassMask([patch], patch)?.(c);
  assert.equal(marks.length, 0);
});

test('各地图的草尖高过模型头顶，裁剪范围包含后排草尖，前景草叶保持实色', () => {
  for (const r of [78, 91, 92, 95]) {
    const patch = Object.freeze({ x: 120, y: 140, r });
    const { c, state } = recorder();
    const tips: number[] = [];
    c.quadraticCurveTo = (_cx, _cy, _x, y) => tips.push(y);
    let bound = 0;
    raisedGrass(c, [patch], (_x, _y, radius) => {
      bound = radius;
      return true;
    });
    assert.ok(Math.min(...tips) >= -bound);
    tips.length = 0;
    let opacity = 0;
    c.fill = () => { opacity = Math.max(opacity, c.globalAlpha); };
    grassMask([patch], patch)?.(c);
    assert.ok(Math.min(...tips) < actorFrame.y);
    assert.equal(opacity, 1);
    assert.deepEqual(state(), [0, 0, 1, 0]);
  }
});

test('同半径高草共用分层贴图，前景只取局部，画布丢失后重建', () => {
  const patch = { x: 120, y: 140, r: 92 };
  const { c, marks, state } = recorder();
  const sheets = trackSurfaces(c);
  const widths: number[] = [];
  c.drawImage = (_image, _x, _y, width?: number) => {
    assert.ok(width);
    widths.push(width);
  };
  raisedGrass(c, [patch, { ...patch, x: 410 }]);
  const background = widths.splice(0);
  assert.equal(background.length, 2, '同一视角每片草丛仅绘制一次');
  grassMask([patch], patch)?.(c);
  assert.ok(widths.length > 0 && widths.every(width => width < background[0]));
  assert.equal(marks.length, 0);
  assert.equal(sheets.length, 2, '整丛和分层各缓存一张，两处共用');
  sheets[0].dispatchEvent(new Event('contextlost'));
  raisedGrass(c, [patch]);
  assert.equal(sheets.length, 4);
  sheets[1].dispatchEvent(new Event('contextlost'));
  raisedGrass(c, [patch]);
  assert.equal(sheets.length, 4, '已淘汰的画布不能让重建后的缓存失效');
  sheets[3].dispatchEvent(new Event('contextlost'));
  raisedGrass(c, [patch]);
  assert.equal(sheets.length, 6);
  raisedGrass(c, [{ ...patch, r: 78 }]);
  assert.equal(sheets.length, 8);
  releaseGrass(standard);
  assert.ok(sheets.slice(4).every(sheet => sheet.width === 0), '离场释放不同半径的草叶和整丛画布');
  configure(c, wire);
  widths.length = 0;
  raisedGrass(c, [patch]);
  grassMask([patch], patch)?.(c);
  assert.equal(widths.length, 0);
  assert.deepEqual(state(), [0, 0, 1, 0]);
});

test('迁城塔击停后立即撤掉保护条，普通与线稿同步', () => {
  const game = createGame(setup('city', true), 77);
  const city = game.city!;
  const t = city.towers[2];

  for (const mode of [standard, wire]) {
    Object.assign(t, { down: 0, hp: t.max, lock: 5 });
    const { c, marks } = recorder();
    const words: string[] = [];
    c.fillText = text => words.push(text);
    configure(c, mode);
    const draw = () => cityTowerTags(c, city, 0, false, (x, y) => x === t.x && y === t.y);
    draw();
    assert.deepEqual(words, mode.showText ? ['敌方塔 ', '防夺保护 5秒'] : []);
    assert.ok(marks.some(([, , w, h]) => w === 37 && h === 3));
    marks.length = 0;
    words.length = 0;
    game.damageUnit(t, 1000, game.me);
    draw();
    assert.deepEqual(words, mode.showText ? ['敌方塔 可夺 10秒'] : []);
    assert.ok(marks.every(([, , , h]) => h !== 3));
  }
});
