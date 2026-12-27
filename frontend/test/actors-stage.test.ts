import assert from 'node:assert/strict';
import { test } from 'node:test';
import { showcase } from '../../models/runtime/pose.ts';
import { createBattleStage, type RenderedFrame, type RequestFrame } from '../../models/runtime/stage.ts';
import { sheetDirection } from '../../models/shared/directions.ts';

function bitmap(): ImageBitmap {
  let size = 144;
  return {
    get width() { return size; },
    get height() { return size; },
    close() { size = 0; },
  };
}

function fixture() {
  const requests: RequestFrame[] = [];
  const worker = {
    postMessage(request: RequestFrame) { requests.push(request); },
    terminate() {},
  } as Worker;
  const stage = createBattleStage(worker, ['base', 'second'], 2, 'https://example.test/game/');
  const unit = {};
  const drawn: CanvasImageSource[] = [];
  const canvas = {
    drawImage(image: CanvasImageSource, _x: number, _y: number) {
      assert.ok('width' in image && image.width && 'height' in image && image.height);
      drawn.push(image);
    },
  } as CanvasRenderingContext2D;
  function draw(time: number, skill: number, tier = 0) {
    const result = stage.draw(canvas, 0, tier, { ...showcase(time, 0, 2), skill, strike: 1 }, unit);
    stage.finishFrame();
    return result;
  }
  function reply(bitmap?: ImageBitmap, index = requests.length - 1) {
    const data: RenderedFrame = { id: requests[index].id, bitmap };
    worker.onmessage!(new MessageEvent('message', { data }));
  }
  return { draw, drawn, requests, reply, stage };
}

test('技能切换偶发丢帧时保留同一角色的有效画面，下一次绘制立即补帧', () => {
  const { draw, drawn, requests, reply, stage } = fixture();
  const first = bitmap(), recovered = bitmap();
  assert.equal(draw(1, 0), false);
  reply(first);
  assert.ok(draw(1.1, 1));
  reply();
  assert.ok(draw(1.1, 2));
  assert.deepEqual(requests.map(({pose}) => pose.skill), [0, 1, 2]);
  assert.ok(draw(1.11, 2));
  assert.equal(requests.length, 3);
  assert.ok(drawn.every(image => image === first));
  reply(recovered);
  assert.equal(first.width, 0);
  assert.ok(draw(1.11, 2));
  assert.equal(drawn.at(-1), recovered);
  stage.clear();
  assert.equal(recovered.width, 0);
});

test('持续丢帧仍释放旧图并使用图集，已关闭的位图不能提交给战场', () => {
  const { draw, requests, reply, stage } = fixture();
  const first = bitmap(), invalid = bitmap();
  draw(1, 0);
  reply(first);
  draw(1.1, 1);
  invalid.close();
  reply(invalid);
  assert.ok(draw(1.2, 2));
  reply();
  assert.equal(first.width, 0);
  assert.equal(draw(1.3, 2), false);
  assert.equal(requests.length, 3);
  stage.clear();
});

test('换装、时间回退或离开视野后不复用旧图，迟到的补帧也会被释放', () => {
  for (const change of ['outfit', 'rewind', 'hidden']) {
    const { draw, requests, reply, stage } = fixture();
    const first = bitmap(), late = bitmap();
    draw(1, 0);
    reply(first);
    draw(1.1, 1);
    reply();
    assert.ok(draw(1.2, 2));
    if (change === 'hidden') stage.finishFrame();
    const time = change === 'rewind' ? .5 : 1.3;
    const tier = +(change === 'outfit');
    assert.equal(draw(time, 0, tier), false);
    assert.equal(first.width, 0);
    assert.equal(requests.length, 4);
    reply(late, 2);
    assert.equal(late.width, 0);
    assert.equal(draw(time, 0, tier), false);
    stage.clear();
  }
});

test('向左右施法时动作图未就绪仍有同皮肤的斜向图，加载后恢复精确朝向', () => {
  for (const angle of [-.1, .1, Math.PI - .1, Math.PI + .1]) {
    const flip = Math.cos(angle) < 0;
    assert.deepEqual(sheetDirection(angle, false), { row: Math.sin(angle) < 0 ? 1 : 2, flip });
    assert.deepEqual(sheetDirection(angle, true), { row: -1, flip });
  }
  for (const sector of [1, 2, 3, 5, 6, 7]) {
    const angle = sector * Math.PI / 4;
    assert.deepEqual(sheetDirection(angle, false), sheetDirection(angle, true));
  }
});
