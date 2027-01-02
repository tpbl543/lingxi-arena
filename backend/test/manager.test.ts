import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { existsSync, mkdirSync, readFileSync, cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { buildGame } from '../src/manager/build';
import { gitSource } from '../src/manager/git';
import WebSocket from 'ws';
import { origin, launch, listen, until, localControl } from './control-fixture';
import { rules } from '../../shared/simulation/version';
import { type UpdatePolicy } from '../../shared/releases';
import { batchID } from '../../shared/lockstep/batch';
import type { GamePass } from '../../shared/cloud';
import { manager } from '../src/manager/manager';
import { releaseStore } from '../src/manager/store';
import { programID } from '../src/manager/release';

function fixture(dir: string) {
  const repository = join(dir, 'repository');
  const checkout = join(dir, 'deployment');
  mkdirSync(join(repository, 'backend/src/game'), { recursive:true });
  mkdirSync(join(repository, 'shared'));
  const git = (...args: string[]) => execFileSync('git', ['-c', 'user.email=test@example.org',
    '-c', 'user.name=Test', '-c', 'commit.gpgsign=false', ...args], { cwd:repository });
  git('init', '-q');
  git('symbolic-ref', 'HEAD', 'refs/heads/main');
  writeFileSync(join(repository, 'package.json'), '{"type":"module"}');
  git('add', 'package.json');
  function publish(code: string) {
    writeFileSync(join(repository, 'backend/src/game/main.ts'), code);
    git('add', 'backend', 'shared');
    git('commit', '-qm', 'game');
  }
  return { repository, checkout, publish };
}

test('专用部署目录只快进 main，拒绝覆盖开发副本、本地改动和错误仓库', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'arena-git-'));
  t.after(() => rmSync(dir, { recursive:true, force:true }));
  const { repository, checkout, publish } = fixture(dir);
  const signal = new AbortController().signal;
  assert.throws(() => gitSource('http://example.org/source', checkout));
  publish('console.log("first")');
  await assert.rejects(gitSource(repository, repository)(signal), /专用/);
  const pull = gitSource(repository, checkout);
  const first = await pull(signal);
  publish('console.log("next")');
  const second = await pull(signal);
  assert.notEqual(programID(first), programID(second));
  assert.equal(programID(second), programID(await buildGame(join(repository, 'backend'))));
  await assert.rejects(gitSource(dir, checkout)(signal), /专用/);
  writeFileSync(join(checkout, 'local.txt'), 'keep');
  await assert.rejects(pull(signal), /专用/);
});

