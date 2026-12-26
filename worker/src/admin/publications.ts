import type { D1Database } from '@cloudflare/workers-types';
import { isKind, validArticle } from '../../../shared/publications';
import { fail, json } from '../profile/auth';

const positive = (n: number) => Number.isSafeInteger(n) && n > 0;
const indexEntry = (row: Record<string, unknown>) => ({
  ...row,
  visible: !!row.visible,
  priority: row.priority ?? undefined,
});

export async function publications(req: Request, db: D1Database, onNotice: () => Promise<boolean>) {
  if (req.method === 'POST') {
    const body = await req.json();
    if (!body || typeof body !== 'object') return fail('无效请求');
    const { kind, id, revision, visible, content } = body;
    if (!isKind(kind) || typeof visible !== 'boolean' || !validArticle(kind, content))
      return fail('请检查标题、正文、公告等级、群号和展示时间');
    const data = JSON.stringify(content);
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
           WHERE id=? AND kind=? AND revision=? RETURNING id,revision`,
        )
        .bind(+visible, data, time, id, kind, revision)
        .first();
    }
    if (!saved) return fail('该内容已更新，请保留你的修改，重新加载最新版本后再编辑。', 409);
    if (kind === 'notice' && !(await onNotice())) return json({ ...saved, deliveryPending: true });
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
       json_extract(content,'$.from') AS "from",json_extract(content,'$.until') AS "until"
       FROM publications WHERE kind=? ORDER BY id DESC`,
      )
      .bind(kind)
      .all();
    return json(results.map(indexEntry));
  }
  const id = Number(q.get('id'));
  if (!positive(id)) return fail('无效编号');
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
  return row
    ? json({ ...row, visible: !!row.visible, content: JSON.parse(row.content) })
    : fail('未找到该版本', 404);
}
