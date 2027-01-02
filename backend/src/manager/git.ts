import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { buildGame } from './build';

const run = promisify(execFile);

// Only local configuration controls the repository and directory. Never run commands
// from the heartbeat, install scripts from the checkout, or pull in a developer's tree.
export function gitSource(repository: string, directory: string) {
  const url = URL.canParse(repository) ? new URL(repository) : undefined;
  if (isAbsolute(repository)) repository = resolve(repository);
  if (!isAbsolute(repository) && !(url?.protocol === 'https:' && !url.username && !url.password &&
      !url.search && !url.hash)) throw Error('GAME_GIT_URL 需要 HTTPS 仓库地址或本机仓库绝对路径');
  const dir = resolve(directory);
  const marker = join('.git', 'lingxi-managed');
  async function git(cwd: string, signal: AbortSignal, ...args: string[]) {
    const { stdout } = await run('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'core.autocrlf=false', ...args], {
      cwd, signal, timeout: 120000, windowsHide: true,
      env: { PATH: process.env.PATH, HOME: process.env.HOME, SystemRoot: process.env.SystemRoot,
        USERPROFILE: process.env.USERPROFILE, GIT_TERMINAL_PROMPT: '0', GIT_ALLOW_PROTOCOL: 'https:file' },
    });
    return stdout.trim();
  }
  return async (signal: AbortSignal) => {
    if (!existsSync(dir)) {
      const parent = dirname(dir);
      await mkdir(parent, { recursive: true });
      const tmp = await mkdtemp(join(parent, '.lingxi-'));
      try {
        await git(parent, signal, 'clone', '--no-local', '--depth=1', '--single-branch', '--branch', 'main',
          '--no-tags', '--sparse', '--filter=blob:none', '--', repository, tmp);
        await git(tmp, signal, 'sparse-checkout', 'init', '--cone');
        await git(tmp, signal, 'sparse-checkout', 'set', 'backend/src', 'shared');
        await writeFile(join(tmp, marker), '');
        await rename(tmp, dir);
      } finally {
        await rm(tmp, { recursive: true, force: true });
      }
    } else {
      if (!existsSync(join(dir, marker)) ||
          await git(dir, signal, 'config', '--get', 'remote.origin.url') !== repository ||
          await git(dir, signal, 'branch', '--show-current') !== 'main' ||
          await git(dir, signal, 'status', '--porcelain'))
        throw Error('请检查 GAME_GIT_DIR，需使用专用、干净的 main 部署副本');
      await git(dir, signal, 'pull', '--ff-only', '--no-tags', 'origin', 'main');
    }
    signal.throwIfAborted();
    return buildGame(join(dir, 'backend'));
  };
}
