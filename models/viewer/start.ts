import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { build, createServer, type InlineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { gameArt } from '../tools/assets';
import { CAST } from '../../shared/powers';
import { grades, skinFor, skinIndex } from '../../shared/skins';
import type { Skin } from './catalog';

const root = import.meta.dirname;
const skins: Skin[] = CAST.flatMap(({ alias, p }) => {
  const id = skinIndex(p);
  return grades.map((grade, tier) => ({
    id, alias, grade, tier, key: `a${id}-${tier}`, skin: skinFor(p, tier)!.name,
  }));
}).sort((a,b) => a.id - b.id || a.tier - b.tier);
const config: InlineConfig = {
  root,
  configFile: false,
  publicDir: false,
  base: './',
  define: { 'import.meta.env.ARENA_CATALOG': JSON.stringify(skins) },
};

async function start() {
  if (process.argv.includes('--offline')) {
    await build({ ...config, plugins: [viteSingleFile()], build: { target: 'es2022' } });
    return;
  }
  const paths = gameArt();
  const server = await createServer({
    ...config,
    server: {
      host: '127.0.0.1', port: 5182, cors: false,
      fs: { allow: [root, resolve(root, '../runtime'), resolve(root, '../../node_modules')] },
    },
    plugins: [{
      name: 'local-actors',
      configureServer(vite) {
        vite.middlewares.use((req, res, next) => {
          const file = paths.get(req.url ?? '');
          if (!file || req.method !== 'GET') return next();
          res.setHeader('Content-Type', file.mime);
          res.setHeader('Cache-Control', 'no-store');
          const stream = createReadStream(file.source);
          stream.on('error', () => { res.statusCode = 404; res.end(); });
          res.on('close', () => stream.destroy());
          stream.pipe(res);
        });
      },
    }],
  });
  await server.listen();
  server.printUrls();
}
void start();
