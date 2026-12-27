import assert from 'node:assert/strict';
import type { HistoryPage } from '../../shared/accounts';
import type { Settlement } from '../../shared/cloud';
import { pickedCoins } from '../../shared/gift-score';
import { routes } from '../../shared/routes';

export async function testGiftScore(endpoint: string, origin: string, admin: string, secret: string) {
  const profile = async (extra: object, status = 200): Promise<HistoryPage> => {
    const reply = await fetch(endpoint + routes.profile, {
      method: 'POST', headers: { origin },
      body: JSON.stringify({ name: '测试管理员', key: 'a'.repeat(64), action: 'history', ...extra }),
    });
    assert.equal(reply.status, status);
    return reply.json();
  };
  const gift = { delivered: 2, dropped: 1, carried: 3, points: 12 };
  const row = {
    mode: 'gift' as const, power: 1, arena: 9, played: Date.now(), uuid: crypto.randomUUID(),
    kills: 3, deaths: 1, assists: 4, damage: 123, mvp: 1, rank: 1,
  };
  const direct = { ...row, uuid: crypto.randomUUID(), auto: false, slot: 0, ranks: [1,2,1,2,1,2,1,2], gift };
  await profile({ action: 'direct', direct: { ...direct, gift: { ...gift, carried: -1 } } }, 400);
  await profile({ action: 'direct', direct });
  const local = await profile({});
  assert.deepEqual(local.history[0].gift, gift);
  assert.equal(local.history[0].verified, 0);
  assert.equal(local.giftTotals, undefined);

  const settle = async (s: Settlement, status = 200) => {
    const response = await fetch(endpoint + '/internal/settle', {
      method: 'POST', headers: { authorization: 'Bearer ' + secret }, body: JSON.stringify(s),
    });
    assert.equal(response.status, status);
  };
  const game: Settlement = {
    ...row, seconds: 300, participants: 1,
    roster: { room: 'ABCDEFGH', capacity: 8, source: 'room', arena: 9, reason: null,
      members: [{ player: 1, power: 1, slot: 0, takeover: 0 }] },
    rows: [[1, { ...row, online: 1, won: 1 }]],
    details: [[1, { team: 0, feat: false, rated: false, win: true,
      journey: { gifts: 2, dodges: 0, reversals: 0 } }]],
  };
  // Previously queued results had only a journey receipt.
  await settle(game);
  const old = (await profile({})).history[0];
  assert.equal(old.gift, undefined);
  assert.equal(old.legacyDelivered, 2);

  game.uuid = game.rows[0][1].uuid = crypto.randomUUID();
  game.rows[0][1].gift = { ...gift, points: 21 };
  await settle(game, 400);
  game.rows[0][1].gift = { ...gift, delivered: 3 };
  await settle(game, 400);
  game.rows[0][1].gift = gift;
  await settle(game);
  await settle(game);
  const latest = await profile({});
  assert.deepEqual(latest.history[0].gift, gift);
  assert.deepEqual(latest.giftTotals, { ...gift, games: 1 });
  assert.equal(pickedCoins(latest.giftTotals!), 6);
  assert.equal((await profile({ cursor: latest.history[0].id })).history[0].legacyDelivered, 2);
  const response = await fetch(endpoint + '/admin/api/history?match=' + game.uuid, {
    headers: { authorization: 'Bearer ' + admin },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).games[0].members[0].gift, gift);
}
