import { bushes } from '../../shared/city/map';
import { finished, hz, idle, match, maxTicks, scoreWait, seats, step, visible } from '../../shared/city/match';
import { showResults } from '../src/city/hud';
import { cityCamera } from '../src/render/city/camera';
import { createView } from '../src/render/city/view';
import { screenOffset } from '../src/render/projection';

// Loaded only by the browser test into the standalone page, with its real assets.
// A second canvas keeps the fixture out of the game loop and production bundle.
export async function compareGrass() {
  const canvas = document.createElement('canvas');
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  const view = createView(canvas);
  const s = match('practice');
  const me = s.players[0], enemy = s.players[3];
  for (const p of s.players) if (p !== me && p !== enemy) p.dead = 1;
  const patch = bushes[0];
  enemy.x = patch.x;
  enemy.y = patch.y;
  const relative = screenOffset(cityCamera(innerWidth, innerHeight, me, true), enemy);
  const lens = { x: innerWidth / 2 + relative.x, y: innerHeight / 2 + relative.y - 20 };
  async function models(n: number) {
    const end = performance.now() + 30000;
    do {
      view.draw(s, true);
      if (canvas.dataset.models === String(n)) return;
      await new Promise(requestAnimationFrame);
    } while (performance.now() < end);
    throw Error('城战可见模型数量有误，预期 ' + n + ' 实际 ' + canvas.dataset.models);
  }
  function pixels(mode: 'normal' | 'wire' | 'lens') {
    const state = JSON.stringify(s);
    view.draw(s, true, mode !== 'normal', mode === 'lens' ? lens : undefined);
    if (state !== JSON.stringify(s)) throw Error('绘制改变了战局');
    return c.getImageData(0, 0, canvas.width, canvas.height).data;
  }
  const modes = ['normal', 'wire', 'lens'] as const;
  enemy.dead = 1;
  await models(1);
  const empty = modes.map(pixels);
  const compare = () => modes.map((mode, i) => pixels(mode).every((v, j) => v === empty[i][j]));
  enemy.dead = 0;
  if (visible(s, enemy, 0)) throw Error('测试位置没有隐蔽');
  const hidden = compare();
  enemy.reveal = 1;
  await models(2);
  const exposed = compare();
  enemy.reveal = 0;
  await models(1);
  const concealedAgain = compare();
  const wire = pixels('wire');
  let gray = true;
  for (let i = 0; i < wire.length; i += 4) {
    if (wire[i] !== wire[i + 1] || wire[i] !== wire[i + 2]) { gray = false; break; }
  }
  const t = s.towers[2];
  t.x = enemy.x;
  t.y = enemy.y;
  t.carrier = enemy.id;
  await models(2);
  const carrying = compare();
  return { hidden, exposed, concealedAgain, carrying, gray };
}

export function resultExample(tie: boolean) {
  const s = match('practice', 72);
  if (tie) {
    s.tick = maxTicks - 1;
    step(s, idle);
  } else {
    for (let round = 0; round < 2; round++) {
      for (const t of s.towers) {
        if (round && t.id !== 0 && t.id !== 3) continue;
        t.stolen = t.id % 2 === 1;
        const target = seats(t)[0];
        t.x = target.x;
        t.y = target.y;
        t.scoreTime = scoreWait(t) - 1;
      }
      step(s, idle);
      if (!round) for (let i = 0; i < 16 * hz; i++) step(s, idle);
    }
  }
  if (!finished(s)) throw Error('结算样例未结束');
  showResults(s);
}
