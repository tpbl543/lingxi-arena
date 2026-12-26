import type { D1Database } from '@cloudflare/workers-types';
import type { Challenge, EventProgress, MailPage, Receipt } from '../../shared/rewards';
import { fail, json, within } from './profile/auth';
import { query } from './profile/sql';

export const receiptFields = `m.id,m.created,m.reason,m.coins,m.diamonds,m.fragments,m.power,m.skin,
  m.days,m.badge,m.coins_after coinsAfter,m.diamonds_after diamondsAfter`;
type Progress = Omit<EventProgress, keyof Challenge> & { config: string };

export async function rewardRequest(
  db: D1Database, player: number, now: number, action: 'mail' | 'claimChallenge', id?: number, cursor?: number,
) {
  if (id !== undefined && !within(id, Number.MAX_SAFE_INTEGER)) return fail('请检查编号');
  if (action === 'claimChallenge') {
    if (!id) return fail('请先选择活动');
    // Only this null -> timestamp transition pays. A frozen reservation
    // remains claimable even if the operator has paused new progress.
    const [, receipt] = await db.batch([
      query(db, `UPDATE reward_progress SET claimed=?1
        WHERE event=?2 AND player=?3 AND reserved=1 AND claimed IS NULL AND EXISTS
        (SELECT 1 FROM reward_events e WHERE e.id=?2 AND ?1>=e.starts AND ?1<e.deadline)`, now, id, player),
      query(db, 'SELECT id FROM reward_mail WHERE player=? AND source=?', player, 'event/' + id),
    ]);
    if (!receipt.results.length) return fail('未满足条件或已超过领取时间', 409);
  } else if (id) {
    await query(db, `INSERT INTO reward_read(player,through)
      SELECT player,id FROM reward_mail WHERE player=? AND id=?
      ON CONFLICT(player) DO UPDATE SET through=excluded.through WHERE through<excluded.through`,
      player, id).run();
  }
  const [messages, count, events] = await db.batch([
    query(db, `SELECT ${receiptFields} FROM reward_mail m WHERE m.player=? AND m.id<? ORDER BY m.id DESC LIMIT 21`,
      player, cursor || Number.MAX_SAFE_INTEGER),
    query(db, `SELECT count(*) n FROM reward_mail WHERE player=?1
      AND id>coalesce((SELECT through FROM reward_read WHERE player=?1),0)`, player),
    query(db, `SELECT e.id,e.config,e.paused,
      e.stock-(SELECT count(*) FROM reward_progress WHERE event=e.id AND reserved=1) remaining,
      coalesce(p.played,0) played,coalesce(p.won,0) won,coalesce(p.delivered,0) delivered,
      coalesce(p.reserved,0) reserved,p.claimed
      FROM reward_events e LEFT JOIN reward_progress p ON p.event=e.id AND p.player=?1
      WHERE e.starts<=?2 AND e.deadline>?2 AND (e.ends>?2 OR p.reserved=1)
      AND (e.audience='[]' OR EXISTS(SELECT 1 FROM json_each(e.audience) WHERE value=?1))
      ORDER BY e.deadline,e.id`, player, now),
  ]);
  return json({
    now, messages: (messages.results as Receipt[]).slice(0, 20),
    unread: (count.results[0] as { n: number }).n, more: messages.results.length > 20,
    events: (events.results as Progress[]).map(({ config, ...progress }) =>
      ({ ...(JSON.parse(config) as Challenge), ...progress })),
  } satisfies MailPage);
}