test('离线重启复用本机程序，拒绝摘要不匹配或缓存损坏', t => {
  const dir = mkdtempSync(join(tmpdir(), 'arena-cache-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const initial = join(dir, 'bootstrap.mjs');
  writeFileSync(initial, 'initial');
  const files = releaseStore(dir, initial);
  const bytes = Buffer.from('next');
  const id = programID(bytes);
  assert.throws(() => files.install(id, Buffer.from('other')));
  files.install(id, bytes);
  files.journal.active = id;
  files.save();
  const restart = releaseStore(dir, initial);
  assert.equal(restart.journal.active, id);
  assert.ok(restart.prepare(id).endsWith(id + '.mjs'));
  writeFileSync(join(dir, id + '.mjs'), 'bad');
  assert.throws(() => restart.prepare(id));
  const bootstrap = restart.prepare(restart.original);
  restart.clean([restart.original]);
  assert.ok(existsSync(bootstrap));
  restart.clean([]);
  assert.ok(!existsSync(bootstrap));
  assert.ok(existsSync(join(dir, id + '.mjs')));
});

test('相同摘要不拉取，仓库不可用、构建失败和摘要不符均保留在途对局', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = mkdtempSync(join(root, 'data-test-'));
  const { repository, checkout, publish } = fixture(dir);
  const initial = join(dir, 'initial.mjs');
  const source = await buildGame(root);
  writeFileSync(initial, source);
  const active = programID(source);
  const updates = { git: { id: active, rules }, policy: { check: 1 } };
  const { api, secret, url, beats, passes } = await localControl(updates);
  const service = manager({ url, secret, repository, checkout, initial, dir, outbox: join(dir, 'retry.sqlite'), env: { GAME_RTC:'0' } });
  const sockets: WebSocket[] = [];
  t.after(async () => {
    for (const socket of sockets) socket.terminate();
    await service.close();
    api.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const address = await listen(service.server);
  const healthy = async () => (await fetch(address + '/healthz')).ok;
  await until(healthy);
  let frames = 0;
  // Every new room prompts a real heartbeat. Watch the first room throughout.
  async function enter(index: number) {
    const plan = launch(1, undefined, index);
    const token = crypto.randomUUID();
    passes.set(token, { type:'start', code:'AAAAAAA' + 'BCDE'[index], launch:plan, player:plan.members[0].player });
    const ws = new WebSocket(address.replace('http', 'ws') + '/rooms?build=' + active, { origin });
    sockets.push(ws);
    if (!index) ws.on('message', (data, binary) => {
      if (binary && Buffer.isBuffer(data) && data[0] === batchID) frames++;
    });
    await once(ws, 'open');
    ws.send(JSON.stringify({ type:'enter', ticket:token }));
    await until(() => beats.at(-1)?.rooms.length === index + 1);
  }
  await enter(0);
  await until(() => frames > 0);
  assert.equal(existsSync(checkout), false);
  const expected = programID(Buffer.from('next release'));
  updates.git.id = expected;
  let lastFailure = 0;
  for (const [index, code] of [undefined, 'const =', 'export const different = true'].entries()) {
    if (code) publish(code);
    updates.policy.check++;
    await enter(index + 1);
    await until(() => {
      const status = beats.at(-1)?.managed;
      return status?.state === 'failed' && status.history[0].at > lastFailure;
    });
    const { journal } = releaseStore(dir, initial);
    lastFailure = journal.history[0].at;
    assert.equal(journal.history.filter(e => e.state === 'failed').length, index + 1);
    assert.equal(journal.active, active);
    assert.equal(journal.history[0].id, expected);
    assert.equal(existsSync(checkout), !!code);
    if (code) assert.equal(readFileSync(join(checkout, 'backend/src/game/main.ts'), 'utf8'), code);
    assert.equal(existsSync(join(dir, expected + '.mjs')), false);
    assert.ok(await healthy());
    const before = frames;
    await until(() => frames > before);
  }
});

test('暂停更新不改变新局路由，旧局可重连，新进程意外退出由存活的同规则进程接手', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = mkdtempSync(join(root, 'data-test-'));
  const { repository, checkout, publish } = fixture(dir);
  cpSync(join(root, 'src'), join(repository, 'backend/src'), { recursive:true });
  cpSync(join(root, '../shared'), join(repository, 'shared'), { recursive:true });
  publish(readFileSync(join(root, 'src/game/main.ts'), 'utf8') + `
    setInterval(() => {
      if (existsSync(new URL('./exit-test', import.meta.url))) process.exit(1);
    }, 50);
  `);
  const source = await buildGame(root);
  const initial = join(dir, 'initial.mjs');
  writeFileSync(initial, Buffer.concat([source, Buffer.from('\n// bootstrap')]));
  const old = programID(readFileSync(initial));
  const file = { id: programID(await buildGame(join(repository, 'backend'))), rules };
  const seed = releaseStore(dir, initial);
  seed.journal.history = Array.from({ length: 200 }, (_, i) => ({ id: old, state: 'ready', at: 200 - i }));
  seed.save();
  const releases = { git:file, policy: { paused: true } as UpdatePolicy, redeemed: [] as string[] };
  const { api, secret, url, beats, passes, deliveries } = await localControl(releases);
  const service = manager({ url, secret, repository, checkout, initial, dir, outbox: join(dir, 'retry.sqlite'), env: { GAME_RTC:'0' } });
  const sockets: WebSocket[] = [];
  t.after(async () => {
    for (const ws of sockets) ws.terminate();
    await service.close();
    api.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const address = await listen(service.server);
  await until(async () => (await fetch(address + '/healthz')).ok);
  const status = () => beats.at(-1)?.managed;
  assert.equal(status()?.active, old);
  assert.equal(beats[0].managed?.history.length, 200);
  assert.equal(beats[0].managed?.history.at(-1)?.at, 1);
  async function connect(id: string, pass: GamePass) {
    const token = crypto.randomUUID();
    passes.set(token, pass);
    const ws = new WebSocket(address.replace('http', 'ws') + '/rooms?build=' + id, { origin });
    sockets.push(ws);
    let count = 0;
    ws.on('message', (data, binary) => {
      if (binary && Buffer.isBuffer(data) && data[0] === batchID) count++;
    });
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'enter', ticket: token }));
    await until(() => count > 0);
    return { ws, frames: () => count };
  }
  const plan = launch(1), code = 'AAAAAAAB';
  const { player, ticket } = plan.members[0];
  releases.policy = { check: 1 };
  const a = await connect(old, { type: 'start', code, player, launch: plan });
  await until(() => status()?.active === file.id);
  assert.ok(status()!.history.length < 4);
  const saved = releaseStore(dir, initial).journal.history;
  assert.equal(saved.length, 200);
  assert.ok(saved.at(-1)!.at >= 4);
  assert.deepEqual(saved.slice(0, 3).map(e => [e.from, e.id, e.state]), [
    [old, file.id, 'ready'], [old, file.id, 'starting'], [old, file.id, 'downloading'],
  ]);
  assert.equal(status()?.draining, 1);
  const before = a.frames();
  const next = launch(1, undefined, 1);
  const b = await connect(file.id, { type: 'start', code: 'AAAAAAAC', launch: next, player: next.members[0].player });
  await until(() => a.frames() > before);
  assert.equal(a.ws.readyState, 1);
  releases.policy = { paused: true, check: 2 };
  const previous = await connect(old, { type: 'resume', code, player, ticket });
  assert.equal(status()?.active, file.id);
  assert.equal(Object.hasOwn(status()!, 'previous'), false);
  assert.deepEqual(releases.redeemed, [old, file.id, old]);
  const frame = b.frames();
  await until(() => b.frames() > frame);
  assert.equal(previous.ws.readyState, 1);
  writeFileSync(join(dir, 'exit-test'), '');
  await until(() => status()?.active === old && status()?.state === 'rollback');
  assert.equal(status()?.history[0].from, file.id);
  const resumed = previous.frames();
  await until(() => previous.frames() > resumed);
  previous.ws.send('{"type":"leave"}');
  await until(() => deliveries.some(r => r.uuid === plan.matchId));
  assert.equal(deliveries.filter(r => r.uuid === plan.matchId).length, 1);
});
