import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';
import { modeNames } from '../../shared/modes';
import { batchID } from '../../shared/lockstep/batch';
import { routes } from '../../shared/routes';
import { clientRules as rules } from '../../shared/simulation/version';
import type { Mode, Notice } from '../../shared/protocol';

// Run one independent draft per mode on the same DO. Exercise concurrent deadlines,
// real home WebSockets and the outbox-to-D1 path on deliberate interruption.
export async function testModes(endpoint: string, origin: string, game: string, admin: string) {
  const modes = Object.keys(modeNames) as Mode[];
  const slots: Record<Mode, number> = { dispatch: 3, city: 3, tower: 5, solo: 3, duel: 2, bomb: 3, spy: 10, gift: 4, freight: 5 };
  const rooms = new Set<string>();
  await Promise.all(
    modes.map(async (mode) => {
      const credentials = { name: '模式' + mode, key: '9'.repeat(64) };
      const profile = async (action: string) => {
        const res = await fetch(endpoint + routes.profile, {
          method: 'POST',
          headers: { origin },
          body: JSON.stringify({ ...credentials, action }),
        });
        assert.equal(res.status, 200, mode + ' ' + action);
        return res.json();
      };
      await profile('register');
      const { admission } = await profile('admit');
      const lobby = new WebSocket(endpoint.replace('http:', 'ws:') + routes.rooms, { origin });
      let home: WebSocket | undefined;
      const signal = AbortSignal.timeout(18000);
      try {
        await once(lobby, 'open', { signal });
        const options = { mode, size: slots[mode], map: mode === 'dispatch' ? 11 : mode === 'city' ? 10 : mode === 'gift' ? 9 : 0, level: 1 };
        lobby.send(JSON.stringify({ type: 'create', options, rules, admission }));
        const read = async (ws: WebSocket): Promise<Notice> => {
          const [raw, binary] = await once(ws, 'message', { signal });
          assert.equal(binary, false);
          const notice = JSON.parse(raw.toString());
          if (notice.type === 'error') assert.fail(mode + ' ' + notice.message);
          return notice;
        };
        for (const command of [{ type: 'pick', p: 0 }, { type: 'lock' }]) {
          assert.equal((await read(lobby)).type, 'roster');
          lobby.send(JSON.stringify(command));
        }
        assert.equal((await read(lobby)).type, 'roster');
        const transfer = await read(lobby);
        assert(transfer.type === 'transfer');
        assert.equal(transfer.url, game);
        home = new WebSocket(game, { origin });
        let batches = 0;
        home.on('message', (raw, binary) => {
          if (binary && Buffer.isBuffer(raw) && raw[0] === batchID) batches++;
        });
        await once(home, 'open', { signal });
        home.send(JSON.stringify({ type: 'enter', ticket: transfer.ticket }));
        const begin = await read(home);
        assert(begin.type === 'begin');
        assert.equal(begin.config.mode, mode);
        rooms.add(begin.code);
        while (!batches) await wait(20, undefined, { signal });
        home.send('{"type":"leave"}');
        await once(home, 'close', { signal });
      } finally {
        lobby.close();
        home?.close();
      }
    }),
  );
  for (let i = 0; i < 60; i++) {
    const page = await fetch(endpoint + '/admin/api/history?source=aborted', {
      headers: { authorization: 'Bearer ' + admin },
    });
    const { games } = await page.json();
    for (const g of games) {
      if (!rooms.has(g.room)) continue;
      assert.equal(g.members.length, 1);
      assert.equal(g.members[0].verified, null);
      rooms.delete(g.room);
    }
    if (!rooms.size) return;
    await wait(100);
  }
  assert.fail('Missing interrupted games: ' + rooms.size);
}
