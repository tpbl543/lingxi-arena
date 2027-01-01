import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { generateKeyPairSync, sign } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { build } from 'esbuild';
import WebSocket from 'ws';
import { origin, launch, listen, until, localControl } from './control-fixture';
import { rules } from '../../shared/simulation/version';
import { releaseMessage, type UpdatePolicy } from '../../shared/releases';
import { batchID } from '../../shared/lockstep/batch';
import type { GamePass } from '../../shared/cloud';
import { manager } from '../src/manager/manager';
import { releaseStore } from '../src/manager/store';
import { programID, unpack } from '../src/manager/release';

const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const key = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
function signed(source: Buffer, signer = privateKey) {
  const info = { id: programID(source), rules, issued: Date.now() };
  return { ...info, signature: sign(null, Buffer.from(releaseMessage(info)), signer).toString('base64'),
    payload: gzipSync(source).toString('base64') };
}

test('原发布机与 Actions 可分别签发，撤销第二把公钥后拒绝其签名', () => {
  const ci = generateKeyPairSync('ed25519');
  const both = key + ',' + ci.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const game = Buffer.from('game');
  const current = signed(game, ci.privateKey);
  assert.deepEqual(unpack(signed(game), both), game);
  assert.deepEqual(unpack(current, both), game);
  assert.throws(() => unpack(current, key));
  assert.throws(() => unpack(signed(game, generateKeyPairSync('ed25519').privateKey), both));
  assert.throws(() => unpack(signed(game), key + ',bad'));
});

test('发布包绑定版本、规则和实际程序内容', () => {
  const file = signed(Buffer.from('test'));
  assert.equal(unpack(file, key).toString(), 'test');
  assert.throws(() => unpack({ ...file, rules: rules + 1 }, key));
  assert.throws(() => unpack({ ...file, payload: signed(Buffer.from('other')).payload }, key));
  assert.throws(() => unpack({ ...file, id: '../test' }, key));
});

test('离线重启重新验证缓存，拒绝回放旧清单和已损坏的程序包', t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = mkdtempSync(join(root, 'data-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const initial = join(dir, 'bootstrap.mjs');
  writeFileSync(initial, 'initial');
  const files = releaseStore(dir, initial, key);
  const file = signed(Buffer.from('next'));
  files.install(file);
  files.journal.active = file.id;
  files.journal.issued = file.issued + 1;
  files.save();
  const restart = releaseStore(dir, initial, key);
  assert.equal(restart.journal.active, file.id);
  assert.throws(() => restart.install(file), /过期/);
  assert.ok(restart.prepare(file.id).endsWith(file.id + '.mjs'));
  writeFileSync(join(dir, file.id + '.json'), JSON.stringify({ ...file, payload: 'bad' }));
  assert.throws(() => restart.prepare(file.id));
  assert.ok(restart.prepare(restart.original));
});

test('单端口双版本，旧局持续收帧和重连，新局分流，兼容回退不打断新局', async t => {
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dir = mkdtempSync(join(root, 'data-test-'));
  const source = Buffer.from((await build({ entryPoints: [join(root, 'src/game/main.ts')], bundle: true,
    write: false, packages: 'external', platform: 'node', format: 'esm' })).outputFiles[0].contents);
  const initial = join(dir, 'initial.mjs');
  writeFileSync(initial, source);
  const old = programID(source);
  const file = signed(Buffer.concat([source, Buffer.from('\n// release B\n')]));
  const seed = releaseStore(dir, initial, key);
  seed.journal.history = Array.from({ length: 200 }, (_, i) => ({ id: old, state: 'ready', at: 200 - i }));
  seed.save();
  const releases = { file, policy: { paused: true } as UpdatePolicy, redeemed: [] as string[] };
  const { api, secret, url, beats, passes, deliveries } = await localControl(releases);
  const service = manager({ url, secret, key, initial, dir, outbox: join(dir, 'retry.sqlite'), env: { GAME_RTC:'0' } });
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
  const saved = releaseStore(dir, initial, key).journal.history;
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
  releases.policy = { paused: true, rollback: old, check: 2 };
  const previous = await connect(old, { type: 'resume', code, player, ticket });
  await until(() => status()?.active === old && status()?.state === 'rollback');
  assert.equal(status()?.history[0].from, file.id);
  assert.equal(status()?.history[0].id, old);
  assert.deepEqual(releases.redeemed, [old, file.id, old]);
  const frame = b.frames();
  await until(() => b.frames() > frame);
  assert.equal(previous.ws.readyState, 1);
  previous.ws.send('{"type":"leave"}');
  await until(() => deliveries.some(r => r.uuid === plan.matchId));
  assert.equal(deliveries.filter(r => r.uuid === plan.matchId).length, 1);
});
