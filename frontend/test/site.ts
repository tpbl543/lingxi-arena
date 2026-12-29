import { serveLook } from './looks';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { chromium } from 'playwright-core';
import { startLocal } from '../../worker/test/local';

export const html = new URL('../../gh-pages/index.html', import.meta.url);

// Serve the release artifact separately from both Wrangler and the game server.
// Every test gets fresh D1, DO and outbox databases, including server switches.
export async function startSite(
  options?: Pick<Parameters<typeof startLocal>[0], 'adminName' | 'adminId' | 'serverRTC'>,
  staticOnly = false,
) {
  const adminToken = crypto.randomUUID();
  let backend = '';
  const web = createServer((req, res) => {
    if(serveLook(req.url,res))return;
    const config = req.url === '/config.json';
    res.setHeader('Content-Type', config ? 'application/json' : 'text/html; charset=utf-8');
    const path = req.url?.split('?', 1)[0];
    const file = path === '/city-rules.html' ? new URL(path.slice(1), html) : html;
    res.end(config ? JSON.stringify({ backend }) : readFileSync(file));
  });
  const servers: Awaited<ReturnType<typeof startLocal>>[] = [];
  async function stopServers() {
    web.close();
    await Promise.all(servers.map(server => server.stop()));
  }
  try {
    web.listen(0, '127.0.0.1');
    await once(web, 'listening');
    const url = 'http://127.0.0.1:' + (web.address() as AddressInfo).port;
    let game = '';
    if (!staticOnly) {
      const primary = await startLocal({ origin: url, admin: adminToken, ...options });
      servers.push(primary);
      backend = primary.endpoint;
      game = primary.game;
    }
    const browser = await chromium.launch(process.env.CHROME_PATH
      ? { executablePath: process.env.CHROME_PATH }
      : { channel: process.env.CHROME_CHANNEL || 'chrome' });
    return {
      browser, url, adminToken, backend, game,
      seed(sql: string) {
        if (!servers[0]) throw new Error('Cannot seed a static preview');
        servers[0].seed(sql);
      },
      async alternative() {
        const other = await startLocal({ origin: url, admin: crypto.randomUUID() });
        servers.push(other);
        return other.endpoint;
      },
      async stop() {
        try {
          await browser.close();
        } finally {
          await stopServers();
        }
      },
    };
  } catch (error) {
    await stopServers();
    throw error;
  }
}
