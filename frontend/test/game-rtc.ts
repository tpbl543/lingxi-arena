// Run against the built Pages artifact, Wrangler and a local authoritative game server.
import assert from 'node:assert/strict';
import type { Page } from 'playwright-core';
import { controlPacket } from '../../shared/game-route';
import { batchID } from '../../shared/lockstep/batch';
import { Receiver } from '../../shared/lockstep/receiver';
import { isProbe } from '../../shared/protocol';
import { closeBulletin } from './bulletin';
import { bindMovement } from './movement';
import { startSite } from './site';

declare global {
  interface Window {
    gamePeers: RTCPeerConnection[];
    gameBatches: number;
  }
}

const managed = process.argv.includes('--managed');
const site = await startSite({ serverRTC: true, managed });
const outage = process.argv.includes('--outage');
const errors: string[] = [];
const click = (page: Page, action: string) =>
  page
    .locator('[data-action=' + action + ']:visible')
    .first()
    .click();

async function player(name: string, disableRTC: boolean) {
  const page = await site.browser.newPage({ viewport: { width: 1360, height: 860 } });
  page.setDefaultTimeout(15000);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(
    ({ disabled, batch }) => {
      if (disabled) localStorage.setItem('lx.serverRTC', '0');
      window.gamePeers = [];
      window.gameBatches = 0;
      if (sessionStorage.getItem('test.noRTC')) {
        Object.defineProperty(window, 'RTCPeerConnection', { value: undefined });
        return;
      }
      window.RTCPeerConnection = new Proxy(RTCPeerConnection, {
        construct(target, args) {
          const peer = new target(...args);
          window.gamePeers.push(peer);
          peer.addEventListener('datachannel', ({ channel }) => {
            channel.addEventListener('message', ({ data }) => {
              if (data instanceof ArrayBuffer && new Uint8Array(data)[0] === batch) window.gameBatches++;
            });
          });
          return peer;
        },
      });
    },
    { disabled: disableRTC, batch: batchID },
  );

  const wire = { entries: 0, inputs: 0, starts: 0 };
  // Decode the opt-out player's uninterrupted authoritative stream. It also
  // carries the other player's accepted commands, whichever link they use.
  const observer = new Receiver();
  page.on('websocket', (socket) => {
    const url = new URL(socket.url());
    if (url.origin + url.pathname !== site.game) return;
    if (managed) assert.match(url.search, /^\?build=[a-f0-9]{64}$/);
    else assert.equal(url.search, '');
    let began = false;
    socket.on('framesent', ({ payload }) => {
      if (typeof payload === 'string') {
        if (!controlPacket(payload) && JSON.parse(payload).type === 'enter') wire.entries++;
      } else if (!isProbe(payload)) wire.inputs++;
    });
    socket.on('framereceived', ({ payload }) => {
      if (typeof payload === 'string') {
        if (controlPacket(payload)) assert(began, 'Wait for WebSocket admission and begin before RTC');
        else if (JSON.parse(payload).type === 'begin') {
          began = true;
          wire.starts++;
        }
      } else if (disableRTC && !isProbe(payload)) observer.decode(payload);
    });
  });

  await page.goto(site.url + '?debug=1');
  await closeBulletin(page);
  await click(page, 'accounts');
  await page.fill('#gameName', name);
  await page.fill('#gamePass', 'test-game-rtc-123');
  await page.click('#accountForm [type=submit]');
  await page.locator('#recoveryCode').waitFor();
  await page.locator('#modal [data-action=back]').last().click();
  if (!disableRTC) await bindMovement(page, 'ad');
  await click(page, 'competitive');
  await page.click('[data-format=duel]');
  await click(page, 'quick');
  return { page, wire, state: observer.replica };
}

async function until(test: () => boolean, reason: string) {
  const end = Date.now() + 5000;
  while (!test() && Date.now() < end) await new Promise((resolve) => setTimeout(resolve, 30));
  assert.ok(test(), reason);
}

async function route(page: Page, transport: string) {
  await page.locator('#game').waitFor();
  if (await page.locator('#netDebug').isHidden()) await page.click('#debugButton');
  await page.locator('#netDebug', { hasText: transport }).waitFor();
}

try {
  const a = await player('直连玩家', false);
  const b = await player('常规玩家', true);
  await click(a.page, 'match');
  await a.page.locator('#queueStatus').waitFor();
  await click(b.page, 'match');
  await a.page.click('[data-pick="0"]');
  await b.page.click('[data-pick="1"]');
  await click(a.page, 'lockRole');
  await click(b.page, 'lockRole');
  await route(a.page, '游戏服 RTC');
  await route(b.page, 'WebSocket');
  assert.equal(await b.page.evaluate(() => window.gamePeers.length), 0);

  const state = b.state;
  await until(() => !!state.game && state.clock === 0, 'Server countdown must finish');
  assert.equal(state.relay, false);
  const other = 1 - state.slot;
  const move = async (key: 'a' | 'd') => {
    const moving = () => Math.sign(state.commands.held[other]?.mx ?? 0);
    const direction = key === 'd' ? 1 : -1;
    const fighter = state.game!.fighters[other];
    const x = fighter.x;
    await a.page.keyboard.down(key);
    await until(
      () => moving() === direction && (fighter.x - x) * direction > 0,
      'The original fighter must move according to accepted commands',
    );
    await a.page.keyboard.up(key);
    await until(() => moving() === 0, 'The server must apply key release');
  };

  await a.page.waitForFunction(() => window.gameBatches > 0);
  const before = a.wire.inputs;
  await move('d');
  assert.equal(a.wire.inputs, before, 'Active RTC must not duplicate movement over WebSocket');
  await a.page.evaluate((silent) => {
    const peer = window.gamePeers.find((p) => p.connectionState === 'connected');
    if (!peer) throw Error('No active RTC connection');
    if (peer.getConfiguration().iceServers?.length) throw Error('Local test must not use STUN');
    if (silent) {
      // Lose one direction without any connection state change. The game
      // must recover by probe timeout and replay the pending input once.
      RTCDataChannel.prototype.send = () => {};
    } else peer.close();
  }, outage);
  if (outage) await a.page.keyboard.down('a');
  await route(a.page, 'WebSocket');
  if (outage) {
    await until(() => state.commands.held[other]?.mx === -1, 'Lost input must be replayed');
    await a.page.keyboard.up('a');
    await until(() => !state.commands.held[other]?.mx, 'Release after fallback');
  } else await move('a');
  assert.ok(a.wire.inputs > before);
  for (const { page, wire } of [a, b]) {
    assert.equal(wire.entries, 1);
    assert.equal(wire.starts, 1);
    assert.ok(await page.locator('[data-action=lockRole]').isHidden());
  }

  // A real re-entry into this match should also work without WebRTC support.
  await a.page.evaluate(() => sessionStorage.setItem('test.noRTC', '1'));
  await a.page.reload();
  await route(a.page, 'WebSocket');
  const resumed = a.wire.inputs;
  await move('d');
  assert.equal(a.wire.entries, 2);
  assert.equal(a.wire.starts, 2);
  assert.ok(a.wire.inputs > resumed);
  assert.deepEqual(errors, []);
  console.log('game RTC + opt-out, live WebSocket fallback and unsupported browser resume ok');
} finally {
  await site.stop();
}
