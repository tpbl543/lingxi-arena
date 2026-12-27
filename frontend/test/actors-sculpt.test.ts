import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Mesh } from 'three';
import { CAST, CHARLOTTE } from '../../shared/powers.ts';
import { skinIndex, grades } from '../../shared/skins.ts';
import { coords, courierFrames } from '../../models/shared/atlas.ts';
import { sheetId } from '../../models/shared/directions.ts';
import { volume, section } from '../../models/sculpt/mesh.ts';
import { skinView } from '../../models/sculpt/views.ts';
import { eyelidClosure } from '../../models/characters/05-夏萝可/sculpt/solid-rig.ts';
import { charlotteSkull } from '../../models/characters/05-夏萝可/sculpt/charlotte-head.ts';
import { faceUV, studies } from '../../models/characters/05-夏萝可/sculpt/charlotte-face.ts';
import { showcase } from '../../models/runtime/pose.ts';
import { gameArt } from '../../models/tools/assets.ts';

test('所有人物和档位只取原角色的朝向、动作和星辉素材', () => {
  const images = coords.map(() => ({ naturalHeight: 1254 }) as HTMLImageElement);
  for (const hero of CAST)
    for (const tier of grades.keys()) {
      const id = skinIndex(hero.p);
      const sheet = sheetId(id, tier);
      const turn = images[32 + id];
      const view = skinView(id, tier, turn, images[sheet]);
      for (const [cut, idx] of [
        [view.face, 15 + tier],
        [view.rear, tier],
      ] as const) {
        assert.equal(cut.image, turn);
        assert.deepEqual([cut.x, cut.y, cut.w, cut.h], coords[32 + id][idx].slice(0, 4));
      }
      assert.equal(view.orthogonal.image, images[sheet]);
      const row = tier === 4 ? (id - 1) % 4 : tier;
      const cell = id === 0 && tier === 4 ? courierFrames[5] : coords[sheet][row * 4];
      const { x, y, w, h } = view.orthogonal;
      assert.deepEqual([x, y, w, h], cell.slice(0, 4));
      assert.equal(view.seated, id === 3);
      assert.ok(view.face.height > 0 && view.rear.height > 0 && view.orthogonal.height > 0);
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
test('夏萝可眼睑按姿态时间依次闭合再睁开，转头或回放不改变进度', () => {
  const frame = (t: number) => Math.round(3 * eyelidClosure(t));
  const samples = [1.8, 1.915, 1.94, 1.99, 2.04, 2.065, 2.12];
  assert.deepEqual(samples.map(frame), [0, 1, 2, 3, 2, 1, 0]);
  for (const t of samples) {
    assert.equal(frame(t + 3.8), frame(t));
    assert.equal(frame(showcase(t, Math.PI, 3).time), frame(showcase(t, 0, 1).time));
  }
});

test('夏萝可五套立绘的正面采样对称，转头不越到另一侧的五官', () => {
  assert.equal(studies.length, grades.length);
  for (const tier of grades.keys()) {
    const geometry = new BufferGeometry();
    const vertices = [-70, -32, 0, 32, 70].flatMap(x => [x / 140, -15 / 140, 70 / 140]);
    geometry.setAttribute('position', new Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute([0.25, 0, 0.43, 0, 0.5, 0, 0.57, 0, 0.75, 0], 2));
    faceUV(new Mesh(geometry), tier);
    const flat = geometry.getAttribute('uv');
    const painted = geometry.getAttribute('portraitUV');
    assert.ok([...flat.array, ...painted.array].every(Number.isFinite));
    assert.ok(Math.abs(flat.getX(1) + flat.getX(3) - 2 * flat.getX(2)) < 1e-6);
    assert.equal(flat.getY(1), flat.getY(3));
    assert.ok(painted.getZ(0) < 0.02 && painted.getZ(4) > 0.48);
    for (const [i, eye] of studies[tier].eyes.entries()) {
      const x = (painted.getZ(1 + i * 2) - 0.25) * 400 + studies[tier].camera[0];
      assert.ok(Math.abs(x - eye[0]) < eye[2] / 2, '立绘眼睛与三维眼眶错位');
    }
  }
});

test('夏萝可各套立绘的脸颊左右对称，下颌逐渐收窄并在下巴闭合', () => {
  for (const tier of grades.keys()) {
    let width = Infinity;
    let height = Infinity;
    for (let i = 0; i <= 144; i++) {
      const t = i / 144;
      const [x, y, z] = charlotteSkull(tier, Math.PI / 2, t);
      assert.ok(y < height && x >= 0);
      height = y;
      if (y > -0.1) continue;
      assert.ok(x < width, '下颌出现反向突起');
      width = x;
      const [left, level, depth] = charlotteSkull(tier, -Math.PI / 2, t);
      assert.ok(Math.abs(left + x) < 1e-8 && level === y && depth === z);
      const front = charlotteSkull(tier, 0, t)[2];
      const back = charlotteSkull(tier, Math.PI, t)[2];
      assert.ok(front >= back);
      if (i === 144) assert.ok(width < 1e-8 && front - back < 1e-8);
    }
  }
});

test('夏萝可制作时按衣橱顺序取同一档位的大图，避免误用零的皮肤', () => {
  const files = gameArt();
  const id = skinIndex(CHARLOTTE);
  assert.equal(id, 5);
  for (const tier of grades.keys()) {
    const key = 'a' + id + '-' + tier + '.jpg';
    const art = files.get('/looks/' + key);
    assert.ok(art);
    assert.equal(art.mime, 'image/jpeg');
    assert.ok(art.source.replaceAll('\\', '/').endsWith('/05-夏萝可/' + key));
  }
});

test('上版下颌形态键只改变左右下颌，两侧加宽时不挪动五官中线及下巴尖端', () => {
  for (const tier of grades.keys()) {
    for (const side of [-1, 1]) {
      const theta = side * Math.PI / 2;
      const jaw = charlotteSkull(tier, theta, 12 / 17);
      const old = charlotteSkull(tier, theta, 12 / 17, true);
      assert.ok((jaw[0] - old[0]) * side > 0.04);
      assert.deepEqual(jaw.slice(1), old.slice(1));
      for (const t of [0, 0.15, 0.32, 1]) {
        assert.deepEqual(charlotteSkull(tier, theta, t), charlotteSkull(tier, theta, t, true));
      }
    }
    for (let i = 0; i <= 144; i++) {
      assert.deepEqual(charlotteSkull(tier, 0, i / 144), charlotteSkull(tier, 0, i / 144, true));
    }
  }
});
