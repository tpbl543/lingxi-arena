import { build } from 'esbuild';

// Keep the local compiler and the CI build byte-for-byte identical.
export async function buildGame(backend: string) {
  const result = await build({
    absWorkingDir: backend,
    entryPoints: ['src/game/main.ts'],
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node22',
    packages: 'external',
    write: false,
    logLevel: 'silent',
  });
  return result.outputFiles[0].contents;
}
