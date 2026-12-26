import type { D1Database } from '@cloudflare/workers-types';
import { digest, sessionTtl as ttl, type Player } from './auth';
import { query } from './sql';
import type { ActivityChange } from '../../../shared/game-activity';
import { readActivity } from './game-activity';

const today = (now: number) => Math.floor((now + 28800000) / 86400000);
export async function recordActivity(db: D1Database, player: Player, now: number) {
  const day = today(now);
  if (player.last_active_day !== null && player.last_active_day >= day) return;
  await query(
    db,
    `UPDATE players SET last_active_day=? WHERE id=?
    AND (last_active_day IS NULL OR last_active_day<?)`,
    day,
    player.id,
    day,
  ).run();
}

// Only a login can raise the online count. The first pulse in a new hour
// carries over live sessions, without recounting every session on each pulse.
function peak(db: D1Database, now: number, pulseHash?: string) {
  const hour = Math.floor(now / 3600000);
  return query(
    db,
    `INSERT INTO hourly_online(hour,peak)
    SELECT ?, (SELECT count(DISTINCT player) FROM sessions WHERE seen>?)
    WHERE ${pulseHash ? 'NOT EXISTS(SELECT 1 FROM hourly_online WHERE hour=?) AND EXISTS(SELECT 1 FROM sessions WHERE hash=? AND seen>?)' : '1'}
    ON CONFLICT(hour) DO UPDATE SET peak=excluded.peak WHERE peak<excluded.peak`,
    hour,
    now - ttl,
    ...(pulseHash ? [hour, pulseHash, now - ttl] : []),
  );
}
export async function login(db: D1Database, p: Player, now: number) {
  const token = crypto.randomUUID();
  const [, , added] = await db.batch([
    query(db, 'DELETE FROM sessions WHERE seen<=?', now - ttl),
    // Preserve the duration baseline while another tab is connected.
    query(
      db,
      `UPDATE players SET last_login=?,last_active_day=max(coalesce(last_active_day,0),?),
      online_until=CASE WHEN EXISTS(SELECT 1 FROM sessions WHERE player=players.id)
        THEN coalesce(online_until,?) ELSE ? END
      WHERE id=? AND verifier=? AND disabled=0`,
      now,
      today(now),
      now,
      now,
      p.id,
      p.verifier,
    ),
    query(
      db,
      `INSERT INTO sessions(hash,player,seen) SELECT ?,id,? FROM players
      WHERE id=? AND verifier=? AND disabled=0`,
      await digest(token),
      now,
      p.id,
      p.verifier,
    ),
    peak(db, now),
  ]);
  return added.meta.changes ? token : undefined;
}
export async function pulse(db: D1Database, token: unknown, leave: boolean, change?: ActivityChange) {
  if (typeof token !== 'string' || token.length !== 36) return { ok: false };
  // Return only this session's count. Use the partial index and the existing
  // renewal query so notifications do not require another network request.
  const unread = '(SELECT count(*) FROM personal_notifications n WHERE n.player=sessions.player AND n.opened=0) AS unread';
  const hash = await digest(token),
    now = Date.now(),
    cutoff = now - ttl;
  // Account for elapsed time once across tabs. A tab logging out never refreshes
  // the lifetime of any other token. Ignore duplicate pulses within 15 seconds.
  const due = leave ? Number.MAX_SAFE_INTEGER : now - 15000;
  const update = !leave && readActivity(change);
  const [, seen] = await db.batch<{ unread: number }>([
    query(
      db,
      `UPDATE players SET online_ms=online_ms+max(0,?-coalesce(online_until,?)), online_until=?,
      last_active_day=max(coalesce(last_active_day,0),?)
      WHERE id=(SELECT player FROM sessions WHERE hash=? AND seen>? AND seen<=?)
      AND (online_until IS NULL OR online_until<?)`,
      now,
      now,
      now,
      today(now),
      hash,
      cutoff,
      due,
      now,
    ),
    leave
      ? query(db, 'DELETE FROM sessions WHERE hash=? AND seen>?', hash, cutoff)
      : update
        ? query(
            db,
            `UPDATE sessions SET seen=CASE WHEN seen<=?1 THEN ?2 ELSE seen END,
              activity=CASE WHEN activity_revision<?3 THEN ?4 ELSE activity END,
              activity_power=CASE WHEN activity_revision<?3 THEN ?5 ELSE activity_power END,
              activity_revision=max(activity_revision,?3)
            WHERE hash=?6 AND seen>?7 AND (seen<=?1 OR activity_revision<?3) RETURNING ${unread}`,
            due, now, update.revision, update.activity, update.power, hash, cutoff,
          )
        : query(db, `UPDATE sessions SET seen=? WHERE hash=? AND seen>? AND seen<=? RETURNING ${unread}`, now, hash, cutoff, due),
    ...(leave ? [] : [peak(db, now, hash)]),
  ]);
  if (leave) return { ok: !!seen.meta.changes };
  const row = seen.results[0] ?? await query(db,
    `SELECT ${unread} FROM sessions WHERE hash=? AND seen>?`, hash, cutoff).first<{ unread: number }>();
  return row ? { ok: true, unreadNotifications: row.unread } : { ok: false };
}
