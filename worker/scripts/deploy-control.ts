import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { validBuild } from '../../shared/releases';

const args = process.argv.slice(2);
const dryRun = args.at(-1) === '--dry-run';
if (dryRun) args.pop();
const npm = process.env.npm_execpath;
if (!npm) throw Error('请从仓库根目录运行 npm run deploy:control -w worker');
const run = (script: string, ...options: string[]) =>
  execFileSync(process.execPath, [npm, 'run', script, ...options], { stdio: 'inherit' });

if (!args.length) {
  run('release');
} else {
  // A locally installed game needs no download. Never distribute an unsigned program.
  const [mode, expected] = args;
  if (args.length !== 2 || mode !== '--local-game' || !validBuild(expected))
    throw Error('本机安装需指定 --local-game 和已验证的游戏程序 SHA-256');
  run('build', '-w', '@arena/backend');
  const game = readFileSync(new URL('../../backend/dist/game.mjs', import.meta.url));
  if (createHash('sha256').update(game).digest('hex') !== expected)
    throw Error('本机游戏程序已变化，请重新验证');
  run('build');
  for (const name of ['target', 'home']) {
    if (readFileSync(new URL(`../dist/${name}.txt`, import.meta.url), 'utf8') !== 'null')
      throw Error('本机安装不允许携带远程更新包');
  }
  console.log('仅发布控制服务，本机游戏程序', expected);
}

const wrangler = fileURLToPath(new URL('./bin/wrangler.js', import.meta.resolve('wrangler/package.json')));
execFileSync(process.execPath, [
  wrangler, 'deploy', '--config', 'wrangler.production.jsonc', '--keep-vars', ...(dryRun ? ['--dry-run'] : []),
], { stdio: 'inherit' });
