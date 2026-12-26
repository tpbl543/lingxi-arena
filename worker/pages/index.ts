import { routes } from '../../shared/routes';

type Binding = { fetch(request: Request): Promise<Response> };
type Env = { CONTROL: Binding; ASSETS: Binding };

// Pass the original request and the 101 response through without rebuilding
// either one. The bound Worker owns origin checks, authentication and limits.
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const path = url.pathname;
    if (url.origin !== 'https://lingxi-arena.pages.dev') return new Response(null, { status: 404 });
    if (
      path === routes.rooms || path === routes.profile || path === routes.cards ||
      path === '/healthz' || path === '/admin' || path.startsWith('/admin/')
    ) {
      return env.CONTROL.fetch(request);
    }
    if ((request.method === 'GET' || request.method === 'HEAD') &&
        (path === '/' || path === '/index.html' || path === '/config.json' || /^\/looks\/([0-9]+\.webp|a[0-9]+-[0-4]\.jpg)$/.test(path))) {
      return env.ASSETS.fetch(request);
    }
    return new Response(null, { status: 404 });
  },
};
