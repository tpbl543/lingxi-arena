import { routes } from '../../shared/routes';
import { artMime, modelMime } from '../../models/assets';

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
    if (request.method === 'GET' || request.method === 'HEAD') {
      const mime = artMime(path);
      // Pages may canonicalize the HTML file to its extensionless URL.
      if (path === '/' || path === '/index.html' || path === '/config.json' || mime ||
          path === '/city.html' || path === '/city' || path === '/city-rules.html' || path === '/city-rules') {
        const asset = await env.ASSETS.fetch(request);
        if (mime !== modelMime || !asset.ok || asset.headers.get('content-type') === mime) return asset;
        const response = new Response(asset.body, asset);
        response.headers.set('Content-Type', mime);
        return response;
      }
    }
    return new Response(null, { status: 404 });
  },
};
