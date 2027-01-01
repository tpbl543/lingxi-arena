import { generateKeyPairSync } from 'node:crypto';
import { manager } from '../../backend/src/manager/manager';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { createGameServer } from '../../backend/src/game/server';
export async function listen(server: Server, port = 0) {
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  return (server.address() as import('node:net').AddressInfo).port;
}
export async function freePort() {
  const server = createServer();
  const port = await listen(server);
  server.close();
  return port;
}
async function ready(url: string) {
  for (let n = 0; n < 100; n++) {
    if (
      await fetch(url + '/healthz')
        .then((r) => r.ok)
        .catch(() => false)
    )
      return;
    await wait(150);
  }
  throw Error('Startup failed: ' + url);
}

const cwd = fileURLToPath(new URL('../', import.meta.url));
const cli = join(cwd, '../node_modules/wrangler/bin/wrangler.js');
const options = {
  cwd,
  env: { ...process.env, WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
};

export async function startLocal({
  origin,
  admin,
  adminId = '',
  adminName = '',
  deferGame = false,
  measure = false,
  verify = false,
  serverRTC = false,
  managed = false,
}: {
  origin: string;
  admin: string;
  adminId?: string;
  adminName?: string;
  deferGame?: boolean;
  measure?: boolean;
  verify?: boolean;
  serverRTC?: boolean;
  managed?: boolean;
}) {
  const dir = mkdtempSync(join(tmpdir(), 'lingxi-wrangler-'));
  const port = await freePort(),
    home = await freePort();
  const endpoint = 'http://127.0.0.1:' + port;
  const game = 'ws://127.0.0.1:' + home + '/rooms';
  const secret = crypto.randomUUID();
  const vars = {
    ADMIN_TOKEN: admin,
    GAME_SECRET: secret,
    ADMIN_ID: adminId,
    ADMIN_NAME: adminName,
    GAME_URL: game,
    FRONTEND_ORIGINS: origin,
    ...(verify ? {
      TURNSTILE_SITE_KEY: 'local-test',
      TURNSTILE_SECRET: crypto.randomUUID(),
      TURNSTILE_TRUST_KEY: crypto.randomUUID(),
    } : {}),
  };
  let child: ReturnType<typeof spawn> | undefined;
  let server: Server | undefined;
  let service: ReturnType<typeof manager> | undefined;
  let releases: string | undefined;
  try {
    execFileSync(
      process.execPath,
      [cli, 'd1', 'migrations', 'apply', 'DB', '--local', '--persist-to', dir],
      options,
    );
    child = spawn(
      process.execPath,
      [
        cli,
        'dev',
        '--local',
        '--inspector-port',
        String(await freePort()),
        ...(measure ? ['test/meter.ts'] : verify ? ['test/turnstile-runtime.ts'] : []),
        '--ip',
        '127.0.0.1',
        '--port',
        String(port),
        '--persist-to',
        dir,
        '--log-level',
        'error',
        ...Object.entries(vars).flatMap(([k, v]) => ['--var', k + ':' + v]),
      ],
      { ...options, stdio: 'inherit' },
    );
    await ready(endpoint);

    if (!deferGame) await startGame();
    function seed(sql: string) {
      execFileSync(process.execPath, [cli, 'd1', 'execute', 'DB', '--local', '--persist-to', dir, '--command', sql], options);
    }
    return { endpoint, game, secret, startGame, stop, seed, pid: child.pid! };
  } catch (error) {
    await stop();
    throw error;
  }
  async function startGame() {
    if (managed) {
      releases = mkdtempSync(join(cwd, '../backend/dist/test-'));
      service = manager({
        url: endpoint, secret, outbox: join(dir, 'outbox.sqlite'),
        dir: releases, initial: join(cwd, '../backend/dist/game.mjs'),
        key: generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
        env: { GAME_RTC: serverRTC ? '1' : '0', GAME_RTC_STUN: '', GAME_RTC_LAN: '1' },
      });
      server = service.server;
    } else server = createGameServer({
      url: endpoint,
      secret,
      outbox: join(dir, 'outbox.sqlite'),
      // Keep browser integration tests independent of Internet STUN servers.
      serverRTC: serverRTC ? { stun: [], allowLan: true } : false,
    });
    await listen(server, home);
    await ready('http://127.0.0.1:' + home);
  }
  async function stop() {
    if (service) await service.close();
    else server?.close();
    if (releases) rmSync(releases, { recursive: true, force: true });

    if (child && child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    rmSync(dir, { recursive: true, force: true });
  }
}
