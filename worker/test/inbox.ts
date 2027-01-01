import assert from 'node:assert/strict';
import type { NotificationPage, SuggestionPage } from '../../shared/accounts';

export async function testInbox(endpoint: string, origin: string, admin: string, secret: string) {
  async function request(path: string, body?: object, status = 200, key = admin) {
    const response = await fetch(endpoint + path, {
      method: body ? 'POST' : 'GET',
      headers: path.startsWith('/admin/') ? { authorization: 'Bearer ' + key } : { origin },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, path + ' returned ' + response.status);
    if (response.ok) assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json();
  }
  const profile = (body: object, status = 200) => request('/profile', body, status);
  const register = async (name: string) => {
    const account = { name, key: '5'.repeat(64) };
    const first = await profile({ ...account, action: 'register', login: true });
    assert.equal(first.unreadNotifications, 0);
    const session = { name, token: first.session };
    return {
      id: first.playerId, account, session,
      mail: (cursor?: number): Promise<NotificationPage> => profile({ ...session, action: 'notifications', cursor }),
      mine: (options?: object): Promise<SuggestionPage> => profile({ ...session, action: 'mySuggestions', ...options }),
      read: (id: number, status?: number) => profile({ ...session, action: 'readNotification', id }, status),
    };
  };
  const a = await register('收件甲'), b = await register('收件乙');
  const inbox = '/admin/api/suggestions', send = '/admin/api/notifications';
  const draft = { title: '私人通知', body: '只发给收件甲', ids: [a.id] };
  for (const path of [send, inbox + '/reply']) await request(path, draft, 401, secret);
  await request('/profile?publications=notifications', undefined, 400);
  await profile({ ...a.session, name: b.account.name, action: 'notifications' }, 401);
  await profile({ ...a.session, action: 'notifications', cursor: -1 }, 400);
  await profile({ ...a.session, action: 'mySuggestions', id: '1' }, 400);
  await a.read(0, 400);

  const suggestion = { title: '地图建议', content: '增加地图缩放功能。', category: '玩法建议', mode: 'lobby', arena: -1 };
  const note = await request(inbox + '/create', { ...suggestion, status: 'new' });
  await request(inbox + '/reply', { id: note.id, body: '无玩家' }, 404);
  const submit = (title: string) => profile({ ...a.session, action: 'suggestion', suggestion: { ...suggestion, title } });
  const { id } = await submit('原建议');
  const newer = await submit('新建议');
  assert.deepEqual((await a.mine()).suggestions.map(s => s.id), [newer.id, id]);
  assert.deepEqual((await a.mine({ cursor: newer.id })).suggestions.map(s => s.id), [id]);
  assert.deepEqual((await b.mine({ id, player: a.id })).suggestions, []);
  const { statusUpdated } = await request(inbox, { id, status: 'planned' });
  for (const body of [' ', 'x'.repeat(1201), 123]) await request(inbox + '/reply', { id, body }, 400);
  const replies = [];
  for (const body of ['已记录 <b>建议</b>。', '正在处理。']) {
    const sent = await request(inbox + '/reply', { id, body, player: b.id });
    assert.equal(sent.reply.body, body);
    replies.push(sent.reply);
  }
  const [own] = (await a.mine({ id })).suggestions;
  assert.ok(!Object.hasOwn(own, 'statusUpdated'));
  assert.equal(own.status, 'planned');
  assert.deepEqual(own.replies, replies);
  const managed = (await request(inbox + '?status=planned&before=' + newer.id)).suggestions;
  assert.equal(managed[0].statusUpdated, statusUpdated);
  assert.deepEqual(managed[0].replies, replies);
  assert.deepEqual((await b.mail()).notifications, []);

  for (const ids of [[], [a.id, a.id], ['1'], [0], Array.from({ length: 201 }, (_, i) => i + 1)])
    await request(send, { ...draft, ids }, 400);
  for (const bad of [{ title: ' ' }, { title: 'x'.repeat(81) }, { body: 'x'.repeat(1201) }])
    await request(send, { ...draft, ...bad }, 400);
  await request(send, { ...draft, ids: [a.id, Number.MAX_SAFE_INTEGER] }, 404);
  assert.equal((await a.mail()).unread, 2);
  assert.deepEqual(await request(send, draft), { ok: true, count: 1 });
  const group = { ...draft, ids: [a.id, b.id], body: '发给两人' };
  assert.deepEqual(await request(send, group), { ok: true, count: 2 });
  const { notifications: received, unread } = await a.mail();
  assert.equal(unread, 4);
  for (const [token, count] of [[a.session.token, 4], [b.session.token, 1]]) {
    assert.equal((await profile({ action: 'pulse', token })).unreadNotifications, count);
    assert.equal((await profile({ action: 'pulse', token, activity: { revision: 1, game: null } })).unreadNotifications, count);
  }
  assert.deepEqual(received.map(m => m.body), [group.body, draft.body, replies[1].body, replies[0].body]);
  assert.deepEqual(received.map(m => m.suggestionId), [undefined, undefined, id, id]);
  assert.deepEqual((await b.mail()).notifications.map(m => m.body), [group.body]);
  const oldest = received[3].id;
  await b.read(oldest, 404);
  assert.equal((await a.mail()).unread, 4);
  assert.deepEqual(await a.read(oldest), { ok: true });
  assert.deepEqual(await a.read(oldest), { ok: true });
  assert.equal((await profile({ ...a.session, action: 'history' })).unreadNotifications, 3);
  assert.deepEqual((await a.mine({ id })).suggestions[0].replies, replies);
  const login = await profile({ ...a.account, action: 'history', login: true });
  assert.equal(login.unreadNotifications, 3);
  const live = await request('/profile?publications=notice');
  assert.ok(!JSON.stringify(live).includes(draft.title));

  for (let i = 0; i < 17; ++i) await request(send, { ...draft, body: '分页 ' + i });
  const first = await a.mail();
  assert.equal(first.notifications.length, 20);
  assert.ok(first.more);
  assert.equal(first.unread, 20);
  await request(send, { ...draft, body: '分页时新到' });
  const second = await a.mail(first.notifications.at(-1)!.id);
  assert.deepEqual(second, { notifications: [{ ...received[3], read: true }], unread: 21, more: false });
  const combined = await request(inbox + '?status=new&status=planned');
  for (const key of [id, newer.id]) assert.ok(combined.suggestions.some((s: {id:number}) => s.id === key));
  await request(inbox + '?status=planned&status=invalid', undefined, 400);
  const more = { id, request: crypto.randomUUID(), body: '还有一处要补充。' };
  const add = (session: typeof a.session, followUp = more, status = 200) =>
    profile({ ...session, action: 'suggestion', followUp }, status);
  await add(b.session, more, 404);
  await add(b.session, { ...more, id: note.id }, 404);
  await add(b.session, { ...more, body: ' ' }, 400);
  await add(a.session);
  await add(a.session);
  assert.equal((await a.mail()).unread, 21);
  const thread = (await a.mine({id})).suggestions[0];
  assert.equal(thread.status, 'planned');
  assert.equal(thread.replies?.length, 3);
  assert.equal(thread.replies?.at(-1)?.author, 'player');
  assert.equal(thread.replies?.at(-1)?.body, more.body);
  const pending = inbox + '?awaiting=1&status=planned';
  const { mode, arena, ...common } = thread;
  assert.equal(mode, 'lobby');
  assert.equal(arena, -1);
  assert.deepEqual((await request(pending)).suggestions, [{ ...common, context: '主页面', statusUpdated }]);
  await request(inbox + '/reply', {id, body:'收到补充。'});
  assert.deepEqual((await request(pending)).suggestions, []);
  const through = (await a.mail()).notifications[0].id;
  const readAll = (id: number, status = 200) =>
    profile({ ...a.session, action: 'readNotification', through: id }, status);
  await readAll(-1, 400);
  await request(send, { ...draft, body: '全部已读后仍应提示' });
  assert.deepEqual(await readAll(through), { ok: true, unread: 1 });
  assert.deepEqual(await readAll(through), { ok: true, unread: 1 });
  const after = await a.mail();
  assert.equal(after.unread, 1);
  assert.equal(after.notifications[0].read, false);
  assert.ok(after.notifications.slice(1).every(n => n.read));
  assert.ok((await a.mail(after.notifications.at(-1)!.id)).notifications.every(n => n.read));
  assert.equal((await b.mail()).unread, 1);
  for (const token of [a.session.token, b.session.token, login.session])
    await profile({ action: 'pulse', token, leave: true });
  await profile({ ...a.session, action: 'mySuggestions' }, 401);
}
