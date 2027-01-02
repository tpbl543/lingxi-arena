import { writeFile } from 'node:fs/promises';
import { buildGame } from '../src/manager/build';
import { rm } from 'node:fs/promises';
import { build } from 'esbuild';

// Remove stale entry points from older builds before producing the game server.
await rm(new URL('../dist/', import.meta.url), { recursive: true, force: true });
await build({
  entryPoints: { manager: 'src/manager/main.ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  packages: 'external',
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
});
await writeFile('dist/game.mjs', await buildGame(process.cwd()));
