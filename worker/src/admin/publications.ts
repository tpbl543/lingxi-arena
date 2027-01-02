import { voteCounts, voteLog } from '../polls';
import { query } from '../profile/sql';
import type { D1Database } from '@cloudflare/workers-types';
import { encodeArticle, isKind, type Article } from '../../../shared/publications';
import { fail, json } from '../profile/auth';

const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const indexEntry = (row: Record<string, unknown>) => ({
  ...row,
  visible: !!row.visible,
  priority: row.priority ?? undefined,
  action: row.action ?? undefined,
});

// Swap only adjacent positions. A concurrent move cannot duplicate a position.
async function move(db: D1Database, id: number, neighbor: number, direction: string) {
  if (!positive(id) || !positive(neighbor) || (direction !== 'up' && direction !== 'down')) return fail('无效的通知顺序');
  const link = direction === 'up' ? 'lag' : 'lead';
  const result = await query(db, `WITH positions AS MATERIALIZED (
      SELECT p.id, coalesce(n.position,p.id) pos FROM publications p
      LEFT JOIN notice_positions n ON n.publication=p.id WHERE p.kind='notice'
    ), adjacent AS (
      SELECT id, pos, ${link}(id) OVER (ORDER BY pos DESC) other FROM positions
    ), pair AS MATERIALIZED (
      SELECT a.id, a.pos, b.id other, b.pos target FROM adjacent a JOIN positions b ON a.other=b.id
      WHERE a.id=? AND a.other=?
    )
    INSERT OR REPLACE INTO notice_positions(publication,position)
    SELECT id,target FROM pair UNION ALL SELECT other,pos FROM pair`, id, neighbor).run();
  return result.meta.changes === 2 ? json({ ok:true }) : fail('顺序已变化，请重新加载', 409);
}

export async function publications(req: Request, db: D1Database, onPublication: () => Promise<boolean>) {
  if (req.method === 'POST') {
    const body = await req.json();
    if (!body || typeof body !== 'object') return fail('无效请求');
    const { kind, id, revision, visible, content } = body;
    if (body.action === 'move') return move(db, id, body.neighbor, body.direction);
    const data = isKind(kind) && encodeArticle(kind, content);
    if (!data || typeof visible !== 'boolean')
      return fail('请检查标题、正文行数和容量、公告等级、群号和展示时间');
    const time = Date.now();
    let saved;
    if (id === undefined && revision === undefined) {
      saved = await db
        .prepare(
          'INSERT INTO publications(kind,visible,content,updated) VALUES(?,?,?,?) RETURNING id,revision',
        )
        .bind(kind, +visible, data, time)
        .first();
    } else {
      if (!positive(id) || !positive(revision)) return fail('无效版本');
      // Compare and append history in the same statement via the D1 trigger.
      saved = await db
        .prepare(
          `UPDATE publications SET revision=revision+1,visible=?,content=?,updated=?
           WHERE id=? AND kind=? AND revision=? AND (
             NOT EXISTS(SELECT 1 FROM notice_votes WHERE publication=publications.id)
             OR json_extract(content,'$.options')=?
           ) RETURNING id,revision`,
        )
        .bind(+visible, data, time, id, kind, revision, JSON.stringify(content.options ?? null))
        .first();
    }
    if (!saved) return fail('内容已更新或投票选项已锁定。已有投票时请保留原选项，或新建通知。', 409);
    if (!(await onPublication())) return json({ ...saved, deliveryPending: true });
    return json(saved);
  }
  if (req.method !== 'GET') return fail('无效请求', 405);
  const q = new URL(req.url).searchParams;
  if (!q.has('id')) {
    const kind = q.get('kind');
    if (!isKind(kind)) return fail('无效栏目');
    const { results } = await db
      .prepare(
        `SELECT id,kind,revision,updated,visible,json_extract(content,'$.title') title,
       json_extract(content,'$.priority') priority,
       json_extract(content,'$.from') AS "from",json_extract(content,'$.until') AS "until",
       json_extract(content,'$.action') action
       FROM publications p WHERE kind=? ORDER BY coalesce((SELECT position FROM notice_positions WHERE publication=p.id),p.id) DESC`,
      )
      .bind(kind)
      .all();
    return json(results.map(indexEntry));
  }
  const id = Number(q.get('id'));
  if (!positive(id)) return fail('无效编号');
  if (q.has('votes')) return voteLog(db, id, Number(q.get('before') ?? Number.MAX_SAFE_INTEGER));
  if (q.has('history')) {
    const before = Number(q.get('before') ?? Number.MAX_SAFE_INTEGER);
    if (!positive(before)) return fail('无效版本');
    const { results } = await db
      .prepare(
        `SELECT revision,updated,visible,json_extract(content,'$.title') title,
       json_extract(content,'$.priority') priority
       FROM publication_history WHERE id=? AND revision<? ORDER BY revision DESC LIMIT 31`,
      )
      .bind(id, before)
      .all();
    return json({
      more: results.length > 30,
      entries: results.slice(0, 30).map(indexEntry),
    });
  }
  const version = q.has('revision') ? Number(q.get('revision')) : null;
  if (version !== null && !positive(version)) return fail('无效版本');
  const row = await db
    .prepare(
      `SELECT p.kind,h.* FROM publications p JOIN publication_history h ON h.id=p.id
     WHERE p.id=? AND h.revision=coalesce(?,p.revision)`,
    )
    .bind(id, version)
    .first<{ content: string; visible: number }>();
  if (!row) return fail('未找到该版本', 404);
  const content: Article = JSON.parse(row.content);
  // Older revisions can have different options. Only attach totals to the current poll.
  const counts = version === null && content.action === 'poll' && content.options
    ? await voteCounts(db, id, content.options.length) : undefined;
  return json({ ...row, visible: !!row.visible, content, counts });
}
