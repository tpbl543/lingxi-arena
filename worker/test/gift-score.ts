import assert from 'node:assert/strict';
import type { HistoryPage } from '../../shared/accounts';
import type { Settlement } from '../../shared/cloud';
import { pickedCoins } from '../../shared/gift-score';
import { routes } from '../../shared/routes';
import { closing, second } from '../../shared/festival';
import { createAccountClient } from '../../frontend/src/account-client';

export async function testCasualFestival(endpoint: string, origin: string, secret: string, seed: (sql: string) => void) {
  const api = createAccountClient(endpoint + routes.profile, (url, init) => fetch(url, { ...init, headers: { origin } }));
  const user = { name: '钟城休闲测试', key: 'd'.repeat(64) };
  const { playerId } = await api.call(user, 'register');
  assert(playerId);
  const initial = await api.call(user, 'festival');
  const gift = { delivered: 27, dropped: 3, carried: 2, points: 42 };
  const game: Settlement = {
    uuid: crypto.randomUUID(), played: second, mode: 'gift', seconds: 303, participants: 1,
    roster: { room: 'GIFTTEST', capacity: 8, source: 'casual', arena: 9, reason: null,
      members: [{ player: playerId, power: 1, slot: 0, takeover: 0 }] },
    rows: [], details: [], festivalGifts: [[playerId, gift]],
  };
  const submit = async (s: Settlement, status = 200) => {
    const response = await fetch(endpoint + '/internal/settle', {
      method: 'POST', headers: { authorization: 'Bearer ' + secret }, body: JSON.stringify(s),
    });
    assert.equal(response.status, status, await response.text());
  };
  await submit({ ...game, seconds: 44 }, 400);
  await submit({ ...game, played: closing }, 400);
  await submit({ ...game, roster: { ...game.roster, source: 'room' } }, 400);
  await submit({ ...game, festivalGifts: [[playerId, { ...gift, points: 26 }]] }, 400);
  await submit({ ...game, festivalGifts: [[playerId + 1, gift]] }, 400);
  await submit({ ...game, roster: { ...game.roster, members: [{ ...game.roster.members[0], takeover: 1 }] } }, 400);
  await Promise.all([submit(game), submit(game)]);
  const page = await api.call(user, 'festival');
  assert.deepEqual(page.stats, { ...initial.stats, snow: 1, newYear: 1, gifts: 27 });
  assert.equal(page.points, initial.points + 40 + 60 + 60);
  assert.equal(page.coins, initial.coins);
  const result = await api.call(user, 'rewards', { resultId: game.uuid });
  assert.equal(result.receipt?.festivalGifts, 27);
  assert.equal(result.experience, 3);
  assert.equal(result.last, undefined);
  assert.deepEqual(result.heroes, []);
  assert.deepEqual((await api.call(user, 'history')).history, []);
  const correction = `INSERT INTO festival_deliveries(player,played,gifts,adjustment)
    VALUES(${playerId},${second},3,'test-correction') ON CONFLICT(player,adjustment) DO NOTHING`;
  seed(correction + ';' + correction);
  const after = await api.call(user, 'festival');
  assert.deepEqual(after.stats, { ...page.stats, gifts: 30 });
  assert.equal(after.points, page.points);
  await submit({ ...game, uuid: crypto.randomUUID(), played: second - 1,
    festivalGifts: [[playerId, { ...gift, delivered: 0, points: 0 }]] });
  await submit({ ...game, uuid: crypto.randomUUID(), festivalGifts: undefined });
  assert.deepEqual((await api.call(user, 'festival')).stats, { ...after.stats, snow: 2 });
}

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
