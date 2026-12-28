import { build } from 'esbuild';
import { copyFile, mkdir, rm } from 'node:fs/promises';
import { gameArt } from '../../models/tools/assets';

const site = new URL('../../gh-pages/', import.meta.url);
const out = new URL('../dist/pages/', import.meta.url);
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
for (const dir of ['looks/', 'models/']) await mkdir(new URL(dir, out));
const publicArt = Array.from(gameArt().keys(), (path) => path.slice(1));
for (const name of ['index.html', 'city.html', 'city-rules.html', 'config.json', ...publicArt]) {
  await copyFile(new URL(name, site), new URL(name, out));
}
await build({
  entryPoints: ['pages/index.ts'],
  bundle: true,
  format: 'esm',
  outfile: 'dist/pages/_worker.js',
});
