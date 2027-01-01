import type { HeartbeatReply, ReleaseFile } from '../../../shared/releases';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { GameHeartbeat, GamePass, Settlement } from '../../../shared/cloud';
import type { ServerRTC } from '../rooms/game-rtc';

export interface GameOptions {
  manualBuild?: string;
  serverRTC?: ServerRTC | false;
  url: string;
  secret: string;
  outbox: string;
  child?: {
    generation: string;
    report(beat: GameHeartbeat): Promise<HeartbeatReply>;
    draining(): boolean;
  };
}

// Only match results awaiting a positive acknowledgement survive restarts.
// Never put session credentials, bearer secrets or tickets in this database.
export function control({ url, secret, outbox, child }: GameOptions) {
  const endpoint = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (
    secret.length < 32 ||
    endpoint.href !== endpoint.origin + '/' ||
    !(endpoint.protocol === 'https:' || (local && endpoint.protocol === 'http:'))
  )
    throw Error('请配置至少 32 位独立的 GAME_SECRET 和 CONTROL_URL（HTTPS 来源或本机开发地址）');
  const stop = new AbortController();
  async function post<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(new URL('/internal/' + path, endpoint), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + secret },
      redirect: 'error',
      body: JSON.stringify(body),
      signal: AbortSignal.any([stop.signal, AbortSignal.timeout(8000)]),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw Error('Control service unavailable');
    }
    return (await response.json()) as T;
  }

  mkdirSync(dirname(outbox), { recursive: true });
  const db = new DatabaseSync(outbox);
  db.exec(
    'CREATE TABLE IF NOT EXISTS outbox (uuid TEXT PRIMARY KEY, payload TEXT NOT NULL, retry INTEGER NOT NULL DEFAULT 0)',
  );
  db.exec('PRAGMA busy_timeout=2000');
  const count = db.prepare('SELECT count(*) AS n FROM outbox');
  const next = db.prepare('SELECT uuid,payload FROM outbox WHERE retry<=? ORDER BY rowid LIMIT 1');
  const insert = db.prepare('INSERT OR IGNORE INTO outbox(uuid,payload) VALUES(?,?)');
  const ack = db.prepare('DELETE FROM outbox WHERE uuid=?');
  const defer = db.prepare('UPDATE outbox SET retry=? WHERE uuid=?');
  let running = false;
  async function drain() {
    if (child || running || stop.signal.aborted) return;
    running = true;
    try {
      while (!stop.signal.aborted) {
        const row = next.get(Date.now());
        if (!row) return;
        try {
          const response = await post<{ ok: boolean }>('settle', JSON.parse(String(row.payload)));
          if (stop.signal.aborted) return;
          if (response.ok !== true) throw Error('No acknowledgement');
          ack.run(row.uuid);
        } catch {
          if (stop.signal.aborted) return;
          console.warn('对局结算暂未确认，已保留至本机重试队列。');
          defer.run(Date.now() + 30000, row.uuid);
          return;
        }
      }
    } finally {
      running = false;
    }
  }
  return {
    loadouts: (id: number) => post<NonNullable<GamePass['player']['loadouts']>>('loadouts', id),
    redeem: (ticket: string) => post<GamePass>('redeem', { ticket, generation: child?.generation }),
    download: (id: string) => post<ReleaseFile>('release', { id }),
    pending: () => Number(count.get()!.n),
    drain,
    async heartbeat(beat: GameHeartbeat) {
      const reply = child ? await child.report(beat) : await post<HeartbeatReply>('heartbeat', beat);
      if (
        !Array.isArray(reply.kick) ||
        !Array.isArray(reply.origins) ||
        !reply.kick.every(Number.isSafeInteger) ||
        !reply.origins.every((s) => typeof s === 'string' && s && s !== 'null')
      )
        throw Error('Invalid heartbeat');
      void drain();
      return reply;
    },
    settle(result: Settlement) {
      insert.run(result.uuid, JSON.stringify(result));
      void drain();
    },
    close() {
      stop.abort();
      db.close();
    },
  };
}
