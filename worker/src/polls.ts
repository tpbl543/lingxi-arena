import type { D1Database } from '@cloudflare/workers-types';
import type { Action } from '../../shared/accounts';
import type { VoteLog } from '../../shared/publications';
import { visible } from './publications';
import { fail, json } from './profile/auth';
import { many, query } from './profile/sql';

const poll = "p.kind='notice' AND json_extract(p.content,'$.action')='poll'";
const size = "json_array_length(p.content,'$.options')";

export async function voteCounts(db: D1Database, id: number, length: number) {
  const counts = Array<number>(length).fill(0);
  const rows = await many<{ choice: number; n: number }>(db,
    'SELECT choice,count(*) n FROM notice_votes WHERE publication=? GROUP BY choice', id);
  for (const row of rows) counts[row.choice] = row.n;
  return counts;
}

export async function noticePoll(db: D1Database, player: number, { id, revision, choice }: Action) {
  if (!id || !Number.isSafeInteger(id) || id < 1 || !revision || !Number.isSafeInteger(revision) || revision < 1 ||
      (choice !== undefined && (!Number.isInteger(choice) || choice < 0 || choice >= 10))) return fail('投票参数无效');
  const now = Date.now();
  const current = `FROM publications p WHERE p.id=? AND p.revision=? AND ${poll} AND ${visible}`;
  const args = [id, revision, now, now];
  if (choice !== undefined) {
    // Check the exact live edition in the same statement that claims the account's vote.
    await query(db, `INSERT INTO notice_votes(publication,revision,player,name,choice,created)
      SELECT p.id,p.revision,?,(SELECT name FROM players WHERE id=?),?,? ${current}
      AND ? < ${size} ON CONFLICT(publication,player) DO NOTHING`, player, player, choice, now, ...args, choice).run();
  }
  const row = await query(db, `SELECT ${size} n,
    (SELECT choice FROM notice_votes WHERE publication=p.id AND player=?) choice ${current}`, player, ...args)
    .first<{ n: number; choice: number | null }>();
  if (!row) return fail('投票已更新或结束，请重新打开通知', 409);
  if (choice !== undefined && choice >= row.n) return fail('选项无效');
  if (row.choice === null) return json({ choice: null });
  return json({ choice: row.choice, counts: await voteCounts(db, id, row.n) });
}

export async function voteLog(db: D1Database, id: number, before: number) {
  if (!Number.isSafeInteger(before) || before <= 0) return fail('无效的分页位置');
  const row = await query(db, `SELECT ${size} n FROM publications p WHERE p.id=? AND ${poll}`, id).first<{ n: number }>();
  if (!row) return fail('未找到投票', 404);
  const entries = await many<VoteLog['entries'][number]>(db,
    'SELECT id,player,name,choice,revision,created FROM notice_votes WHERE publication=? AND id<? ORDER BY id DESC LIMIT 51', id, before);
  return json({ counts: await voteCounts(db, id, row.n), entries: entries.slice(0, 50), more: entries.length > 50 });
}
