import { childChannel } from './channel';
import { existsSync, readFileSync } from 'node:fs';
import { programID } from '../manager/release';
import { createGameServer } from './server';
import { serverRTCConfig } from '../rooms/game-rtc';

const child = process.send && process.env.GAME_GENERATION ? childChannel(process.env.GAME_GENERATION) : undefined;
if (!child && existsSync('.env')) process.loadEnvFile('.env');
const server = createGameServer({
  child,
  manualBuild: !child && import.meta.url.endsWith('.mjs') ? programID(readFileSync(new URL(import.meta.url))) : undefined,
  serverRTC: serverRTCConfig(process.env),
  url: process.env.CONTROL_URL ?? '',
  secret: process.env.GAME_SECRET ?? '',
  outbox: process.env.GAME_OUTBOX || 'data/game-outbox.sqlite',
});
server.listen(Number(process.env.PORT || 8080), process.env.HOST || '127.0.0.1', () => {
  const address = server.address();
  if (child && address && typeof address !== 'string') process.send!({ port: address.port });
  else console.log('游戏服务器已启动', address);
});
function shutdown() {
  server.close(() => { if (process.connected) process.disconnect(); });
}
if (child) process.once('disconnect', () => { if (server.listening) shutdown(); });
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, shutdown);
