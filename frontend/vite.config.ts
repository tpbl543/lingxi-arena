import { offlinePublications } from './scripts/offline-publications';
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
  plugins: [
    vue(),
    viteSingleFile(),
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
    proxy: {
      [routes.cards]: api,
      [routes.profile]: api,
      [routes.rooms]: { target: api.replace(/^http/, 'ws'), ws: true },
    },
  },
});
