// npm exec -- tsx frontend/scripts/city.ts [output.html] from repo root
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { gameArt } from '../../models/tools/assets';
import { cast } from '../src/city/cast';
import { CAST } from '../../shared/powers';
import { skinIndex } from '../../shared/skins';
const assets = gameArt();
function pack(path: string) {
  const source = assets.get(path)!.source;
  return gzipSync(readFileSync(source)).toString('base64');
}
const data = cast.map((id) => [
  pack('/models/a' + id + '-0.glb'),
  pack('/looks/' + (32 + id) + '.webp'),
  pack('/looks/' + id + '.webp'),
]);
const portraits = cast.map((id) => {
  const card = CAST.find((entry) => skinIndex(entry.p) === id);
  if (!card) throw Error('缺少原皮头像 ' + id);
  const src = readFileSync(assets.get('/looks/a' + id + '-0.jpg')!.source).toString('base64');
  return { alias: card.alias, color: card.color, src: 'data:image/jpeg;base64,' + src };
});
async function bundle(entry: string) {
  const res = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    format: 'iife',
    target: 'es2022',
    minify: true,
  });
  return res.outputFiles[0].text;
}
const worker = await bundle('frontend/src/render/city/worker.ts');
const client = await bundle('frontend/src/city/main.ts');
const html = readFileSync('frontend/src/city/index.html', 'utf8');
const style = readFileSync('frontend/src/city/style.css', 'utf8');
const code = 'const ASSETS=' + JSON.stringify(data) + ',PORTRAITS=' + JSON.stringify(portraits)
  + ',WORKER=' + JSON.stringify(worker) + ';' + client;
const out = process.argv[2] ?? 'frontend/dist/city.html';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  html.replace('</head>', () => '<style>' + style + '</style></head>')
    .replace('</body>', () => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script></body>'),
);
