// Run from the workspace root with node --import tsx worker/test/collection.ts.
// Using a local-only binding lets us advance the server clock without adding
// clock overrides or test routes to the Worker.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { D1Database } from '@cloudflare/workers-types';
import { getPlatformProxy, unstable_splitSqlQuery } from 'wrangler';
import type { CollectionCommand } from '../../shared/collection';
import type { Score } from '../../shared/accounts';
import { collection, loadouts } from '../src/profile/collection';
import { earnings } from '../src/profile/earnings';
import { checkIn, dayMs as day } from '../src/profile/attendance';

const dir = mkdtempSync(join(tmpdir(), 'lingxi-collection-'));
const configPath = join(dir, 'wrangler.json');
writeFileSync(
  configPath,
  JSON.stringify({
    name: 'collection-tests',
    compatibility_date: '2026-06-01',
    d1_databases: [{ binding: 'DB', database_name: 'test', database_id: 'local-only' }],
  }),
);
const mf = await getPlatformProxy<{ DB: D1Database }>({
  configPath,
  envFiles: [],
  persist: false,
  remoteBindings: false,
});
try {
  const db = mf.env.DB;
  const root = new URL('../migrations/', import.meta.url);
  for (const name of readdirSync(root).sort()) {
    if (!name.endsWith('.sql')) continue;
    if (name.startsWith('0025')) {
      await db.prepare("INSERT INTO players(name,salt,verifier,created) VALUES('older','-','-',1)").run();
      await db
        .prepare(
          `INSERT INTO profile_totals VALUES
    (1,0,'solo',2026,32,0,0,0,0,0,0,0,0,0),
    (1,1,'solo',2026,31,0,0,0,0,0,0,0,0,0)`,
        )
        .run();
      await db.prepare("INSERT INTO journeys VALUES(1,'legacy',1,0,0,0,0,0,0,0,0,20,5)").run();
    }
    const sql = unstable_splitSqlQuery(readFileSync(new URL(name, root), 'utf8'));
    await db.batch(sql.map((s) => db.prepare(s)));
  }
  await db.prepare("INSERT INTO players(name,salt,verifier,created) VALUES('new','-','-',1)").run();
  const t = Date.parse('2027-01-01T00:00:00+08:00');
  const page = async (cmd?: CollectionCommand, i = 0, id = 2) => {
    const result = await collection(db, id, t + i * day, cmd);
    if (typeof result === 'string') throw Error(result);
    return result;
  };
  const legacy = await page(undefined, 0, 1);
  assert.deepEqual(legacy.owned, [{ power: 0, skin: 4 }]);
  assert.deepEqual([legacy.coins, legacy.diamonds, legacy.tickets.length], [20, 5, 0]);
  await db.prepare('UPDATE profile_totals SET games=32 WHERE player=1 AND power=1').run();
  assert.deepEqual((await page(undefined, 0, 1)).owned, legacy.owned);
  await db.prepare('UPDATE profile_totals SET games=6000 WHERE player=1 AND power=1').run();
  assert.equal((await page({ op: 'equip', power: 1, skin: 4, trait: 2 }, 0, 1)).loadouts[1].skin, 4);
  assert.equal((await page()).tickets.length, 1);
  const trial = { op: 'trial', skin: 1, power: 3, ticket: 'welcome' } as const;
  assert.equal((await page(trial)).trials.length, 1);
  await assert.rejects(page(trial), /体验卡/);
  assert.equal((await page({ op: 'equip', power: 3, skin: 1, trait: 0 })).loadouts[3].skin, 1);
  assert.equal((await loadouts(db, 2, t + 7 * day))[3].skin, 0);
  await assert.rejects(page({ op: 'equip', power: 3, skin: 4, trait: 0 }), /尚未获得/);
  await assert.rejects(page({ op: 'buy', power: 3, skin: 4, currency: 'diamonds' }), /付款/);
  await db
    .prepare(
      "INSERT INTO collection_ledger(player,source,created,coins,diamonds,fragments) VALUES(2,'test',1,1888,1600,5)",
    )
    .run();
  const buy = { op: 'buy', skin: 1, power: 0, currency: 'coins' } as const;
  const purchases = await Promise.allSettled([page(buy), page(buy)]);
  assert.equal(purchases.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await page()).coins, 0);
  assert.equal((await page()).owned.length, 1);
  assert.equal((await page({ op: 'buy', skin: 3, power: 0, currency: 'diamonds' })).diamonds, 312);
  const shards = { op: 'fragments', power: 4, request: crypto.randomUUID() } as const;
  const redemptions = await Promise.allSettled([page(shards), page(shards)]);
  assert.equal(redemptions.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal((await page()).fragments, 0);
  assert.equal((await page()).trials.length, 2);
  await Promise.all([page({ op: 'sign' }), page({ op: 'sign' })]);
  assert.equal((await page()).coins, 5);
  for (let i = 1; i <= 4; i++) await checkIn(db, 2, t + i * day, false);
  assert.equal((await page({ op: 'sign' }, 6)).streak, 1);
  const streak = await page({ op: 'makeup' }, 6);
  assert.equal(streak.streak, 7);
  assert.equal(streak.coins, 100);
  assert.equal(streak.diamonds, 313);
  assert.deepEqual(streak.milestones, [7]);
  assert.equal(streak.fragments, 1);
  await assert.rejects(page({ op: 'makeup' }, 8), /补签/);
  const match = async (i: number, age = 6) => {
    const row: Score = {
      uuid: 'test' + i,
      played: t + day * age + i,
      power: 4,
      won: 1,
      kills: 1,
      mvp: 1,
      arena: 9,
      mode: 'gift',
      rank: 1,
      online: 1,
      assists: 0,
      damage: 600,
      deaths: 0,
    };
    await db.batch(earnings(db, 2, row, { gifts: 2, dodges: 0, reversals: 0, skin: 2 }));
    return (await db
      .prepare('SELECT * FROM journey_details WHERE player=2 AND uuid=?')
      .bind(row.uuid)
      .first())!;
  };
  const first = await match(1);
  assert.equal(first.payout, 25);
  assert.equal(first.carryOut, 30);
  assert.equal((await match(2)).carryIn, 30);
  assert.equal((await match(3, 7)).carryIn, 85);
  for (let i = 4; i < 10; i++) await match(i, 7);
  const capped = await match(10, 7);
  assert.equal(capped.dailyCoins, 100);
  assert.equal(capped.carryOut, 0);
  assert.equal(capped.payout, 0);
  for (let i = 7; i < 60; i++) await checkIn(db, 2, t + i * day, false);
  const sixty = await page(undefined, 59);
  assert.equal(sixty.streak, 60);
  assert.equal(sixty.diamonds, 329);
  assert.equal(sixty.tickets[0].days, 3);
  assert.deepEqual(sixty.milestones, [7, 14, 21, 30, 60]);
  await db.prepare("INSERT INTO mode_seasons VALUES(2,'2026 · S4','city',300,500,20)").run();
  assert.equal((await page(undefined, 59)).diamonds, 339);
  assert.equal((await page(undefined, 59)).diamonds, 339);
  console.log('Collection migration, ownership, sign-in, trial, purchase and payouts OK');
} finally {
  await mf.dispose();
  rmSync(dir, { recursive: true, force: true });
}
