import assert from 'node:assert/strict';
import { readBatchSize, validPublished } from '../../shared/publications';

// Keep acknowledgement checks separate from the per-account profile test rate limit.
export async function testPublicationReads(endpoint: string, origin: string, admin: string, seed: (sql: string) => void) {
  const user = { name: '公告测试', key: 'b'.repeat(64) };
  const other = { name: '测试管理员', key: 'a'.repeat(64) };
  async function request(path: string, body?: object, status = 200) {
    const response = await fetch(endpoint + path, {
      method: body ? 'POST' : 'GET',
      headers: path.startsWith('/admin/') ? { authorization: 'Bearer ' + admin } : { origin },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, path + ' returned ' + response.status);
    return response.json();
  }
  const adminPath = '/admin/api/publications';
  const live = () => request('/profile?publications=notice');
  const original = await live();
  const auth = await request('/profile', { ...user, login: true, action: 'register' });
  const session = { name: user.name, token: auth.session };
  const reads = async (account: object) =>
    (await request('/profile', { ...account, action: 'noticeReads' })).read;
  const confirm = (version: object, status = 200) =>
    request('/profile', { ...session, action: 'readNotice', ...version }, status);
  const bulk = (kind: string, versions: string[], status = 200) =>
    confirm({ batch: { kind, versions } }, status);

  const content = { title: '测试无须处理', body: '测试公告', action: 'none' };
  const notice = { kind: 'notice', visible: true, content };
  await request(adminPath, { ...notice, content: { ...content, priority: 'T2' } }, 400);
  const basic = await request(adminPath, notice);
  assert.deepEqual((await live())[0], { ...content, ...basic });
  assert.deepEqual(await confirm(basic), { ok: true });
  assert.deepEqual(await confirm(basic), { ok: true });
  assert.deepEqual(await reads(session), [basic.id + ':' + basic.revision]);
  assert.deepEqual(await reads(other), []);
  const release = (await request(adminPath + '?kind=release')).find((r: { visible: boolean }) => r.visible);
  await confirm(release, 409);
  const idle = { ...content, priority: 'T1' };
  const first = await request(adminPath, { ...notice, ...basic, content: idle });
  await confirm(basic, 409);
  const [visible] = await live();
  assert.ok(validPublished('notice', visible));
  assert.deepEqual(visible, { ...idle, ...first });
  assert.equal((await request(adminPath + '?kind=notice'))[0].priority, 'T1');
  await confirm({ ...first, id: String(first.id) }, 400);
  await confirm({ ...first, revision: 0 }, 400);
  await confirm({ ...first, name: other.name }, 401);
  assert.deepEqual(await reads(session), []);
  assert.deepEqual(await confirm(first), { ok: true });
  assert.deepEqual(await confirm(first), { ok: true });
  assert.deepEqual(await reads(user), [first.id + ':' + first.revision]);
  assert.deepEqual(await reads(other), []);

  const urgent = { ...content, priority: 'T0' };
  const next = await request(adminPath, { ...notice, ...first, content: urgent });
  assert.deepEqual((await bulk('notice', [next.id + ':' + next.revision])).read, []);
  assert.deepEqual((await live())[0], { ...urgent, ...next });
  assert.deepEqual(await reads(session), []);
  await confirm(first, 409);
  await confirm(next);
  await confirm(first, 409);
  assert.deepEqual(await reads(session), [next.id + ':' + next.revision]);
  const history = await request(adminPath + '?id=' + first.id + '&history');
  assert.deepEqual(history.entries.map((v: { priority?: string }) => v.priority), ['T0', 'T1', undefined]);

  let version = next;
  for (const window of [{ until: Date.now() - 1000 }, { from: Date.now() + 3600000 }]) {
    version = await request(adminPath, { ...notice, ...version, content: { ...urgent, ...window } });
    await confirm(version, 409);
    assert.deepEqual(await live(), original);
  }
  const hidden = await request(adminPath, { ...notice, ...version, content: urgent, visible: false });
  await confirm(hidden, 409);
  assert.deepEqual(await reads(session), []);
  assert.deepEqual(await live(), original);
  const inbox = () => request('/profile?publications=notice&inbox');
  assert.deepEqual(await inbox(), { notices: original, releases: [] });
  const log = { kind: 'release', visible: true, content: { title: '日志', body: '详情', format: 'markdown' } };
  const entry = await request(adminPath, log);
  const versionKey = entry.id + ':' + entry.revision;
  assert.deepEqual(await inbox(), { notices: original, releases: [versionKey] });
  assert.deepEqual((await request('/profile?publications=release'))[0], { ...log.content, ...entry });
  await confirm(entry);
  await confirm(entry);
  assert.deepEqual(await reads(user), [versionKey]);
  assert.deepEqual(await reads(other), []);
  const revision = await request(adminPath, { ...log, ...entry });
  await confirm(entry, 409);
  assert.deepEqual(await reads(session), []);
  const latest = revision.id + ':' + revision.revision;
  await bulk('personal', [latest], 400);
  await bulk('notice', ['1:0'], 400);
  await bulk('release', Array(readBatchSize + 1).fill(latest), 400);
  assert.deepEqual((await bulk('notice', [latest])).read, []);
  assert.deepEqual((await bulk('release', [versionKey])).read, []);
  assert.deepEqual(await reads(session), []);
  assert.deepEqual((await bulk('release', [latest, latest])).read, [latest]);
  assert.deepEqual((await bulk('release', [latest])).read, [latest]);
  assert.deepEqual(await reads(session), [latest]);
  assert.deepEqual(await reads(other), []);
  await confirm(revision);
  const withdrawn = await request(adminPath, { ...log, ...revision, visible: false });
  await confirm(withdrawn, 409);
  assert.deepEqual(await reads(session), []);
  assert.deepEqual((await inbox()).releases, []);
  // Start a fresh request budget for independent voting and ordering checks.
  seed('DELETE FROM throttle');
  const ballot = { ...content, action: 'poll', options: ['方案甲','方案乙'], popup: 'daily', repeatRead: true };
  const poll = await request(adminPath, { ...notice, content: ballot });
  const detail = adminPath + '?id=' + poll.id;
  assert.deepEqual((await request(detail)).counts, [0,0]);
  const above = await request(adminPath, notice);
  await confirm(poll);
  const swap = { action:'move', id:poll.id, neighbor:above.id, direction:'up' };
  await request(adminPath, swap);
  await request(adminPath, swap, 409);
  assert.deepEqual((await live())[0], { ...ballot, ...poll });
  assert.equal((await request(adminPath + '?kind=notice'))[0].id, poll.id);
  assert.deepEqual(await reads(session), [poll.id + ':' + poll.revision]);
  await request(adminPath, { ...swap, direction:'down' });
  assert.equal((await live())[0].id, above.id);
  const vote = (choice?: number, status = 200, account: object = session, edition = poll) =>
    request('/profile', { ...account, action:'noticePoll', ...edition, choice }, status);
  await vote(2, 400);
  await vote(1, 401, { ...session, name: other.name });
  assert.deepEqual(await vote(), { choice:null });
  const [a,b] = await Promise.all([vote(0), vote(1)]);
  assert.deepEqual(a,b);
  assert.deepEqual(a.counts, a.choice ? [0,1] : [1,0]);
  assert.deepEqual(await vote(undefined, 200, other), { choice:null });
  assert.deepEqual((await vote(1-a.choice, 200, other)).counts, [1,1]);
  const logs = adminPath + '?id=' + poll.id + '&votes';
  const summary = await request(detail);
  assert.deepEqual(summary.counts, [1,1]);
  assert.equal(summary.entries, undefined);
  assert.equal((await request(detail + '&revision=1')).counts, undefined);
  assert.equal((await live()).find((a: { id:number }) => a.id === poll.id).counts, undefined);
  const votes = await request(logs);
  assert.deepEqual(votes.counts, [1,1]);
  const [last,firstVote] = votes.entries;
  assert.equal(last.name, other.name);
  assert.equal(firstVote.name, user.name);
  assert.equal(firstVote.choice, a.choice);
  assert.ok(firstVote.created && firstVote.player && firstVote.revision === poll.revision);
  assert.deepEqual((await request(logs+'&before='+last.id)).entries, [firstVote]);
  await request(adminPath, { ...notice, ...poll }, 409);
  await request(adminPath, { ...notice, ...poll, content:{ ...ballot, options:ballot.options.slice().reverse() } }, 409);
  const edited = await request(adminPath, { ...notice, ...poll, content:{ ...ballot, title:'新标题' } });
  await vote(1, 409);
  assert.deepEqual(await vote(1-a.choice, 200, session, edited), { choice:a.choice, counts:[1,1] });
  await request(adminPath, { ...notice, ...edited, content:ballot, visible:false });
  await vote(1, 409, session, edited);
  assert.deepEqual(await request(logs), votes);
  await request(adminPath, { ...notice, ...above, visible:false });
  assert.deepEqual(await live(), original);
  await request('/profile', { token: session.token, leave: true, action: 'pulse' });
}
