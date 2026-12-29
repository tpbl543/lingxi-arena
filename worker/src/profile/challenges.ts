import type { D1Database } from '@cloudflare/workers-types';
import { festivalPending, phase } from '../../../shared/festival';
import type { Challenge, EventProgress } from '../../../shared/rewards';
import { progress } from './festival';
import { many, query } from './sql';

export async function claimChallenge(db: D1Database, player: number, now: number, id: number) {
  if (!Number.isSafeInteger(id) || id < 1) return '请选择有效的挑战';
  // Only the first transition issues a reward. A paused event still honours reservations.
  const [, receipt] = await db.batch([
    query(db, `UPDATE reward_progress SET claimed=?1
      WHERE event=?2 AND player=?3 AND reserved=1 AND claimed IS NULL AND EXISTS
      (SELECT 1 FROM reward_events e WHERE e.id=?2 AND ?1>=e.starts AND ?1<e.deadline)`, now, id, player),
    query(db, 'SELECT id FROM reward_receipts WHERE player=? AND source=?', player, 'event/' + id),
  ]);
  if (!receipt.results.length) return '未满足条件或已超过领取时间';
}

type Progress = Omit<EventProgress, keyof Challenge> & { config: string };

export async function challengeList(db: D1Database, player: number, now: number) {
  const rows = await many<Progress & { starts: number }>(db, `
    SELECT e.id,e.starts,e.config,e.paused,
      e.stock-(SELECT count(*) FROM reward_progress WHERE event=e.id AND reserved=1) remaining,
      coalesce(p.played,0) played,coalesce(p.won,0) won,coalesce(p.delivered,0) delivered,
      coalesce(p.reserved,0) reserved,p.claimed
    FROM reward_events e LEFT JOIN reward_progress p ON p.event=e.id AND p.player=?1
    WHERE e.deadline>?2 AND (e.ends>?2 OR p.reserved=1)
      AND (e.audience='[]' OR EXISTS(SELECT 1 FROM json_each(e.audience) WHERE value=?1))
    ORDER BY e.deadline,e.id`, player, now);
  const events: EventProgress[] = [];
  let nextEvent: number | undefined;
  for (const { starts, config, ...state } of rows) {
    if (starts > now) nextEvent = Math.min(nextEvent ?? starts, starts);
    else events.push({ ...(JSON.parse(config) as Challenge), ...state });
  }
  return { events, nextEvent };
}

export async function seasonalTasks(db: D1Database, player: number, now: number) {
  return !!phase(now) && festivalPending(await progress(db, player), now);
}
