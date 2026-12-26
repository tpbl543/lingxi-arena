import type { D1Database, D1Result } from '@cloudflare/workers-types';
import {
  suggestionCategories,
  type InboxItem,
  type NotificationPage,
  type PersonalNotice,
  type Suggestion,
  type SuggestionPage,
  type SuggestionReply,
  type SuggestionStatus,
} from '../../../shared/accounts';
import { supportsMap } from '../../../shared/maps';
import { isMode } from '../../../shared/modes';
import { fail, json } from './auth';
import { many, query } from './sql';

const pageSize = 20;

export function validSuggestion(s: Suggestion | undefined): s is Suggestion {
  return (
    !!s &&
    suggestionCategories.some((category) => category === s.category) &&
    typeof s.title === 'string' &&
    s.title.trim().length >= 2 &&
    s.title.trim().length <= 60 &&
    typeof s.content === 'string' &&
    s.content.trim().length >= 5 &&
    s.content.trim().length <= 1200 &&
    (s.mode === 'lobby' ? s.arena === -1 : isMode(s.mode) && supportsMap(s.mode, s.arena))
  );
}

type SuggestionQuery = {
  limit: number;
  before?: number;
  status?: SuggestionStatus;
  player?: number;
  id?: number;
};

export async function readSuggestions(db: D1Database, { limit, before, status, player, id }: SuggestionQuery) {
  // Limit by suggestion, not reply count. The indexed subquery keeps each
  // conversation together and does not require per-row requests to D1.
  const rows = await many<InboxItem & { repliesJson: string }>(
    db,
    `SELECT s.id,s.player,coalesce(p.name,'管理员') AS name,s.category,s.title,s.content,
      s.mode,s.arena,s.created,s.status,
      (SELECT json_group_array(json_object('body',body,'created',created)) FROM (
        SELECT body,created FROM personal_notifications
        WHERE suggestion=s.id AND player=s.player ORDER BY id
      )) AS repliesJson
     FROM suggestions s LEFT JOIN players p ON p.id=s.player
     WHERE s.id<? ${status ? 'AND s.status=?' : ''} ${player !== undefined ? 'AND s.player=?' : ''} ${id ? 'AND s.id=?' : ''}
     ORDER BY s.id DESC LIMIT ?`,
    before || Number.MAX_SAFE_INTEGER,
    ...(status ? [status] : []),
    ...(player !== undefined ? [player] : []),
    ...(id ? [id] : []),
    limit,
  );
  return rows.map(({ repliesJson, ...row }): InboxItem => ({
    ...row,
    replies: JSON.parse(repliesJson) as SuggestionReply[],
  }));
}

export async function mySuggestions(db: D1Database, player: number, cursor: number, id?: number) {
  if (id !== undefined && (!Number.isSafeInteger(id) || id < 1)) return fail('无效的建议编号');
  const rows = await readSuggestions(db, { player, id, before: cursor, limit: pageSize + 1 });
  return json({ suggestions: rows.slice(0, pageSize), more: rows.length > pageSize } satisfies SuggestionPage);
}

const unreadQuery = (db: D1Database, player: number) =>
  query(db, 'SELECT count(*) AS unread FROM personal_notifications WHERE player=? AND opened=0', player);

export async function unreadNotifications(db: D1Database, player: number) {
  return (await unreadQuery(db, player).first<number>('unread')) ?? 0;
}

type StoredNotice = Omit<PersonalNotice, 'read' | 'suggestionId'> & { opened: number; suggestion: number | null };

export async function notifications(db: D1Database, player: number, cursor: number) {
  // Read the page and the total unread count from the same D1 transaction.
  const [page, total] = await db.batch([
    query(
      db,
      `SELECT id,title,body,created,opened,suggestion FROM personal_notifications
       WHERE player=? AND id<? ORDER BY id DESC LIMIT ?`,
      player, cursor || Number.MAX_SAFE_INTEGER, pageSize + 1,
    ),
    unreadQuery(db, player),
  ]) as [D1Result<StoredNotice>, D1Result<{ unread: number }>];
  return json({
    notifications: page.results.slice(0, pageSize).map(({ opened, suggestion, ...row }) => ({
      ...row, read: !!opened, suggestionId: suggestion ?? undefined,
    })),
    more: page.results.length > pageSize,
    unread: total.results[0].unread,
  } satisfies NotificationPage);
}

export async function readNotification(db: D1Database, player: number, id?: number) {
  if (!id || !Number.isSafeInteger(id) || id < 1) return fail('无效的通知编号');
  const saved = await query(
    db,
    'UPDATE personal_notifications SET opened=1 WHERE player=? AND id=? AND opened=0',
    player, id,
  ).run();
  if (!saved.meta.changes &&
      !(await query(db, 'SELECT 1 FROM personal_notifications WHERE player=? AND id=?', player, id).first()))
    return fail('找不到通知', 404);
  return json({ ok: true });
}
