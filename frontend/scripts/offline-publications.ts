import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { validArticle, type Article, type PublicationKind } from '../../shared/publications';

// A single-file offline build can read the original public seed without a network.
// Only the immutable migration is used. Never bundle a live or local database.
export function offlinePublications() {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../../worker/migrations/0024_publications.sql', import.meta.url), 'utf8'));
    const read = (kind: PublicationKind): Article[] =>
      db
        .prepare('SELECT content FROM publications WHERE kind=? AND visible=1 ORDER BY id DESC')
        .all(kind)
        .map((row) => {
          const value = JSON.parse(String(row.content));
          if (!validArticle(kind, value)) throw Error('无效的离线公告或更新日志');
          return value;
        });
    return { notice: read('notice'), release: read('release') };
  } finally {
    db.close();
  }
}
