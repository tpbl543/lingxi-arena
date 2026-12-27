import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { clipNames } from '../../models/runtime/clips.ts';
import { gameArt } from '../../models/tools/assets.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAST } from '../../shared/powers.ts';
import { skinIndex, grades } from '../../shared/skins.ts';

import { coords, courierFrames } from '../../models/shared/atlas.ts';
import { sheetId, octant } from '../../models/shared/directions.ts';
import { approachAngle, showcase, release } from '../../models/runtime/pose.ts';
import { orbit } from '../../models/runtime/stage.ts';

test('八向回退和三维视角共用当前角色的档位及发射方向', () => {
  for (const hero of CAST)
    for (const tier of grades.keys()) {
      const id = skinIndex(hero.p);
      const sheet = sheetId(id, tier);
      assert.equal(sheet, tier === 4 ? 25 + Math.ceil(id / 4) : id);
      for (let i = 0; i < 8; i++) {
        const angle = (i * Math.PI) / 4;
        const [x, , z] = orbit(angle);
        assert.equal(octant(angle), i);
        assert.ok(
          Math.abs(Math.atan2(z, -x) - angle) < 1e-6 || Math.abs(Math.atan2(z, -x) + 2 * Math.PI - angle) < 1e-6,
        );
        const row = [-1, 2, 3, 2, -1, 1, 0, 1][i];
        for (let p = 0; p < (id === 0 && tier === 4 ? 8 : 4); p++) {
          const face =
            row >= 0
              ? coords[32 + id][row * 5 + tier]
              : id === 0 && tier === 4
                ? courierFrames[p]
                : coords[sheet][(tier === 4 ? (id - 1) % 4 : tier) * 4 + p];
          assert.ok(face[2] > 0 && face[3] > 0);
        }
      }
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

test('全部 Blender 工程与随包动作对应且模型可独立加载', () => {
  const models = new URL('../../models/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', models), 'utf8')) as {
    files: {
      key: string;
      file: string;
      runtime: string;
      sha256: string;
      runtimeSha256: string;
      id: number;
      tier: number;
      slug: string;
    }[];
  };
  const assets = gameArt();
  const keys = new Set<string>();
  for (const entry of manifest.files) {
    assert.equal(entry.key, 'a' + entry.id + '-' + entry.tier);
    assert(!keys.has(entry.key));
    keys.add(entry.key);
    assert.equal(entry.runtime, 'characters/' + entry.slug + '/' + entry.key + '.glb');
    assert(entry.file.startsWith('characters/' + entry.slug + '/' + entry.tier + '-'));
    const blend = readFileSync(new URL(entry.file, models));
    const glb = readFileSync(assets.get('/models/' + entry.key + '.glb')!.source);
    assert.equal(createHash('sha256').update(blend).digest('hex'), entry.sha256, entry.file);
    assert.equal(createHash('sha256').update(glb).digest('hex'), entry.runtimeSha256, entry.runtime);
    assert.equal(glb.toString('ascii', 0, 4), 'glTF');
    assert.equal(glb.readUInt32LE(8), glb.length);
    const document = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString()) as {
      meshes: { extras?: { targetNames?: string[] } }[];
      skins?: { joints: number[] }[];
      buffers: { uri?: string }[];
      images: { bufferView: number; uri?: string }[];
      animations: { name: string; channels: unknown[]; samplers: unknown[] }[];
    };
    assert.deepEqual(document.animations.map((a) => a.name).sort(), [...clipNames].sort());
    assert(document.animations.every((a) => a.channels.length && a.samplers.length));
    assert(document.images.length && document.images.every((i) => Number.isInteger(i.bufferView) && !i.uri));
    assert(document.buffers.every((b) => !b.uri));
    if (entry.id === 5) assert(document.meshes.some((m) => m.extras?.targetNames?.includes('上版下颌')));
    else assert(document.skins?.some((s) => s.joints.length > 0));
  }
  assert.equal(keys.size, CAST.length * grades.length);
});
