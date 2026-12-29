import assert from 'node:assert/strict';
import { createAccountClient } from '../../frontend/src/account-client';
import { competitiveModes } from '../../shared/modes';
import type { ScorePreview } from '../src/admin/ratings';
import type { PlayerRow } from '../src/admin/players';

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
  const city = (page: Awaited<ReturnType<typeof career>>) =>
    page.seasons.find(s => s.mode === 'city' && s.season === page.current.season);
  const initial = await career();
  const list = await api('?sort=id');
  const selected = (list.players as PlayerRow[]).slice(0, 2).map(({id, name}) => ({id, name}));
  const preview = () => api('/rating/preview', { players: selected }) as Promise<ScorePreview>;
  await api('/rating/preview', { players: selected }, 401, secret);
  await api('/rating/preview', { players: [selected[0], selected[0]] }, 400);
  await api('/rating/preview', { players: [null] }, 400);
  await api('/rating/preview', { players: [{ ...selected[1], name: '旧名' }] }, 409);
  const sheet = await preview();
  assert.equal(sheet.season, initial.current.season);
  assert.equal(sheet.players[0].experience, initial.experience);
  assert.equal(list.players[0].experience, initial.experience);
  const players = sheet.players.map(({id, name, ratings}) => ({id, name, points: ratings.city ?? 0}));
  assert.equal(players[0].id, 1);
  const data = { players, mode: 'city', season: sheet.season, request: crypto.randomUUID(), delta: 120, reason: '补发积分' };
  const send = (change: object, status = 200) => api('/rating', { ...data, ...change }, status);
  await api('/rating', data, 401, secret);
  await api('/1/rating', undefined, 401, secret);
  for (const delta of [0, 1.5, '10', null, Number.MAX_SAFE_INTEGER + 1]) await send({ delta }, 400);
  await send({ mode: 'solo' }, 400);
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
  const balance = city(increased)!;
  assert.equal(balance.points, (city(initial)?.points ?? 0) + 120);
  assert.equal(increased.experience, initial.experience);
  assert.deepEqual(increased.seasons.filter(s => s.mode !== 'city'), initial.seasons.filter(s => s.mode !== 'city'));
  assert.equal(balance.peak, Math.max(balance.points, city(initial)?.peak ?? 0));
  assert.equal(balance.games, city(initial)?.games ?? 0);
  const deduct = { players: [{...players[0], points: balance.points}],
    request: crypto.randomUUID(), delta: -balance.points - 30, reason: '撤回积分' };
  await send(deduct);
  await send(deduct);
  const updated = await career();
  assert.deepEqual(city(updated), { ...balance, points: 0 });
  const { history } = await api('/1/rating');
  assert.equal(history.length, 2);
  assert.equal(history[0].mode, 'city');
  assert.equal(history[0].previous, balance.points);
  assert.equal(history[0].points, 0);
  assert.equal(history[0].operator, '测试管理员');
  assert.equal((await api('/1/rating?before=' + history[0].id)).history.length, 1);
  assert.equal((await api('/' + players[1].id + '/rating')).history.length, 1);

  const before = (await preview()).players;
  const experience = {
    players: before.map(({id, name, experience}) => ({id, name, points: experience})),
    request: crypto.randomUUID(), mode: 'experience', delta: 125, reason: '补发经验',
  };
  const [first, retry] = await Promise.all([send(experience), send(experience)]);
  assert.equal(first.changed, 2);
  assert.deepEqual(retry, first);
  await send({ ...experience, mode: 'city' }, 409);
  await send({ ...experience, request: crypto.randomUUID() }, 409);
  const after = (await preview()).players;
  assert.deepEqual(after, before.map(p => ({ ...p, experience: p.experience + 125 })));
  const raised = await career();
  assert.equal(raised.experience, initial.experience + 125);
  assert.deepEqual(raised.seasons, updated.seasons);
  const sorted = (await api('?sort=experience&dir=desc')).players as PlayerRow[];
  assert(sorted.every((p, i) => !i || p.experience <= sorted[i - 1].experience));
  assert.equal(sorted.find(p => p.id === 1)?.experience, raised.experience);
  const correction = {
    ...experience, request: crypto.randomUUID(), delta: -raised.experience - 30,
    players: [{ ...selected[0], points: raised.experience }],
  };
  await send(correction);
  await send(correction);
  assert.equal((await career()).experience, 0);
  const log = (await api('/1/rating')).history;
  assert.equal(log.length, 4);
  assert.equal(log[0].mode, 'experience');
  assert.equal(log[0].points, 0);
  assert.equal(log[0].previous, raised.experience);
  assert.equal(log[1].previous, initial.experience);
  assert.equal(log[1].points, raised.experience);
  await send({ ...experience, request: crypto.randomUUID(),
    players: after.map(p => ({ id: p.id, name: p.name, points: p.experience })) }, 409);
  assert.equal((await preview()).players[1].experience, after[1].experience, 'one stale row cancels the whole batch');

  const expected = { ...after[0].ratings };
  for (const mode of competitiveModes) {
    const points = expected[mode] ?? 0;
    await send({ mode, players: [{ ...selected[0], points }], request: crypto.randomUUID(), delta: 5 });
    expected[mode] = points + 5;
    const current = (await preview()).players[0];
    assert.deepEqual(current.ratings, expected);
    assert.equal(current.experience, 0);
  }
}
