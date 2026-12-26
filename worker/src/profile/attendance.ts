import type { D1Database } from '@cloudflare/workers-types';
import { dailyGold, signMilestones } from '../../../shared/collection';
import { query } from './sql';

export const dayMs = 86_400_000;
export const offset = 28_800_000;
export const chinaDay = (time: number) => Math.floor((time + offset) / dayMs);
export const chinaMonth = (time: number) => {
  const date = new Date(time + offset);
  return date.getUTCFullYear() * 12 + date.getUTCMonth();
};
const signGold =
  'CASE (streak-1)%7 ' + dailyGold.map((value, i) => 'WHEN ' + i + ' THEN ' + value).join(' ') + ' END';
const milestoneRows = signMilestones
  .map(([days, , diamonds, fragments]) => '(' + [days, diamonds, fragments].join(',') + ')')
  .join(',');

// The whole batch runs on the D1 primary. The (player,day) and (player,makeup)
// keys arbitrate simultaneous requests from two devices without a prior read.
export async function checkIn(db: D1Database, id: number, now: number, makeup: boolean) {
  const today = chinaDay(now);
  const day = today - Number(makeup);
  const month = makeup ? chinaMonth(now) : null;
  const first = query(
    db,
    `INSERT OR IGNORE INTO sign_days(player,day,streak,signed,makeup)
    SELECT ?1,?2,1+coalesce((SELECT streak FROM sign_days WHERE player=?1 AND day=?2-1),0),?3,?4
    FROM players WHERE id=?1 AND created<?5`,
    id,
    day,
    now,
    month,
    (day + 1) * dayMs - offset,
  );
  const batch = [first];
  if (makeup) {
    // Today's previous payout was the minimum (5 gold). Merge the streak and
    // journal just the difference, leaving the original receipt intact.
    batch.push(
      query(
        db,
        `UPDATE sign_days SET streak=1+(SELECT streak FROM sign_days WHERE player=?1 AND day=?2-1)
        WHERE player=?1 AND day=?2 AND streak=1
        AND EXISTS(SELECT 1 FROM sign_days WHERE player=?1 AND day=?2-1 AND makeup=?3)`,
        id,
        today,
        month,
      ),
      query(
        db,
        `INSERT OR IGNORE INTO collection_ledger(player,source,created,coins,diamonds)
        SELECT player,'merge:'||day,?3,${signGold}-${dailyGold[0]},streak%7=0 FROM sign_days
        WHERE player=?1 AND day=?2 AND streak>1
        AND EXISTS(SELECT 1 FROM sign_days WHERE player=?1 AND day=?2-1 AND makeup=?4)
        AND EXISTS(SELECT 1 FROM collection_ledger WHERE player=?1 AND source='sign:'||CAST(?2 AS INTEGER) AND coins=${dailyGold[0]} AND diamonds=0)`,
        id,
        today,
        now,
        month,
      ),
    );
  }
  batch.push(
    query(
      db,
      `INSERT OR IGNORE INTO collection_ledger(player,source,created,coins,diamonds)
      SELECT player,'sign:'||day,?3,${signGold},streak%7=0
      FROM sign_days WHERE player=?1 AND day=?2`,
      id,
      day,
      now,
    ),
    query(
      db,
      `WITH milestones(days,gems,shards) AS (VALUES ${milestoneRows})
      INSERT OR IGNORE INTO collection_ledger(player,source,created,diamonds,fragments)
      SELECT ?1,'milestone:'||days,?2,gems,shards FROM milestones
      WHERE days<=(SELECT max(streak) FROM sign_days WHERE player=?1 AND day BETWEEN ?3-1 AND ?3)`,
      id,
      now,
      today,
    ),
    query(
      db,
      `INSERT OR IGNORE INTO skin_tickets(player,source,skin,days)
      SELECT player,source,2,3 FROM collection_ledger WHERE player=? AND source='milestone:60'`,
      id,
    ),
  );
  const [result] = await db.batch(batch);
  if (makeup && !result.meta.changes) return '昨天已签到、注册前的日期或本月补签已用完';
}

export function attendance(db: D1Database, id: number, now: number) {
  const today = chinaDay(now);
  return query(
    db,
    `SELECT
    EXISTS(SELECT 1 FROM sign_days WHERE player=?1 AND day=?2) signed,
    coalesce((SELECT streak FROM sign_days WHERE player=?1 AND day>=?2-1 AND day<=?2 ORDER BY day DESC LIMIT 1),0) streak,
    (created<?3 AND NOT EXISTS(SELECT 1 FROM sign_days WHERE player=?1 AND (day=?2-1 OR makeup=?4))) canMakeup,
    min(100,coalesce((SELECT sum(coins) FROM journeys WHERE player=?1 AND played>=?3 AND played<?5),0)) dailyCoins
    FROM players WHERE id=?1`,
    id,
    today,
    today * dayMs - offset,
    chinaMonth(now),
    (today + 1) * dayMs - offset,
  ).first<{ signed: number; streak: number; canMakeup: number; dailyCoins: number }>();
}

export function seasonAt(time: number) {
  const date = new Date(time + offset);
  return date.getUTCFullYear() + ' · S' + (1 + Math.floor(date.getUTCMonth() / 3));
}
