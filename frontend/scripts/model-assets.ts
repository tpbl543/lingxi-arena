import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import type { Plugin } from 'vite';
import { gameArt } from '../../models/tools/assets';

export function modelAssets(files = gameArt()): Plugin {
  let embedded = false;
  return {
    name: 'arena-character-art',
    enforce: 'post',
    config(_, env) {
      embedded = env.mode === 'dispatch';
      const hashes: string[] = [];
      for (const { source, slot } of files.values()) {
        if (slot === undefined) continue;
        const data = readFileSync(source);
        if (data.length < 20 || data.toString('ascii', 0, 4) !== 'glTF' ||
            data.readUInt32LE(4) !== 2 || data.readUInt32LE(8) !== data.length) {
          throw Error('角色模型无效或不完整 ' + source);
        }
        hashes[slot] = createHash('sha256').update(data).digest('hex').slice(0, 16);
      }
      return { define: { 'import.meta.env.ARENA_MODEL_HASHES': JSON.stringify(hashes) } };
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url?.split('?', 1)[0];
        if (!path?.startsWith('/looks/') && !path?.startsWith('/models/')) return next();
        const file = files.get(path);
        if (!file || (req.method !== 'GET' && req.method !== 'HEAD')) {
          res.writeHead(404).end();
          return;
        }
        res.setHeader('Content-Type', file.mime);
        res.setHeader('Cache-Control', 'no-store');
        createReadStream(file.source).on('error', next).pipe(res);
      });
    },
    // Run after viteSingleFile. The entry only embeds the hash table, and a
    // character's mesh and textures are fetched when the character is visible.
    generateBundle: {
      order: 'post',
      handler() {
        if (embedded) return;
        for (const [path, file] of files) {
          const source = readFileSync(file.source);
          if (!source.length) throw Error('空的角色资源 ' + file.source);
          this.emitFile({ type: 'asset', fileName: path.slice(1), source });
        }
      },
    },
  };
}
