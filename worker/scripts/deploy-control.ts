import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const dryRun = args.at(-1) === '--dry-run';
if (dryRun) args.pop();
const npm = process.env.npm_execpath;
if (!npm) throw Error('请从仓库根目录运行 npm run deploy:control -w worker');
if (args.length) throw Error('只支持 --dry-run');
execFileSync(process.execPath, [npm, 'run', 'release'], { stdio: 'inherit' });

const wrangler = fileURLToPath(new URL('./bin/wrangler.js', import.meta.resolve('wrangler/package.json')));
execFileSync(process.execPath, [
  wrangler, 'deploy', '--config', 'wrangler.production.jsonc', '--keep-vars', ...(dryRun ? ['--dry-run'] : []),
], { stdio: 'inherit' });
