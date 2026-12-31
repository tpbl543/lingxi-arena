import type { D1Database } from '@cloudflare/workers-types';
import { isKind, type Article, type PublishedArticle } from '../../shared/publications';
import { fail, json } from './profile/auth';
import { many, query } from './profile/sql';

const visible = `p.visible=1 AND coalesce(json_extract(p.content,'$.from'),0)<=?
  AND coalesce(json_extract(p.content,'$.until'),8640000000000000)>?`;
// The original numbered archive stays available without creating a backlog of red dots.
export const trackedRelease = `p.kind='release' AND json_extract(p.content,'$.format')='markdown'`;
const readable = `((p.kind='notice' AND ${visible}) OR (p.visible=1 AND ${trackedRelease}))`;

// Existing /profile route also works through the Pages service binding.
export async function published(db: D1Database, kind: string | null, inbox = false) {
  if (!isKind(kind)) return fail('无效栏目');
  const now = Date.now();
  const rows = await many<{ id: number; revision: number; content: string }>(
    db,
    `SELECT id,revision,content FROM publications p WHERE kind=? AND ${visible} ORDER BY id DESC`,
    kind, now, now,
  );
  const articles = rows.map<PublishedArticle>(({ id, revision, content }) => {
    const article: Article = JSON.parse(content);
    if (kind === 'notice' || article.format === 'markdown') return { ...article, id, revision };
    return { ...article, priority: undefined };
  });
  if (inbox && kind === 'notice') {
    const versions = await many<{ version: string }>(db,
      `SELECT id || ':' || revision AS version FROM publications p
       WHERE p.visible=1 AND ${trackedRelease} ORDER BY id`);
    return json({ notices: articles, releases: versions.map(row => row.version) });
  }
  return json(articles);
}

export async function noticeReads(db: D1Database, player: number) {
  const now = Date.now();
  const rows = await many<{ version: string }>(
    db,
    `SELECT p.id || ':' || p.revision AS version FROM publication_reads r
      JOIN publications p ON p.id=r.publication AND p.revision=r.revision
      WHERE r.player=? AND ${readable} ORDER BY p.id DESC`,
    player, now, now,
  );
  return json({ read: rows.map(({ version }) => version) });
}

export async function readNotice(db: D1Database, player: number, id?: number, revision?: number) {
  if (
    !id || !Number.isSafeInteger(id) || id < 1 ||
    !revision || !Number.isSafeInteger(revision) || revision < 1
  )
    return fail('无效公告版本');

  // A concurrent edit or withdrawal invalidates the acknowledgement. Retries
  // from another device must not write the same revision again.
  const now = Date.now();
  const current = `FROM publications p WHERE p.id=? AND p.revision=? AND ${readable}`;
  const saved = await query(
    db,
    `INSERT INTO publication_reads(player,publication,revision)
      SELECT ?,p.id,p.revision ${current}
      ON CONFLICT(player,publication) DO UPDATE SET revision=excluded.revision
      WHERE publication_reads.revision<excluded.revision`,
    player, id, revision, now, now,
  ).run();
  if (!saved.meta.changes && !(await query(db, `SELECT 1 ${current}`, id, revision, now, now).first()))
    return fail('公告已更新或已下架', 409);
  return json({ ok: true });
}
