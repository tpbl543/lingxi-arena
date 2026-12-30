import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { build } from 'vite';
import { gameArt } from '../../models/tools/assets.ts';

// Keep the release tree unchanged. The offline edition carries the original base skins.
await build({ mode: 'dispatch', publicDir: false, build: { outDir: 'dist/dispatch', emptyOutDir: true } });
const page = readFileSync('dist/dispatch/index.html', 'utf8').replace(
  '<title>超能力大作战',
  '<title>死亡退件 · 零点邮区',
);
if (process.argv.includes('--web')) {
  writeFileSync('../gh-pages/death-return.html', page);
  process.exit(0);
}
const at = page.indexOf('<script');
if (at < 0) throw Error('入口丢失');
const out = 'dist/dispatch.html';
writeFileSync(out, page.slice(0, at));
for (const [key, file] of gameArt()) {
  if (!key.endsWith('.webp') && !/-0\.(glb|jpg)$/.test(key)) continue;
  const bytes = readFileSync(file.source);
  const mesh = file.slot !== undefined;
  const data = mesh ? gzipSync(bytes, { level: 2 }) : bytes;
  appendFileSync(
    out,
    '<script type="application/octet-stream" id="' + key + '">' + data.toString('base64') + '</script>\n',
  );
}
appendFileSync(out, page.slice(at));
