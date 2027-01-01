import assert from 'node:assert/strict';
import { createAccountClient } from '../../frontend/src/account-client';
import {defaultKeyboard} from '../../shared/controls';
import { routes } from '../../shared/routes';
import type { HistoryPage } from '../../shared/accounts';

// Run first against an isolated, freshly migrated Wrangler local database.
export async function testProfile(endpoint: string, origin: string) {
  const manager = { name: '测试管理员', key: 'a'.repeat(64) };
  const player = { name: '测试账号', key: 'b'.repeat(64) };
  const call = async <T = HistoryPage>(input: Record<string, unknown>, status = 200): Promise<T> => {
    const path = input.action === 'publish' ? routes.cards : routes.profile;
    const response = await fetch(new URL(path, endpoint), {
      method: 'POST',
      headers: { origin },
      body: JSON.stringify(input),
    });
    assert.equal(response.status, status, String(input.action) + ': ' + response.status);
    return response.json();
  };
  // A password proof is only available to the Worker through its private DO binding.
  assert.equal(
    (await fetch(new URL('/derive', endpoint), { method: 'POST', headers: { origin }, body: '{}' })).status,
    404,
  );
  const initial = await call({ ...manager, action: 'register' });
  assert.equal(initial.manager, true);
  assert.equal(initial.playerId, 1);
  const second = await call({ ...player, action: 'register', login: true });
  assert.equal(second.manager, false);
  assert.equal(second.playerId, 2);
  assert.ok(second.session);
  const routine = { name: player.name, action: 'history', token: second.session };
  assert.equal((await call(routine)).playerId, 2);
  const keyboard = defaultKeyboard('pointer');
  keyboard.castMode = 'click';
  keyboard.keys.cancelCast = ['l', 'z'];
  keyboard.otherKeys.cancelCast = [];
  keyboard.keys.j.push('k');
  keyboard.otherKeys.w.push('arrowup');
  const touch = {device:'touch',layout:{move:{size:119,x:1800,y:7000}}};
  for(const controls of [touch,keyboard])
    assert.deepEqual(await call({...routine,action:'controls',controls}),{ok:true});
  for(const controls of [{...keyboard,castMode:'unknown'},{...keyboard,movement:'unknown'},{device:'touch',layout:{q:{size:90,x:-1,y:2}}},{...keyboard,keys:{...keyboard.keys,j:['mouse0','q']}}])
    await call({...routine,action:'controls',controls},400);
  await call({ ...routine, name: manager.name }, 401);
  await call({ ...routine, action: 'recovery' }, 400);
  await call({ ...routine, login: true }, 400);
  const pulse = { action: 'pulse', token: second.session };
  assert.deepEqual(await call(pulse), { ok: true, unreadNotifications: 0 });
  await call({ ...player, action: 'register' }, 409);
  await call({ ...player, key: manager.key, action: 'history' }, 401);
  await call({ ...player, action: 'manage', cursor: 0 }, 403);
  await call({ ...manager, action: 'manage', id: 1, issue: true }, 403);
  const issue = await call<{ code: string }>({ ...manager, action: 'manage', id: 2, issue: true });
  await call({ ...player, action: 'reset', code: issue.code });
  assert.deepEqual(await call(pulse), { ok: false });
  assert.equal((await call<{ sessionExpired: boolean }>(routine, 401)).sessionExpired, true);
  await call({ ...player, action: 'reset', code: issue.code }, 401);
  const history = await call({ ...player, action: 'history', login: true });
  assert.ok(history.session);
  assert.equal(history.multiBindings,true);
  assert.equal(history.keyboardLayouts,true);
  assert.deepEqual(history.controls?.sort((a,b)=>a.device.localeCompare(b.device)),[keyboard,touch]);
  assert.deepEqual(await call({ action: 'pulse', token: history.session, leave: true }), { ok: true });
  assert.deepEqual(await call({ action: 'pulse', token: history.session }), { ok: false });
  const [a, b] = await Promise.all([1, 2].map(() => call({ ...player, action: 'history', login: true })));
  assert.ok(a.session && b.session && a.session !== b.session);
  assert.deepEqual(await call({ action: 'pulse', token: a.session, leave: true }), { ok: true });
  assert.deepEqual(await call({ action: 'pulse', token: b.session }), { ok: true, unreadNotifications: 0 });
  assert.deepEqual(await call({ action: 'pulse', token: b.session }), { ok: true, unreadNotifications: 0 });
  const changed = { ...player, key: 'c'.repeat(64) };
  await call({ ...player, action: 'change', nextKey: changed.key });
  await call({ ...routine, token: b.session }, 401);
  await call({ ...player, action: 'history' }, 401);
  await call({ ...changed, action: 'change', nextKey: player.key });
  const point = { chapter: 'basics', step: 3, skipped: false, played: false };
  await call({ ...player, action: 'training', progress: [point] });
  assert.deepEqual(await call({ ...player, action: 'training', progress: [{ ...point, step: 1 }] }), {
    progress: [point],
  });
  const suggestion = {
    mode: 'lobby',
    arena: -1,
    title: '建议测试',
    content: '完整的测试建议',
    category: '其他',
  };
  await call({ ...player, action: 'suggestion', suggestion });
  const inbox = await call<{ suggestions: { title: string }[] }>({ ...manager, action: 'suggestions' });
  assert.equal(inbox.suggestions[0].title, suggestion.title);
  const card = { p: 0, alias: '灵犀', ability: '测试', image: '', revision: 0 };
  await call({ ...player, action: 'publish', card }, 403);
  assert.deepEqual(await call({ ...manager, action: 'publish', card }), { revision: 1 });
  await call({ ...manager, action: 'publish', card }, 409);
  const manifest = new URL(routes.cards + '?manifest=1', endpoint);
  const page = (await (await fetch(manifest, { headers: { origin } })).json()) as {
    version: string;
    cards: object[];
  };
  const { image: _, ...metadata } = card;
  assert.deepEqual(page.cards, [{ ...metadata, revision: 1, tag: '' }]);
  manifest.searchParams.set('version', page.version);
  assert.equal((await fetch(manifest, { headers: { origin } })).status, 204);
  const festival = await call<{ coins: number }>({ ...player, action: 'festival' });
  assert.equal(festival.coins, 0);
  await call({ ...player, action: 'buy', id: 0 }, 400);
  await call({ ...player, action: 'equip', look: { title: 0, frame: 0, ink: 0 } });
  await call({ ...player, action: 'follow', friend: manager.name });
  const career = await call<{ friends: unknown[] }>({ ...player, action: 'career' });
  assert.equal(career.friends.length, 2);
  assert.deepEqual(await call({ ...player, action: 'leaders', power: 1 }), { leaders: [] });
  assert.deepEqual(await call({ ...player, action: 'rivals' }), { rivals: [] });
  assert.deepEqual((await call({ ...player, action: 'rewards' })).heroes, []);
  await call({ ...player, action: 'leaders', power: -1 }, 400);
  const direct = {
    uuid: crypto.randomUUID(),
    auto: false,
    slot: 0,
    ranks: [1, 2],
    rank: 1,
    played: Date.now(),
    power: 1,
    arena: 0,
    mode: 'duel',
    kills: 1,
    deaths: 0,
    assists: 0,
    damage: 120,
    mvp: 1,
  };
  await call({ ...player, action: 'direct', direct: { ...direct, auto: true } }, 400);
  for (let i = 0; i < 2; i++) await call({ ...player, action: 'direct', direct });
  const result = await call({ ...player, action: 'history' });
  assert.equal(result.history.length, 1);
  assert.equal(result.history[0].verified, 0);
  assert.equal(result.games, 0);
  const inputs: { key?: string; token?: string }[] = [];
  const api = createAccountClient(new URL(routes.profile, endpoint).href, async (url, options) => {
    inputs.push(JSON.parse(String(options?.body)));
    return fetch(url, { ...options, headers: { origin } });
  });
  const signedIn = await api.call(player, 'history', { login: true });
  await api.call(player, 'history');
  assert.equal(inputs[1].token, signedIn.session);
  assert.equal(inputs[1].key, undefined);
  await call({ action: 'pulse', token: signedIn.session, leave: true });
  await api.call(player, 'history');
  assert.equal(inputs[2].token, signedIn.session);
  assert.equal(inputs[3].key, player.key);
  const oldApi = createAccountClient('https://old.test/profile');
  const migrated = createAccountClient(endpoint, undefined, undefined, 'https://old.test');
  assert.deepEqual(
    await oldApi.credential(player.name, 'test pass'),
    await migrated.credential(player.name, 'test pass'),
  );
}

