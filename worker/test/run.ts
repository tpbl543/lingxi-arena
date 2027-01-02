import { testRolling } from './rolling';
import { testRewardUpgrade } from './reward-upgrade';
import { testGrowth, testReplay, testShortDuel } from './growth';
import { testFleet } from './fleet';
import { testCasualFestival, testGiftScore } from './gift-score';
import { testTurnstile } from './turnstile';
import { serveLook } from '../../frontend/test/looks';
import { siteEntry } from '../../frontend/scripts/site';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { listen, startLocal } from './local';
import { testProfile, testProfileTotals } from './profile';
import { testLobby } from './lobby';
import { testModes } from './modes';
import { testBrowser, testAssisted } from './browser';
import { testRankAdjustments } from './rank-adjustments';
import { testRating } from './rating';
import { testAdmin, testSuggestionOrder } from './admin';
import { testPublicationReads } from './publications';
import { testInbox } from './inbox';
import { testBackup } from './backup';
import { testPages } from './pages';

const dir = mkdtempSync(join(tmpdir(), 'lingxi-wrangler-'));

const web = createServer((req, res) => {
  if(serveLook(req.url,res))return;
  res.setHeader('content-type', req.url === '/config.json' ? 'application/json' : 'text/html; charset=utf-8');
  res.end(
    req.url === '/config.json'
      ? JSON.stringify({ backend: endpoint })
      : readFileSync(siteEntry),
  );
});
const origin = 'http://127.0.0.1:' + (await listen(web));
const admin = crypto.randomUUID();
let endpoint = '';
let instance: Awaited<ReturnType<typeof startLocal>> | undefined;
try {
  await testFleet();
  await testRolling();
  await testPages();
  await testTurnstile(origin);
  console.log('Turnstile policy, account proofs, hostname and action checks OK');
  console.log('Pages service binding and route isolation OK');
  testReplay();
  testRewardUpgrade();
  testBackup(join(dir, 'backup.sqlite'));
  console.log('SQLite backup to isolated Wrangler D1 OK');
  instance = await startLocal({ origin, admin, adminId: '1', adminName: '测试管理员', deferGame: true });
  endpoint = instance.endpoint;
  const { secret, game } = instance;
  await testProfile(endpoint, origin);
  console.log('Wrangler account, session, career, cards, training and direct results OK');
  await testLobby(endpoint, origin);
  await testAssisted(origin);
  console.log('Wrangler lobby and RTC signaling without home OK');
  // The next independent suite reuses the profile fixture. Do not charge
  // its reward and notification requests to the login/lobby test minute.
  instance.seed('DELETE FROM throttle');
  await testAdmin(endpoint, admin, secret);
  await testPublicationReads(endpoint, origin, admin, instance.seed);
  await testInbox(endpoint, origin, admin, secret);
  await testProfileTotals(endpoint, origin);
  await testGiftScore(endpoint, origin, admin, secret);
  await testGrowth(endpoint, origin, secret);
  await testCasualFestival(endpoint, origin, secret, instance.seed);
  console.log('Verified casual festival deliveries, correction isolation and duplicate settlement OK');
  console.log('Gift history, verified averages, legacy delivery and direct reports OK');
  console.log('Wrangler admin, announcements, private messages, grants and idempotent settlement OK');
  await instance.startGame();
  await testModes(endpoint, origin, game, admin);
  console.log('Simultaneous lobby launches for all modes, game batches and interrupted archives OK');
  await testBrowser(origin, endpoint, admin, game, secret);
  await testRating(endpoint, admin, secret);
  await testRankAdjustments(endpoint, origin, admin, secret);
  instance.seed('DELETE FROM throttle');
  await testShortDuel(endpoint, origin, secret);
  await testSuggestionOrder(endpoint, admin, instance.seed);
  console.log('Suggestion status timestamps and bidirectional pagination OK');
  console.log('Short duel rewards, legacy hosts, idle players and duplicate settlement OK');
  console.log('Manual rank adjustments, concurrent retries, zero floor and audit history OK');
  console.log('Per-player rating with AI fill, substitutes and idempotent settlement OK');
  console.log('Browser lobby, direct game socket, ticket replay rejection and resume OK');
} finally {
  web.close();
  await instance?.stop();
  rmSync(dir, { recursive: true, force: true });
}
