import { readFileSync, writeFileSync } from 'node:fs';
import { programID } from '../../backend/src/manager/release';
import { rules } from '../../shared/simulation/version';
import { build } from 'esbuild';

await build({
  entryPoints: ['admin/panel.ts'],
  bundle: true,
  outfile: 'dist/panel.txt',
  minify: true,
});

// The game executable stays on the host. Publish only the expected build and rules.
const target = process.argv.includes('--release')
  ? { id: programID(readFileSync(new URL('../../backend/dist/game.mjs', import.meta.url))), rules }
  : null;
writeFileSync('dist/target.txt', JSON.stringify(target));
