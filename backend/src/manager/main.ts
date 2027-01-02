import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { manager } from './manager';

if (existsSync('.env')) process.loadEnvFile('.env');
const service = manager({
  initial: fileURLToPath(new URL('game.mjs', import.meta.url)),
  dir: 'data/git-releases',
  env: {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    GAME_RTC: process.env.GAME_RTC, GAME_RTC_LAN: process.env.GAME_RTC_LAN,
    GAME_RTC_STUN: process.env.GAME_RTC_STUN, GAME_RTC_PORTS: process.env.GAME_RTC_PORTS,
  },
  repository: process.env.GAME_GIT_URL ?? '',
  checkout: process.env.GAME_GIT_DIR || 'data/game-source',
  secret: process.env.GAME_SECRET ?? '',
  url: process.env.CONTROL_URL ?? '',
  outbox: process.env.GAME_OUTBOX || 'data/game-outbox.sqlite',
});
service.server.listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1');
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, service.close);
