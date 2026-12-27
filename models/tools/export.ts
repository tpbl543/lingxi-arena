// Importing a GLB would overwrite the artist's edits. This command only reads .blend files.
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gameArt } from './assets';
import { clipNames } from '../runtime/clips';

const root = resolve(import.meta.dirname, '..');
const requests = new Set(process.argv.slice(2));
const manifest = join(root, 'manifest.json');
const catalog = JSON.parse(readFileSync(manifest, 'utf8')) as {
  files: {
    key: string;
    file: string;
    runtime: string;
    sha256: string;
    runtimeSha256: string;
    bytes: number;
    runtimeBytes: number;
  }[];
};
const art = gameArt();
const digest = (b: Buffer) => createHash('sha256').update(b).digest('hex');
const jobs = catalog.files.flatMap((entry) => {
  if (requests.size && !requests.has(entry.key)) return [];
  const destination = art.get('/models/' + entry.key + '.glb')?.source;
  if (
    !destination ||
    destination !== join(root, entry.runtime) ||
    !/^characters\/\d{2}-[^/\\]+\/[0-4]-[^/\\]+\.blend$/.test(entry.file)
  )
    throw Error('未知模型路径 ' + entry.key);
  const source = readFileSync(join(root, entry.file));
  const sha256 = digest(source);
  if (
    !requests.size &&
    entry.sha256 === sha256 &&
    existsSync(destination) &&
    digest(readFileSync(destination)) === entry.runtimeSha256
  )
    return [];
  return [{ entry, destination, sha256, bytes: source.length }];
});
if (requests.size && jobs.length !== requests.size) throw Error('请使用有效的模型编号，例如 a5-4');
if (!jobs.length) console.log('所有模型均为最新版本');
else refresh();

function refresh() {
  const out = mkdtempSync(join(root, '.export-'));
  const ids = jobs.map((j) => j.entry.key);
  function run(args: string[]) {
    const result = spawnSync(
      process.execPath,
      ['--import', 'tsx', join(root, 'tools/blender/bridge.ts'), ...args, ...ids],
      {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) throw Error(result.stdout.slice(-1500) + result.stderr.slice(-1500));
    return result.stdout;
  }
  try {
    // Base skins share filenames. Preserve the manifest order used by bridge.ts.
    const stats: { name: string; values: Record<string, unknown> }[] = [];
    for (const line of run(['check', root]).split('\n')) {
      const match = /^VERIFIED (.+?) (\{.*\})$/.exec(line);
      if (match) stats.push({ name: match[1], values: JSON.parse(match[2]) });
    }
    if (stats.length !== jobs.length) throw Error('Blender 检查记录不完整');
    run(['export', root, out]);
    for (const { entry, bytes, sha256 } of jobs) {
      const data = readFileSync(join(out, entry.key + '.glb'));
      const info = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)).toString()) as {
        animations?: { name: string; channels: unknown[] }[];
        images?: { bufferView?: number }[];
      };
      const key = entry.file.split('/').pop()!.slice(0, -6);
      const infoRow = stats.shift();
      const details = infoRow?.name === key ? infoRow.values : undefined;
      if (
        !details ||
        !info.images?.length ||
        info.images.some((i) => i.bufferView === undefined) ||
        !clipNames.every((name) => info.animations?.some((a) => a.name === name && a.channels.length)) ||
        sha256 !== digest(readFileSync(join(root, entry.file)))
      )
        throw Error('导出校验失败 ' + entry.key);
      Object.assign(entry, details, { bytes, sha256, runtimeBytes: data.length, runtimeSha256: digest(data) });
    }
    for (const { entry, destination } of jobs) renameSync(join(out, entry.key + '.glb'), destination);
    writeFileSync(join(out, 'manifest.json'), JSON.stringify(catalog, null, 2) + '\n');
    renameSync(join(out, 'manifest.json'), manifest);
    console.log('已从 Blender 更新 ' + jobs.length + ' 套模型');
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}
