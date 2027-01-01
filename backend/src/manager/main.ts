import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { manager } from './manager';

if (existsSync('.env')) process.loadEnvFile('.env');
const service = manager({
  initial: fileURLToPath(new URL('game.mjs', import.meta.url)),
  dir: 'data/releases',
  env: process.env,
  key: process.env.GAME_UPDATE_KEY ?? '',
  secret: process.env.GAME_SECRET ?? '',
  url: process.env.CONTROL_URL ?? '',
  outbox: process.env.GAME_OUTBOX || 'data/game-outbox.sqlite',
});
service.server.listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1');
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, service.close);
