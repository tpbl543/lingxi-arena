import type { D1Database } from '@cloudflare/workers-types';
import { messageLimits } from '../../../shared/accounts';
import { fail, json } from '../profile/auth';
import { query } from '../profile/sql';

const positive = (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';

export async function replyToSuggestion(db: D1Database, input: { id?: unknown; body?: unknown }) {
  if (!positive(input.id)) return fail('无效的建议编号');
  const body = text(input.body);
  if (!body || body.length > messageLimits.body) return fail('请填写 1–1200 字的回复');
  const created = Date.now();
  // Derive the recipient from the suggestion in the same write. Suggestions
  // entered by administrators have no player and cannot receive a reply.
  const saved = await query(
    db,
    `INSERT INTO personal_notifications(player,suggestion,title,body,created)
      SELECT player,id,'建议回复 · ' || title,?,? FROM suggestions
      WHERE id=? AND player IS NOT NULL`,
    body, created, input.id,
  ).run();
  return saved.meta.changes
    ? json({ ok: true, reply: { body, created, author: 'admin' } })
    : fail('找不到可回复的玩家建议', 404);
}

export async function sendNotifications(
  db: D1Database,
  input: { ids?: unknown; title?: unknown; body?: unknown },
) {
  const { ids } = input;
  const title = text(input.title), body = text(input.body);
  if (
    !Array.isArray(ids) || !ids.length || ids.length > messageLimits.recipients ||
    !ids.every(positive) || new Set(ids).size !== ids.length
  )
    return fail('请选择 1–200 个不同的账号');
  if (!title || title.length > messageLimits.title || !body || body.length > messageLimits.body)
    return fail('请填写 1–80 字的标题和 1–1200 字的正文');

  // A missing account cancels the whole batch. json_each keeps the bound
  // parameter count independent of the number of recipients.
  const sent = await query(
    db,
    `WITH targets AS (SELECT value AS player FROM json_each(?))
     INSERT INTO personal_notifications(player,title,body,created)
     SELECT player,?,?,? FROM targets WHERE NOT EXISTS (
       SELECT 1 FROM targets t LEFT JOIN players p ON p.id=t.player WHERE p.id IS NULL
     )`,
    JSON.stringify(ids), title, body, Date.now(),
  ).run();
  return sent.meta.changes
    ? json({ ok: true, count: sent.meta.changes })
    : fail('存在找不到的账号，本次未发送', 404);
}
