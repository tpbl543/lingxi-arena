// npm exec -- tsx frontend/scripts/city.ts [output.html] from repo root
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { gameArt } from '../../models/tools/assets';
import { cast } from '../src/city/cast';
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
const code = 'const ASSETS=' + JSON.stringify(data) + ',WORKER=' + JSON.stringify(worker) + ';' + client;
const out = process.argv[2] ?? 'frontend/dist/city.html';
mkdirSync(dirname(out), { recursive: true });
writeFileSync(
  out,
  html.replace('</body>', () => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script></body>'),
);
