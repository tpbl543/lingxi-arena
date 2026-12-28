import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { gameArt } from '../../models/tools/assets';
import { cast } from '../src/city/cast';
import { CAST } from '../../shared/powers';
import { skinIndex } from '../../shared/skins';

const root = new URL('../src/', import.meta.url);
async function bundle(path: string) {
  const res = await build({
    entryPoints: [fileURLToPath(new URL(path, root))],
    bundle: true, write: false, format: 'iife', target: 'es2022', minify: true,
  });
  return res.outputFiles[0].text;
}

// Both outputs share the same rules, roster and templates. Only the standalone
// export needs to carry its own copies of the models and direction sheets.
export async function cityPage(offline: boolean) {
  const assets = gameArt();
  const read = (name: string) => readFileSync(assets.get('/' + name)!.source);
  const pack = (name: string) => gzipSync(read(name)).toString('base64');
  const hashes: string[] = [];
  const data = cast.map(id => {
    const glb = 'models/a' + id + '-0.glb';
    if (!offline) {
      hashes[id] = createHash('sha256').update(read(glb)).digest('hex').slice(0, 16);
      return;
    }
    return [pack(glb), pack('looks/' + (32 + id) + '.webp'), pack('looks/' + id + '.webp')];
  });
  const portraits = cast.map(id => {
    const card = CAST.find(entry => skinIndex(entry.p) === id);
    if (!card) throw Error('缺少原皮头像 ' + id);
    const file = 'looks/a' + id + '-0.jpg';
    const src = offline ? 'data:image/jpeg;base64,' + read(file).toString('base64') : './' + file;
    return { alias: card.alias, color: card.color, src };
  });
  const worker = await bundle(offline ? 'render/city/worker.ts' : '../../models/runtime/render-worker.ts');
  const client = await bundle('city/main.ts');
  const html = readFileSync(new URL('city/index.html', root), 'utf8');
  const style = readFileSync(new URL('city/style.css', root), 'utf8');
  const code = 'const ASSETS=' + JSON.stringify(offline ? data : null) + ',PORTRAITS=' + JSON.stringify(portraits)
    + ',HASHES=' + JSON.stringify(hashes) + ',WORKER=' + JSON.stringify(worker) + ';' + client;
  return html.replace('</head>', () => '<style>' + style + '</style></head>')
    .replace('</body>', () => '<script>' + code.replace(/<\/script/gi, '<\\/script') + '</script></body>');
}
