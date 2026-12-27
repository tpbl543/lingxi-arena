// Blender owns the scene. Vite only needs the checked binary exports.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clipNames } from '../../runtime/clips';

const here = fileURLToPath(new URL('.', import.meta.url));
const [command, input, ...args] = process.argv.slice(2);
const destination = command === 'check' ? undefined : args.shift();
const action = command === 'edit' ? args.shift() : undefined;
if (
  !['import', 'export', 'check', 'edit'].includes(command) ||
  !input ||
  (command !== 'check' && (!destination || resolve(input) === resolve(destination))) ||
  (command === 'edit' && !clipNames.some((name) => name === action))
) {
  throw Error('用法见 models/tools/blender/README.md。请指定源目录和独立的输出目录。');
}

function readCatalog() {
  const manifest: unknown = JSON.parse(readFileSync(join(here, '../../manifest.json'), 'utf8'));
  if (!manifest || typeof manifest !== 'object' || !('files' in manifest) || !Array.isArray(manifest.files))
    throw Error('模型目录缺失');
  const rows: { key: string; file: string }[] = [];
  const paths = new Set<string>();
  for (const entry of manifest.files as unknown[]) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      !('key' in entry) ||
      !('file' in entry) ||
      typeof entry.key !== 'string' ||
      !/^a\d+-\d+$/.test(entry.key) ||
      typeof entry.file !== 'string' ||
      !/^characters\/[0-9]+-[^/\\]+\/[0-9]+-[^/\\]+\.blend$/.test(entry.file) ||
      paths.has(entry.file) ||
      rows.some((row) => row.key === entry.key)
    )
      throw Error('模型标识或文件路径无效');
    paths.add(entry.file);
    rows.push({ key: entry.key, file: entry.file });
  }
  return rows;
}

const jobs = readCatalog()
  .filter(({ key }) => !args.length || args.includes(key))
  .map(({ key, file }) => {
    const source = resolve(input, command === 'import' ? key + '.glb' : file);
    const output = destination && resolve(destination, command === 'export' ? key + '.glb' : file);
    if (!existsSync(source)) throw Error('找不到输入文件 ' + source);
    if (output && existsSync(output)) throw Error('请使用新目录，已有文件 ' + output);
    return { source, output, action, actions: clipNames };
  });
if (!jobs.length || (args.length && args.length !== jobs.length)) throw Error('角色档位无效或重复');

const skill = process.env.BLENDER_CLI_SKILL ?? join(homedir(), '.codex/skills/blender-cli');
const modules = join(homedir(), '.cache/lingxi-arena/blender-python');
if (!process.env.NUMPY_LIB && existsSync(join(modules, 'numpy'))) process.env.NUMPY_LIB = modules;
const tool = command === 'export' ? 'export' : 'import';
const folder = mkdtempSync(join(tmpdir(), 'lingxi-blender-'));
try {
  const queue = join(folder, 'queue.json');
  writeFileSync(queue, JSON.stringify(jobs), { mode: 0o600 });
  const child = spawnSync(
    process.env.PYTHON ?? 'python3',
    [
      join(skill, 'scripts/run_blender.py'),
      '--plan',
      join(here, tool + '.json'),
      '--script',
      join(here, tool + '.py'),
      '--timeout',
      '1800',
      '--',
      queue,
    ],
    { stdio: 'inherit' },
  );
  if (child.error) throw child.error;
  if (child.status !== 0) throw Error('Blender 处理失败，请检查上方错误信息');
} finally {
  rmSync(folder, { recursive: true, force: true });
}
