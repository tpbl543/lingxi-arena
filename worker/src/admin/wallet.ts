import type { D1Database } from '@cloudflare/workers-types';
import { fail, json } from '../profile/auth';
import { balance } from '../profile';
import { reader } from './db';

type Entry = Omit<Grant, 'request'> & {
  id: number;
  created: number;
  coinsAfter: number;
  diamondsAfter: number;
};
export type Ledger = { name: string; coins: number; diamonds: number; history: Entry[]; more: boolean };
export type Grant = { request: string; coins: number; diamonds: number; name: string; reason: string };
const amount = (n: number) => Number.isSafeInteger(n) && n >= 0;
export type BatchGrant = Omit<Grant, 'name'> & { players: { id: number; name: string }[] };

export async function wallet(db: D1Database, id: number, before: number) {
  if (!amount(id) || !amount(before)) return fail('无效的账号或记录编号');
  const target = await db.prepare('SELECT name FROM players WHERE id=?').bind(id).first<{ name: string }>();
  if (!target) return fail('找不到账号', 404);

  const history = await reader(db).many<Entry>(
    `SELECT id,name,created,coins,diamonds,reason,
      coins_after coinsAfter,diamonds_after diamondsAfter FROM wallet_grants
      WHERE player=? AND id<? ORDER BY id DESC LIMIT 21`,
    id,
    before,
  );
  return json({
    ...target,
    ...(await balance(db, id)),
    history: history.slice(0, 20),
    more: history.length > 20,
  });
}

export async function grantWallet(db: D1Database, grant: BatchGrant) {
  const { players, request, coins, diamonds } = grant;
  const reason = typeof grant.reason === 'string' ? grant.reason.trim() : '';
  if (
    !amount(coins) ||
    !amount(diamonds) ||
    !(coins || diamonds) ||
    !reason ||
    reason.length > 120 ||
    !Array.isArray(players) ||
    players.length < 1 ||
    players.length > 200 ||
    players.some(
      (p) => !p || !amount(p.id) || !p.id || typeof p.name !== 'string' || !p.name || p.name.length > 32,
    ) ||
    new Set(players.map((p) => p.id)).size !== players.length ||
    typeof request !== 'string' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(request)
  )
    return fail('请核对账号、发放金额和原因');
  // Reserve the unsuffixed UUID for the first row. It identifies the entire
  // immutable batch, including single grants. Replays never extend a batch.
  const targets = players.map(({ id, name }) => ({ id, name })).sort((a, b) => a.id - b.id);
  const query = db
    .prepare(
      `
    WITH targets AS (
      SELECT p.id,p.name,CASE WHEN j.key=0 THEN ?1 ELSE ?1||'/'||p.id END AS token
      FROM json_each(?2) j JOIN players p ON p.id=json_extract(j.value,'$.id')
        AND p.name=json_extract(j.value,'$.name') COLLATE BINARY
    ), funds AS MATERIALIZED (
      SELECT t.*,
        ?3 + (SELECT total(coins) FROM journeys WHERE player=t.id)
           + (SELECT total(coins) FROM wallet_grants WHERE player=t.id)
           + (SELECT total(coins) FROM collection_ledger WHERE player=t.id)
           - (SELECT total(coins) FROM purchases WHERE player=t.id) gold,
        ?4 + (SELECT total(diamonds) FROM journeys WHERE player=t.id)
           + (SELECT total(diamonds) FROM wallet_grants WHERE player=t.id)
           + (SELECT total(diamonds) FROM collection_ledger WHERE player=t.id)
           - (SELECT total(diamonds) FROM purchases WHERE player=t.id) gems
      FROM targets t
    )
    INSERT INTO wallet_grants(request,player,name,created,coins,diamonds,reason,coins_after,diamonds_after)
    SELECT token,id,name,?5,?3,?4,?6,gold,gems FROM funds
    WHERE NOT EXISTS(SELECT 1 FROM wallet_grants WHERE request=?1)
      AND (SELECT count(*) FROM funds WHERE max(gold,gems)<=9007199254740991)=?7
  `,
    )
    .bind(request, JSON.stringify(targets), coins, diamonds, Date.now(), reason, targets.length);
  // A single guarded INSERT prevents partial payouts on a stale name or overflow.
  const [, receipts] = await db.batch<Grant & { id: number; player: number }>([
    query,
    db
      .prepare(
        'SELECT id,player,name,coins,diamonds,reason FROM wallet_grants WHERE request=? OR request GLOB ? ORDER BY player',
      )
      .bind(request, request + '/*'),
  ]);
  const rows = receipts.results;
  if (
    rows.length !== targets.length ||
    rows.some(
      (row, i) =>
        row.player !== targets[i].id ||
        row.name !== targets[i].name ||
        row.coins !== coins ||
        row.diamonds !== diamonds ||
        row.reason !== reason,
    )
  )
    return fail('发放编号冲突、账号已变更或余额超限，请核对记录', 409);
  return json({ id: rows[0].id, count: rows.length });
}
