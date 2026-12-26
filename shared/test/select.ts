// Discover the same three suites as npm test. Pass paths as arguments without shell globbing.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const suites = ['frontend', 'backend', 'shared'].flatMap(area =>
  readdirSync(area + '/test')
    .filter(file => file.endsWith('.test.ts'))
    .map(file => ({ area, name: file.slice(0, -'.test.ts'.length), path: area + '/test/' + file })),
);
const args = process.argv.slice(2);
if (!args.length || (args.length === 1 && args[0] === '--list')) {
  console.log('npm run test:unit -- gift spectate  按文件名前缀或模块选择');
  for (const suite of suites) console.log(suite.area + '/' + suite.name);
  process.exit(0);
}
const paths = new Set<string>();
for (const arg of args) {
  const matches = suites.filter(({ area, name }) =>
    area === arg || name.startsWith(arg) || (area + '/' + name).startsWith(arg));
  if (!arg || !matches.length) throw Error('没有匹配的单测组 ' + arg + '，用 --list 查看可选项');
  for (const { path } of matches) paths.add(path);
}
console.log([...paths].join('\n'));
const run = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...paths], { stdio: 'inherit' });
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
