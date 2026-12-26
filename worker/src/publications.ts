import type { D1Database } from '@cloudflare/workers-types';
import { isKind } from '../../shared/publications';
import { fail, json } from './profile/auth';

// Existing /profile route also works through the Pages service binding.
export async function published(db: D1Database, kind: string | null) {
  if (!isKind(kind)) return fail('无效栏目');
  const now = Date.now();
  const { results } = await db
    .prepare(
      `SELECT content FROM publications WHERE kind=? AND visible=1
      AND coalesce(json_extract(content,'$.from'),0)<=?
      AND coalesce(json_extract(content,'$.until'),8640000000000000)>?
      ORDER BY id DESC`,
    )
    .bind(kind, now, now)
    .all<{ content: string }>();
  return json(results.map((row) => JSON.parse(row.content)));
}
