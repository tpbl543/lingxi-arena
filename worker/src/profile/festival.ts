import type { D1Database } from '@cloudflare/workers-types';
import {
  closing,
  crystals,
  opening,
  plain,
  second,
  shop,
  unlocked,
  type FestivalPage,
  type Look,
  type Slot,
  type Stats,
  type Wallet,
} from '../../../shared/festival';
import { query, many } from './sql';
import { receiptCrystals, receiptSources } from './receipt';

export async function costume(db: D1Database, id: number) {
  return (await query(db, 'SELECT frame,ink,title FROM costumes WHERE player=?', id).first<Look>()) ?? plain();
}
export async function progress(db: D1Database, id: number) {
  const [stats, pairs] = await db.batch<Partial<Stats>>([
    query(
      db,
      `WITH extra AS (
        SELECT count(uuid) snow,total(gifts) gifts,count(uuid) FILTER (WHERE played>=?1) newYear
        FROM festival_deliveries WHERE player=?2 AND played>=?3 AND played<?4
      )
      SELECT count(*) games,total(won) wins,total(kills) kills,total(mvp) mvp,
      total(snow)+(SELECT snow FROM extra) snow,total(gifts)+(SELECT gifts FROM extra) gifts,
      total(dodges) dodges,total(reversals) reversals,count(DISTINCT power) roles,
      count(DISTINCT (played+28800000)/86400000) days,
      total(snow AND played>=?1)+(SELECT newYear FROM extra) newYear,
      (SELECT total(${receiptCrystals}) FROM reward_receipts r ${receiptSources} WHERE r.player=?2) grantedCrystals
      FROM journeys WHERE player=?2 AND played>=?3 AND played<?4`,
      second,
      id,
      opening,
      closing,
    ),
    query(
      db,
      `SELECT total(n) duels,coalesce(max(n),0) repeat FROM (
      SELECT count(*) n FROM duels d CROSS JOIN journeys j ON j.uuid=d.uuid AND j.player=?
      WHERE (a=? OR b=?) AND d.played>=? AND d.played<? GROUP BY a,b)`,
      id,
      id,
      id,
      opening,
      closing,
    ),
  ]);
  return { ...stats.results[0], ...pairs.results[0] } as Stats;
}
export const funds = `SELECT total(coins) coins, total(diamonds) diamonds FROM (
  SELECT coins, diamonds FROM journeys WHERE player=?
  UNION ALL SELECT coins, diamonds FROM wallet_grants WHERE player=?
  UNION ALL SELECT coins, diamonds FROM collection_ledger WHERE player=?
  UNION ALL SELECT -coins, -diamonds FROM purchases WHERE player=?
)`;
export async function balance(db: D1Database, id: number) {
  return (await query(db, funds, id, id, id, id).first<Pick<Wallet, 'coins' | 'diamonds'>>())!;
}
export async function festival(db: D1Database, id: number, now: number): Promise<FestivalPage> {
  const [stats, look, wallet, owned, milestones, year, power, peak, rival] = await Promise.all([
    progress(db, id),
    costume(db, id),
    balance(db, id),
    many<{ item: number }>(db, 'SELECT item FROM purchases WHERE player=?', id),
    many<{ days: number }>(db,
      "SELECT CAST(substr(source,11) AS INTEGER) days FROM collection_ledger WHERE player=? AND source GLOB 'milestone:*'",
      id,
    ),
    query(
      db,
      `SELECT total(games) games,total(kills) kills,total(mvp) mvp
      FROM profile_totals WHERE player=? AND year=2026`,
      id,
    ).first<{ games: number; kills: number; mvp: number }>(),
    query(
      db,
      `SELECT power FROM profile_totals WHERE player=? AND year=2026
      GROUP BY power ORDER BY sum(games) DESC,power LIMIT 1`,
      id,
    ).first<number>('power'),
    query(
      db,
      "SELECT coalesce(max(peak),0) n FROM mode_seasons WHERE player=? AND season LIKE '2026%'",
      id,
    ).first<number>('n'),
    query(
      db,
      `SELECT p.name rival,r.wins,r.losses FROM (
        SELECT b opponent,games,a_wins wins,b_wins losses FROM rival_year WHERE a=? AND year=2026 UNION ALL
        SELECT a opponent,games,b_wins wins,a_wins losses FROM rival_year WHERE b=? AND year=2026
      ) r JOIN players p ON p.id=r.opponent AND p.disabled=0 ORDER BY r.games DESC,p.id LIMIT 1`,
      id,
      id,
    ).first<{ rival: string; wins: number; losses: number }>(),
  ]);
  return {
    now,
    look,
    points: crystals(stats),
    stats,
    ...wallet,
    owned: owned.map((i) => i.item),
    milestones: milestones.map(m => m.days),
    year: { ...year!, power: power ?? undefined, peak: peak!, wins: 0, losses: 0, ...rival },
  };
}
export async function wardrobe(db: D1Database, id: number, now: number, item?: number, look?: Look) {
  if (item !== undefined) {
    if (!Number.isInteger(item) || !shop[item]) return '商品不存在';
    const [, , coins, diamonds] = shop[item];
    // Read the ledger and debit in the same statement, including concurrent purchases.
    const saved = await query(
      db,
      `INSERT OR IGNORE INTO purchases SELECT ?,?,?,?,? FROM (${funds})
        WHERE coins>=? AND diamonds>=?`,
      id,
      item,
      now,
      coins,
      diamonds,
      id,
      id,
      id,
      id,
      coins,
      diamonds,
    ).run();
    if (!saved.meta.changes) {
      return (await query(db, 'SELECT 1 FROM purchases WHERE player=? AND item=?', id, item).first())
        ? '已拥有该外观'
        : '金币或钻石不足';
    }
    return festival(db, id, now);
  }
  const page = await festival(db, id, now);
  if (
    !look ||
    !(['frame', 'ink', 'title'] as Slot[]).every((k) => Number.isInteger(look[k]) && unlocked(page, k, look[k]))
  )
    return '请先解锁外观';
  await query(
    db,
    'INSERT OR REPLACE INTO costumes VALUES(?,?,?,?)',
    id,
    look.frame,
    look.ink,
    look.title,
  ).run();
  page.look = { frame: look.frame, ink: look.ink, title: look.title };
  return page;
}
