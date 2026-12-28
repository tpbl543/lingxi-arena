import assert from 'node:assert/strict';
import pages from '../pages/index';
import { routes } from '../../shared/routes';

export async function testPages() {
  const base = 'https://lingxi-arena.pages.dev';
  const incoming: Request[] = [];
  const response = Response.json({ ok: true });
  const env = {
    CONTROL: { async fetch(request: Request) { incoming.push(request); return response; } },
    ASSETS: { async fetch() { return new Response('game'); } },
  };
  for (const path of [routes.rooms, routes.profile, routes.cards + '?after=4', '/healthz', '/admin/', '/admin/api/overview']) {
    const request = new Request(base + path, path === routes.profile
      ? { method: 'POST', body: '{}', headers: { Origin: 'https://tpbl543.github.io' } }
      : path === routes.rooms ? { headers: { Upgrade: 'websocket' } } : {});
    assert.equal(await pages.fetch(request, env), response);
    assert.equal(incoming.pop(), request);
  }
  assert.equal(await (await pages.fetch(new Request(base), env)).text(), 'game');
  for (const path of ['/city.html', '/city', '/city-rules.html', '/city-rules']) {
    assert.equal(await (await pages.fetch(new Request(base + path + '?size=5'), env)).text(), 'game');
    assert.equal((await pages.fetch(new Request(base + path, { method: 'POST' }), env)).status, 404);
  }
  assert.equal(await (await pages.fetch(new Request(base+'/looks/32.webp'), env)).text(), 'game');
  assert.equal((await pages.fetch(new Request(base+'/looks/secret.json'), env)).status, 404);
  const glb = base + '/models/a24-4.glb?v=0a1b2c3d4e5f6789';
  const model = await pages.fetch(new Request(glb), env);
  assert.equal(model.headers.get('Content-Type'), 'model/gltf-binary');
  assert.equal(await model.text(), 'game');
  assert.equal((await pages.fetch(new Request(glb, { method: 'HEAD' }), env)).status, 200);
  assert.equal((await pages.fetch(new Request(glb, { method: 'POST' }), env)).status, 404);
  for (const name of ['a25-4.glb', 'a0-5.glb', 'a5-4.blend', 'manifest.json', 'source/arena-fixed-3d.zip']) {
    assert.equal((await pages.fetch(new Request(base + '/models/' + name), env)).status, 404);
  }
  for (const url of [base + '/internal/settle', base + '/unknown', 'https://preview.pages.dev/profile']) {
    assert.equal((await pages.fetch(new Request(url), env)).status, 404);
  }
  assert.equal(incoming.length, 0);
}
