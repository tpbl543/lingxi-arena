import type { D1Database, D1Result } from '@cloudflare/workers-types';
import {
  suggestionCategories, messageLimits, type FollowUp,
  type InboxItem,
  type NotificationPage,
  type PersonalNotice,
  type Suggestion,
  type SuggestionPage,
  type SuggestionReply,
  type SuggestionStatus,
} from '../../../shared/accounts';
import { describePrize, type Receipt } from '../../../shared/rewards';
import { supportsMap } from '../../../shared/maps';
import { isMode } from '../../../shared/modes';
import { fail, json } from './auth';
import { many, query } from './sql';
import { receiptCrystals, receiptSources } from './receipt';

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

export async function addFollowUp(db: D1Database, player: number, input: FollowUp, time: number) {
  const { id, request } = input;
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  if (!Number.isSafeInteger(id) || id < 1 || !body || body.length > messageLimits.body || body.includes('\0') ||
    typeof request !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(request))
    return fail('请填写 1–1200 字的补充内容。');
  const saved = await query(db,
    `INSERT INTO suggestion_followups(suggestion,player,request,body,created)
     SELECT id,player,?,?,? FROM suggestions WHERE id=? AND player=?
     ON CONFLICT(player,request) DO NOTHING`, request, body, time, id, player).run();
  if (!saved.meta.changes && !await query(db,
    'SELECT 1 FROM suggestion_followups WHERE player=? AND request=? AND suggestion=? AND body=?',
    player, request, id, body).first()) return fail('找不到可补充的建议，请刷新后重试。', 404);
  return json({ ok: true, id });
}

type SuggestionQuery = {
  limit: number;
  before?: number;
  order?: 'asc' | 'desc';
  updated?: number;
  statuses?: SuggestionStatus[];
  awaiting?: boolean;
  player?: number;
  id?: number;
};

export async function readSuggestions(db: D1Database, { limit, before, order, updated, statuses, awaiting, player, id }: SuggestionQuery) {
  // A timestamp and id form a stable cursor even when several rows change in
  // one millisecond. Never-changed rows follow all dated rows in either order.
  const direction = order === 'asc' ? 'ASC' : 'DESC';
  const after = order === 'asc' ? '>' : '<';
  const sort = order ? `s.status_updated ${direction} NULLS LAST, s.id ${direction}` : 's.id DESC';
  let cursor = 's.id < ?';
  const args = [before || Number.MAX_SAFE_INTEGER];
  if (order && before) {
    if (updated) {
      cursor = `((s.status_updated, s.id) ${after} (?, ?) OR s.status_updated IS NULL)`;
      args.unshift(updated);
    } else cursor = `s.status_updated IS NULL AND s.id ${after} ?`;
  }
  // Limit by suggestion, not reply count. The indexed subquery keeps each
  // conversation together and does not require per-row requests to D1.
  const rows = await many<InboxItem & { statusUpdated?: number | null; repliesJson: string }>(
    db,
    `SELECT s.id,s.player,coalesce(p.name,'管理员') AS name,s.category,s.title,s.content,
      s.mode,s.arena,s.created,s.status,
      ${player === undefined ? 's.status_updated AS statusUpdated,' : ''}
      (SELECT json_group_array(json_object('body',body,'created',created,'author',author)) FROM (
        SELECT body,created,'admin' author,id FROM personal_notifications
        WHERE suggestion=s.id AND player=s.player
        UNION ALL
        SELECT body,created,'player' author,id FROM suggestion_followups
        WHERE suggestion=s.id AND player=s.player
        ORDER BY created,author,id
      )) AS repliesJson
     FROM suggestions s LEFT JOIN players p ON p.id=s.player
     WHERE ${cursor} ${statuses?.length ? 'AND s.status IN (SELECT value FROM json_each(?))' : ''}
       ${awaiting ? `AND (SELECT max(created) FROM suggestion_followups WHERE suggestion=s.id)
         >= coalesce((SELECT max(created) FROM personal_notifications WHERE suggestion=s.id),0)` : ''} ${player !== undefined ? 'AND s.player=?' : ''} ${id ? 'AND s.id=?' : ''}
     ORDER BY ${sort} LIMIT ?`,
    ...args,
    ...(statuses?.length ? [JSON.stringify(statuses)] : []),
    ...(player !== undefined ? [player] : []),
    ...(id ? [id] : []),
    limit,
  );
  return rows.map(({ repliesJson, ...row }) => ({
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

type StoredNotice = Omit<PersonalNotice, 'read' | 'suggestionId'> & {
  opened: number; suggestion: number | null; prize: string | null;
};
function receiptBody(reason: string, prize: string | null) {
  if (!prize) return reason;
  const receipt: Omit<Receipt, 'id' | 'reason' | 'created'> = JSON.parse(prize);
  const amounts = [reason, describePrize(receipt, !!receipt.badge) + ' 已到账'];
  if (receipt.coins && receipt.coinsAfter != null)
    amounts.push('金币余额　' + (receipt.coinsAfter - receipt.coins) + ' → ' + receipt.coinsAfter);
  if (receipt.diamonds && receipt.diamondsAfter != null)
    amounts.push('钻石余额　' + (receipt.diamondsAfter - receipt.diamonds) + ' → ' + receipt.diamondsAfter);
  if (receipt.days) amounts.push('在「角色成长」中使用体验卡后开始计时。');
  if (receipt.badge) amounts.push('已拥有同款皮肤，已转为纪念徽章。');
  return amounts.join('\n');
}

export async function notifications(db: D1Database, player: number, cursor: number) {
  // Read the page and the total unread count from the same D1 transaction.
  const [page, total] = await db.batch([
    query(
      db,
      `SELECT n.id,n.title,n.body,n.created,n.opened,n.suggestion,
         CASE WHEN r.id IS NOT NULL THEN json_object(
           'coins',r.coins,'diamonds',r.diamonds,'fragments',r.fragments,'power',r.power,
           'skin',r.skin,'days',r.days,'badge',r.badge,'crystals',${receiptCrystals},
           'coinsAfter',r.coins_after,'diamondsAfter',r.diamonds_after) END AS prize
       FROM personal_notifications n LEFT JOIN reward_receipts r ON r.id=n.reward AND r.player=n.player
       ${receiptSources}
       WHERE n.player=? AND n.id<? ORDER BY n.id DESC LIMIT ?`,
      player, cursor || Number.MAX_SAFE_INTEGER, pageSize + 1,
    ),
    unreadQuery(db, player),
  ]) as [D1Result<StoredNotice>, D1Result<{ unread: number }>];
  return json({
    notifications: page.results.slice(0, pageSize).map(({ opened, suggestion, prize, ...row }) => ({
      ...row, body: receiptBody(row.body, prize), read: !!opened, suggestionId: suggestion ?? undefined,
    })),
    more: page.results.length > pageSize,
    unread: total.results[0].unread,
  } satisfies NotificationPage);
}

export async function readThrough(db: D1Database, player: number, through: number) {
  if (!Number.isSafeInteger(through) || through < 1) return fail('无效的通知编号');
  // The first row of page one bounds all older pages and excludes newly arrived mail.
  const [, total] = await db.batch<{ unread: number }>([
    query(db, 'UPDATE personal_notifications SET opened=1 WHERE player=? AND opened=0 AND id<=?', player, through),
    unreadQuery(db, player),
  ]);
  return json({ ok: true, unread: total.results[0].unread });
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
