import assert from 'node:assert/strict';
import { createAccountClient } from '../../frontend/src/account-client';
import type { RankTarget } from '../src/admin/ratings';

export async function testRankAdjustments(endpoint: string, origin: string, admin: string, secret: string) {
  async function api(path: string, body?: object, status = 200, token = admin) {
    const res = await fetch(endpoint + '/admin/api/players' + path, {
      method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token }, body: JSON.stringify(body),
    });
    assert.equal(res.status, status, path);
    return res.json();
  }
  const client = createAccountClient(endpoint + '/profile', (url, input) =>
    fetch(url, { ...input, headers: { origin } }));
  const career = () => client.call({ name: '测试管理员', key: 'a'.repeat(64) }, 'career');
  const initial = await career();
  const list = await api('?sort=id');
  const players = list.players.slice(0, 2).map(({id, name, points}: RankTarget) => ({id, name, points}));
  assert.equal(players[0].id, 1);
  const data = { players, season: list.season, request: crypto.randomUUID(), delta: 120, reason: '补发积分' };
  const send = (change: object, status = 200) => api('/rating', { ...data, ...change }, status);
  await api('/rating', data, 401, secret);
  await api('/1/rating', undefined, 401, secret);
  for (const delta of [0, 1.5, '10', null, Number.MAX_SAFE_INTEGER + 1]) await send({ delta }, 400);
  await send({ reason: ' ' }, 400);
  await send({ players: [players[0], players[0]] }, 400);
  await send({ season: '2020 · S1' }, 409);
  await send({ players: [players[0], { ...players[1], name: '过期的昵称' }] }, 409);
  assert.equal((await api('/1/rating')).history.length, 0);
  const [a, b] = await Promise.all([send({}), send({ players: [...players].reverse() })]);
  assert.deepEqual(a, b);
  assert.equal(a.changed, 2);
  await send({ delta: 50 }, 409);
  await send({ request: crypto.randomUUID() }, 409);
  const increased = await career();
  assert.equal(increased.current.points, initial.current.points + 120);
  assert.equal(increased.current.peak, Math.max(increased.current.points, initial.current.peak));
  assert.equal(increased.current.games, initial.current.games);
  const sorted = (await api('?sort=points&dir=desc')).players as RankTarget[];
  assert(sorted.every((p, i) => !i || p.points <= sorted[i - 1].points));
  const deduct = { players: [{...players[0], points: increased.current.points}],
    request: crypto.randomUUID(), delta: -increased.current.points - 30, reason: '撤回积分' };
  await send(deduct);
  await send(deduct);
  const updated = await career();
  assert.deepEqual(updated.current, { ...increased.current, points: 0 });
  const { history } = await api('/1/rating');
  assert.equal(history.length, 2);
  assert.equal(history[0].previous, increased.current.points);
  assert.equal(history[0].points, 0);
  assert.equal(history[0].operator, '测试管理员');
  assert.equal((await api('/1/rating?before=' + history[0].id)).history.length, 1);
  assert.equal((await api('/' + players[1].id + '/rating')).history.length, 1);
}
