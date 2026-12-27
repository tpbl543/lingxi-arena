import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAST } from '../../shared/powers.ts';
import { skinIndex, grades } from '../../shared/skins.ts';
import { coords } from '../src/render/atlas.ts';
import { volume, section } from '../src/render/actors/mesh.ts';
import { skinView, sheetId } from '../src/render/actors/views.ts';
import { courierFrames } from '../src/render/skins.ts';
import { approachAngle, showcase, release } from '../src/render/actors/pose.ts';

test('所有人物和档位只取原角色的朝向、动作和星辉素材', () => {
  const images = coords.map(() => ({ naturalHeight: 1254 }) as HTMLImageElement);
  for (const hero of CAST)
    for (const tier of grades.keys()) {
      const id = skinIndex(hero.p);
      const sheet = sheetId(id, tier);
      const turn = images[32 + id];
      for (let i = 0; i < 8; i++)
        for (let p = 0; p < (id === 0 && tier === 4 ? 8 : 4); p++) {
          const view = skinView(id, tier, (i * Math.PI) / 4, p, turn, images[sheet], courierFrames);
          const row = [-1, 2, 3, 2, -1, 1, 0, 1][i];
          const expected =
            row >= 0
              ? coords[32 + id][row * 5 + tier]
              : id === 0 && tier === 4
                ? courierFrames[p]
                : coords[sheet][(tier === 4 ? (id - 1) % 4 : tier) * 4 + p];
          const { image, x, y, w, h } = view.face;
          assert.equal(image, row < 0 ? images[sheet] : turn);
          assert.deepEqual([x, y, w, h], expected.slice(0, 4));
          assert.equal(view.seated, id === 3);
          assert.ok(view.face.height > 0 && view.orthogonal.height > 0);
        }
    }
});
test('原图空隙保持贯通，轮廓网格封闭且有前后体积', () => {
  const n = 24,
    mask = new Uint8Array(n * n).fill(1);
  for (let y = 8; y < 14; y++) mask.fill(0, y * n + 9, y * n + 13);
  const { vertices, indices } = volume(mask, n, section(mask, n), 0.5, 1, 1);
  const edges = new Map<string, number>();
  assert.ok(vertices.every(Number.isFinite));
  const z = vertices.filter((_, i) => i % 5 === 2);
  assert.ok(Math.max(...z) > 0.08 && Math.min(...z) < -0.08);
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = indices[i + j],
        b = indices[i + ((j + 1) % 3)];
      assert.ok(a * 5 < vertices.length);
      const key = [Math.min(a, b), Math.max(a, b)].join('/');
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  assert.ok([...edges.values()].every((count) => count === 2));
  for (let i = 0; i < vertices.length; i += 5) {
    const x = Math.round(vertices[i + 3] * n),
      y = Math.round(vertices[i + 4] * n);
    assert.ok(x <= 9 || x >= 13 || y <= 8 || y >= 14);
  }
});
test('跨正负 π 短弧转身，出手动作循环连续', () => {
  const a = Math.PI - 0.1,
    b = 0.1 - Math.PI,
    mid = approachAngle(a, b, 0.02);
  assert.ok(mid > a && mid < Math.PI);
  assert.ok(Math.abs(approachAngle(mid, b, 0.02) - approachAngle(a, b, 0.04)) < 1e-8);
  assert.deepEqual([release(0), release(0.065), release(0.34)], [0, 1, 0]);
  const before = showcase(0.99999, 0, 3),
    after = showcase(1, 0, 3);
  assert.ok(Math.abs(before.charge - after.charge) < 0.001);
  assert.ok(Math.abs(before.strike - after.strike) < 0.001);
});
