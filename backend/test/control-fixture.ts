import type { ReleaseFile, UpdatePolicy } from '../../shared/releases';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { setTimeout as wait } from 'node:timers/promises';
import type { CloudPlayer, GameHeartbeat, GamePass, Launch, Settlement } from '../../shared/cloud';
import { plain } from '../../shared/festival';
import { capacity, type Options } from '../../shared/protocol';

export const origin = 'http://localhost:5173';
export const profile = (id: number): CloudPlayer => ({
  id,
  name: '玩家' + id,
  mastery: [],
  points: 0,
  crystals: 0,
  look: plain(),
});
export function launch(
  count: number,
  options: Options = { mode: 'solo', size: 3, map: 0, level: 1 },
  offset = 0,
): Launch {
  const members = Array.from({ length: count }, (_, slot) => ({
    slot,
    player: profile(slot + 1 + offset),
    ticket: crypto.randomUUID(),
  }));
  const seats = Array.from({ length: capacity(options) }, (_, p) =>
    p < count ? { p, locked: true, name: members[p].player.name } : null,
  );
  return {
    quick: count === capacity(options),
    listed: false,
    matchId: crypto.randomUUID(),
    members,
    config: { ...options, seats, online: true },
  };
}
export async function listen(server: Server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert(address && typeof address !== 'string');
  return 'http://127.0.0.1:' + address.port;
}
export async function until(fn: () => unknown) {
  const start = performance.now();
  while (!(await fn())) {
    if (performance.now() - start > 5000) assert.fail('Timed out: ' + fn);
    await wait(10);
  }
}

// Simulate control replies on localhost to isolate the real game transport.
// The Worker integration suite runs with Wrangler separately.
export async function localControl(updates?: { file?: ReleaseFile; policy?: UpdatePolicy; redeemed?: string[] }) {
  const passes = new Map<string, GamePass>();
  const beats: GameHeartbeat[] = [],
    deliveries: Settlement[] = [];
  let offline = false;
  const secret = crypto.randomUUID();
  const api = createServer(async (req, res) => {
    assert.equal(req.headers.authorization, 'Bearer ' + secret);
    assert.equal(req.method, 'POST');
    if (offline) return res.writeHead(503).end();
    let data = '';
    for await (const chunk of req) data += chunk;
    const body = JSON.parse(data);
    if (req.url === '/internal/heartbeat') {
      beats.push(body);
      const file = updates?.file;
      const target = file && { id: file.id, rules: file.rules, issued: file.issued, signature: file.signature };
      res.end(JSON.stringify({ kick: [], origins: [origin], target, policy: updates?.policy }));
    } else if (req.url === '/internal/release') {
      if (body.id !== updates?.file?.id) return res.writeHead(404).end();
      res.end(JSON.stringify(updates?.file));
    } else if (req.url === '/internal/loadouts') {
      assert.ok(Number.isSafeInteger(body) && body > 0);
      res.end('{}');
    } else if (req.url === '/internal/redeem') {
      updates?.redeemed?.push(body.generation);
      const pass = passes.get(body.ticket);
      passes.delete(body.ticket);
      if (!pass) return res.writeHead(403).end();
      res.end(JSON.stringify(pass));
    } else {
      assert.equal(req.url, '/internal/settle');
      deliveries.push(body);
      res.end('{"ok":true}');
    }
  });
  const url = await listen(api);

  return {
    api,
    secret,
    url,
    beats,
    deliveries,
    passes,
    setOffline(value: boolean) {
      offline = value;
    },
  };
}
