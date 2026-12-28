import { offlinePublications } from './scripts/offline-publications';
import { modelAssets } from './scripts/model-assets';
import { cityPage } from './scripts/city-page';
import { backendOrigin } from './src/backend-address';
import { routes } from '../shared/routes.ts';
import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';
import { viteSingleFile } from 'vite-plugin-singlefile';
import { readFileSync } from 'node:fs';
const license = readFileSync(new URL('OFL.txt', import.meta.url), 'utf8');
// Ship the public control endpoint with the HTML, so the two cannot be cached independently.
const config = JSON.parse(readFileSync(new URL('public/config.json', import.meta.url), 'utf8'));
const backend = config.backend === '' ? '' : backendOrigin(config.backend, true);
const workerOrigin = config.workerOrigin ? backendOrigin(config.workerOrigin, true) : '';
const credentialOrigin = config.credentialOrigin ? backendOrigin(config.credentialOrigin, true) : '';
if (credentialOrigin && [backend, workerOrigin].includes(credentialOrigin))
  throw Error('账号迁移来源不能用作控制服务');
const api = 'http://127.0.0.1:8787';
export default defineConfig({
  base: './',
  define: {
    'import.meta.env.ARENA_OFFLINE': JSON.stringify(offlinePublications()),
    'import.meta.env.ARENA_BACKEND': JSON.stringify(backend),
    'import.meta.env.ARENA_WORKER_ORIGIN': JSON.stringify(workerOrigin),
    'import.meta.env.ARENA_CREDENTIAL_ORIGIN': JSON.stringify(credentialOrigin),
  },
  // Three includes GLSL template lines with trailing spaces. Normalize those
  // lines in the embedded worker to keep checked-in builds whitespace clean.
  worker: {plugins: () => [{
    name: 'tidy-glsl',
    transform(code, id) {
      if (id.endsWith('/three/build/three.module.js')) return code.replace(/(?: |\\t)+(?=\\n)/g, '');
    },
  }]},
  plugins: [
    vue(),
    viteSingleFile(),
    modelAssets(),
    {
      name: 'moving-city',
      configureServer(server) {
        server.middlewares.use('/city.html', async (_req, res, next) => {
          try {
            res.setHeader('Content-Type', 'text/html; charset=utf-8');
            res.end(await cityPage(false));
          } catch (error) { next(error); }
        });
      },
      generateBundle: {
        order: 'post',
        async handler() {
          this.emitFile({ type: 'asset', fileName: 'city.html', source: await cityPage(false) });
        },
      },
    },
    {
      name: 'font-license',
      transformIndexHtml(html) {
        return html.replace(
          '</body>',
          () =>
            '<template id="font-license">' +
            license.replaceAll('&', '&amp;').replaceAll('<', '&lt;') +
            '</template></body>',
        );
      },
    },
  ],
  build: { outDir: '../gh-pages', emptyOutDir: false, target: 'es2022' },
  server: {
    port: 5173,
    strictPort: true,
    // Preserve Vite's default exclusions. /@fs/ is for the imported TS modules,
    // not a second way to download artwork, Blender sources or local previews.
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/models/**/*.{blend*,glb,jpg,webp,zip,html,png,py,json,md}'],
    },
    proxy: {
      [routes.cards]: api,
      [routes.profile]: api,
      [routes.rooms]: { target: api.replace(/^http/, 'ws'), ws: true },
    },
  },
});
