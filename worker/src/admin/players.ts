import { competitiveModes, rankedMode } from '../../../shared/modes';
import { activePlayers, activityLabel, type LiveRow } from './game-activity';
import { seasonAt } from '../profile/attendance';
import { reader } from './db';
import type { Env } from '../env';
import { validName } from '../../../shared/accounts';
import { digest, fail, isManager, issueReset, json, newCode, sessionTtl } from '../profile/auth';
import { lobby } from '../control';

export type PlayerRow = {
  id: number;
  name: string;
  points: number;
  disabled: number;
  until: number;
  manager: number;
  online: number;
  activity: string | null;
  login: number | null;
  duration: number;
  created: number;
};
const sorts = {
  id: 'p.id',
  name: 'p.name',
  points: 'points',
  state: 'p.disabled,until',
  online: 'online',
  login: 'login',
  duration: 'duration',
  created: 'created',
};
export async function listPlayers(a: Env, q: Record<string, string>) {
  const offset = Number(q.offset || 0);
  if (!Number.isSafeInteger(offset) || offset < 0)
    throw Object.assign(Error('无效页码'), { statusCode: 400 });
  const order = Object.hasOwn(sorts, q.sort) ? sorts[q.sort as keyof typeof sorts] : sorts.id;
  const dir = q.dir === 'desc' ? 'DESC' : 'ASC';
  const search = String(q.q || '')
    .trim()
    .slice(0, 32);

  const now = Date.now();
  const season = seasonAt(now);
  const mode = rankedMode(q.mode) ? q.mode : competitiveModes[0];
  const rows = await reader(a.DB).many<PlayerRow & LiveRow>(
    `${activePlayers} SELECT p.id,p.name,p.created,p.disabled,coalesce(s.points,0) points,
 CASE WHEN p.banned_until>? THEN p.banned_until ELSE 0 END AS until,
 p.id=? AND p.name=? COLLATE BINARY AS manager,c.id IS NOT NULL AS online,
 p.last_login AS login,p.online_ms AS duration,c.activity,c.activity_power,c.alias
 FROM players p LEFT JOIN active c ON c.id=p.id
 LEFT JOIN mode_seasons s ON s.player=p.id AND s.season=? AND s.mode=?
 WHERE instr(lower(p.name),lower(?))>0 OR CAST(p.id AS TEXT)=?
 ORDER BY ${order
   .split(',')
   .map((key) => key + ' ' + dir)
   .join(',')},p.id LIMIT 51 OFFSET ?`,
    now - sessionTtl,
    now,
    a.ADMIN_ID || '',
    a.ADMIN_NAME || '',
    season, mode,
    search,
    search,
    offset,
  );
  const players = rows.slice(0, 50).map(({activity_power, alias, ...row}) => ({
    ...row, activity: activityLabel({ ...row, activity_power, alias }),
  }));
  return { players, season, mode, more: rows.length > 50 };
}


export async function operate(
  env: Env,
  body: { id?: number; ids?: number[]; action: string; name?: string },
) {
  const ids = body.ids ?? [body.id!],
    { action, name } = body;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 200 ||
    ids.some((v) => !Number.isSafeInteger(v) || v < 1) ||
    !['disable', 'enable', 'unban', 'kick', 'rename', 'reset'].includes(action)
  )
    return fail('请选择 1 至 200 个账号和操作');
  const db = env.DB,
    filter = 'id IN (SELECT value FROM json_each(?))';
  const rows = await reader(db).many<Pick<PlayerRow, 'id' | 'name' | 'disabled'>>(
    'SELECT id,name,disabled FROM players WHERE ' + filter,
    JSON.stringify(ids),
  );
  if (rows.length !== ids.length) return fail('账号不存在，请刷新');
  if (rows.some((row) => isManager(env, row))) return fail('管理员账号受保护');
  if (action === 'reset' || action === 'rename') {
    if (ids.length !== 1) return fail('请只选择一个账号');
    if (action === 'reset') return issueReset(env, ids[0]);
    if (!validName(name) || name === rows[0].name || name === env.ADMIN_NAME) return fail('请填写其他昵称');
    const code = newCode(),
      until = Date.now() + 900000;
    const saved = await db
      .prepare(
        'UPDATE OR IGNORE players SET name=?,verifier=?,reset_hash=?,reset_until=? WHERE id=? AND disabled=0 AND name=?',
      )
      .bind(name, crypto.randomUUID(), await digest(code), until, ids[0], rows[0].name)
      .run();
    if (!saved.meta.changes) return fail('昵称已被占用或账号不可用');
    await lobby(env, '/kick', { ids });
    return json({ code, until });
  }
  if (action !== 'kick') {
    const set =
      action === 'unban'
        ? 'banned_until=0'
        : action === 'enable'
          ? 'disabled=0'
          : 'disabled=1,reset_hash=NULL,reset_until=NULL';
    await db
      .prepare('UPDATE players SET ' + set + ' WHERE ' + filter)
      .bind(JSON.stringify(ids))
      .run();
  }
  if (action === 'kick' || action === 'disable') await lobby(env, '/kick', { ids });
  return json({ ok: true });
}
