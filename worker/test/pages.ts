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
  assert.equal(await (await pages.fetch(new Request(base+'/looks/32.webp'), env)).text(), 'game');
  assert.equal((await pages.fetch(new Request(base+'/looks/secret.json'), env)).status, 404);
  for (const url of [base + '/internal/settle', base + '/unknown', 'https://preview.pages.dev/profile']) {
    assert.equal((await pages.fetch(new Request(url), env)).status, 404);
  }
  assert.equal(incoming.length, 0);
}