// testAdmin has retried the same verified duel concurrently. Its effects must
// appear exactly once, independently of the unverified direct reports.
export async function testProfileTotals(endpoint: string, origin: string) {
  const user = { name: '测试管理员', key: 'a'.repeat(64) };
  const api = createAccountClient(new URL(routes.profile, endpoint).href, (url, request) =>
    fetch(url, { ...request, headers: { origin } }),
  );
  const stats = await api.call(user, 'history');
  assert.deepEqual([stats.games, stats.wins, stats.mvp], [1, 1, 1]);
  const heroes = [{ power: 1, games: 1, wins: 1, xp: 16, feat: 1 }];
  assert.deepEqual(stats.heroes, heroes);
  const base = await api.call(user, 'career');
  assert.deepEqual(base.heroes, heroes);
  const rewards = await api.call(user, 'rewards');
  assert.equal(rewards.last?.xp, 16);
  assert.equal(rewards.current.points, base.current.points);
  assert.deepEqual([rewards.last?.delta, rewards.current.points, rewards.current.peak], [40, 40, 40]);
  assert.deepEqual(rewards.heroes, heroes);
  const top = await api.call(user, 'leaders', { power: 1 });
  assert.deepEqual(top.leaders, [{ name: user.name, ...heroes[0] }]);
  const { rivals } = await api.call(user, 'rivals');
  const opponent = rivals.find((row) => row.name === '测试账号');
  assert.ok(opponent);
  assert.deepEqual([opponent.wins, opponent.losses, opponent.mine, opponent.streak], [1, 0, 1, 1]);
  const { year } = await api.call(user, 'festival');
  const annual = new Date(stats.history[0].played + 28800000).getUTCFullYear() === 2026;
  assert.equal(year.games, +annual);
  if (annual) assert.deepEqual([year.rival, year.wins, year.losses, year.power], [opponent.name, 1, 0, 1]);
}
