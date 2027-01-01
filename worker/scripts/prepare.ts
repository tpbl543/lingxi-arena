import { readFileSync, writeFileSync } from 'node:fs';
import type { ReleaseFile } from '../../shared/releases';
import { rules } from '../../shared/simulation/version';
import { build } from 'esbuild';

await build({
  entryPoints: ['admin/panel.ts'],
  bundle: true,
  outfile: 'dist/panel.txt',
  minify: true,
});

// A normal local build never reads a signing key or publishes a previous bundle.
const raw = process.argv.includes('--release')
  ? readFileSync(new URL('../../backend/dist/release.json', import.meta.url), 'utf8') : 'null';
const file: ReleaseFile | null = JSON.parse(raw);
if (file && file.rules !== rules) throw Error('家庭服与控制服务规则不一致');
const info = file && { id: file.id, rules, issued: file.issued, signature: file.signature };
writeFileSync('dist/home.txt', raw);
writeFileSync('dist/target.txt', JSON.stringify(info));
