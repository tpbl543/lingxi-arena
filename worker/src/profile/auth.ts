import { validKey, type Action } from '../../../shared/accounts';
import { kick } from '../control';
import type { Env } from '../env';
import { many, query } from './sql';

export const sessionTtl = 90000;
export const json = (value: object, status = 200) => Response.json(value, { status });
export const fail = (error: string, status = 400) => json({ error }, status);
export type Player = {
  id: number;
  name: string;
  disabled: number;
  salt: string;
  verifier: string;
  banned_until: number;
  last_active_day: number | null;
};
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
export const digest = async (s: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));
async function verifyKey(env: Env, key: string, salt: string) {
  const auth = env.AUTH.get(env.AUTH.idFromName('password'));
  const response = await auth.fetch('https://auth/derive', {
    method: 'POST',
    body: JSON.stringify({ key, salt }),
  });
  if (!response.ok) throw Error('密码验证服务不可用');
  const proof = await response.arrayBuffer();
  if (proof.byteLength !== 32) throw Error('密码验证结果异常');
  return hex(proof);
}
function equal(a: string, b: string) {
  let n = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}
export const within = (n: unknown, max: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
export const newCode = () => crypto.randomUUID().replaceAll('-', '').toUpperCase();
export function isManager(env: Env, player: Pick<Player, 'id' | 'name'>) {
  return String(player.id) === env.ADMIN_ID && player.name === env.ADMIN_NAME;
}
export function issueReset(env: Env, id: number) {
  return manage(env, { id, issue: true });
}
export async function manage(env: Env, body: Pick<Action, 'id' | 'cursor' | 'disabled' | 'issue'>) {
  const db = env.DB;
  if (body.id !== undefined) {
    if (!within(body.id, Number.MAX_SAFE_INTEGER)) return fail('无效编号');
    const target = await query(db, 'SELECT id,name,disabled FROM players WHERE id=?', body.id).first<
      Pick<Player, 'id' | 'name' | 'disabled'>
    >();
    if (!target) return fail('找不到账号', 404);
    if (isManager(env, target)) return fail('管理员账号受保护', 403);
    if (body.issue === true) {
      if (target.disabled) return fail('请先恢复账号');
      const code = newCode(),
        until = Date.now() + 900000;
      const changed = await query(
        db,
        'UPDATE players SET reset_hash=?,reset_until=? WHERE id=? AND name=? AND disabled=0',
        await digest(code),
        until,
        target.id,
        target.name,
      ).run();
      return changed.meta.changes ? json({ code, until }) : fail('账号状态已变更，请刷新后重试', 409);
    }
    if (!within(body.disabled, 1)) return fail('无效请求');
    await query(
      db,
      'UPDATE players SET disabled=?,banned_until=0,reset_hash=NULL,reset_until=NULL WHERE id=?',
      body.disabled,
      target.id,
    ).run();
    if (body.disabled) await kick(env, target.id);
    return json({ ok: true });
  }
  if (!within(body.cursor, Number.MAX_SAFE_INTEGER)) return fail('无效请求');
  const results = await many<Pick<Player, 'id' | 'name' | 'disabled' | 'banned_until'>>(
    db,
    'SELECT id,name,disabled,banned_until FROM players WHERE id>? ORDER BY id LIMIT 50',
    body.cursor,
  );
  return json({
    players: results.map(({ banned_until, ...p }) => ({
      ...p,
      ...(isManager(env, p) ? { manager: true } : {}),
      ...(banned_until > Date.now() ? { until: banned_until } : {}),
    })),
  });
}

export async function throttle(env: Env, body: Action, ip: string, time: number) {
  const { action, name } = body;
  const db = env.DB,
    period = Math.floor(time / 60000);
  const scope =
    action === 'register'
      ? 'signup'
      : (action === 'suggestion' ? 'feedback:' : 'account:') + name.toLowerCase();
  const bucket = await digest(period + ':' + ip + ':' + scope);
  const limit = action === 'register' ? 60 : action === 'suggestion' ? 5 : 45;
  const hits = await query(
    db,
    `INSERT INTO throttle(key,count,expires) VALUES(?,1,?)
      ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count<? RETURNING count`,
    bucket,
    time + 120000,
    limit,
  ).first<number>('count');
  if (!hits) return fail('操作频繁，请一分钟后重试', 429);
  if (hits === 1)
    await query(
      db,
      'DELETE FROM throttle WHERE key IN (SELECT key FROM throttle WHERE expires<? LIMIT 200)',
      time,
    ).run();

}

// Re-check the verifier after hashing. A concurrent disable/reset must retire the old password.
export async function authenticate(env: Env, body: Action, time: number) {
  const { action, name, key } = body;
  const db = env.DB;
  if (body.token) {
    const player = await query(
      db,
      `SELECT p.id,p.name,p.disabled,p.salt,p.verifier,p.banned_until,p.last_active_day
      FROM sessions s JOIN players p ON s.player=p.id
      WHERE s.hash=? AND s.seen>? AND p.name=? AND p.disabled=0`,
      await digest(body.token),
      time - sessionTtl,
      name,
    ).first<Player>();
    return player
      ? { player, recovery: undefined }
      : json({ error: '会话过期，请重新登录', sessionExpired: true }, 401);
  }
  if (action === 'register') {
    const recovery = newCode(),
      salt = crypto.randomUUID(),
      proof = await verifyKey(env, key, salt);
    const player = await query(
      db,
      `INSERT INTO players(name,salt,verifier,created,recovery_hash)
      VALUES(?,?,?,?,?) ON CONFLICT(name) DO NOTHING RETURNING id,name,disabled,salt,verifier,banned_until,last_active_day`,
      name,
      salt,
      proof,
      time,
      await digest(recovery),
    ).first<Player>();
    return player ? { player, recovery } : fail('昵称已被注册，请更换昵称或登录', 409);
  }
  const result = await query(
    db,
    'SELECT id,name,disabled,salt,verifier,banned_until,last_active_day FROM players WHERE name=?',
    name,
  ).first<Player>();
  if (action === 'change' || action === 'reset') {
    const next = action === 'reset' ? key : body.nextKey;
    if (!validKey(next)) return fail('无效的新密码');
    const salt = crypto.randomUUID(),
      recovery = newCode();
    let condition: string, values: (string | number)[];
    if (action === 'reset') {
      const code = typeof body.code === 'string' ? body.code.replace(/[-\s]/g, '').toUpperCase() : '';
      if (!/^[A-F0-9]{32}$/.test(code)) return fail('请输入完整的找回码或临时重置码');
      const hash = await digest(code);
      condition = '(recovery_hash=? OR (reset_hash=? AND reset_until>?))';
      values = [hash, hash, Date.now()];
    } else {
      const previous = await verifyKey(env, key, result?.salt || crypto.randomUUID());
      if (!result || !equal(previous, result.verifier) || result.disabled)
        return fail('当前密码不正确或账号已停用', 401);
      if (next === key) return fail('新密码不能和原密码相同');
      condition = 'verifier=?';
      values = [result.verifier];
    }
    const player = await query(
      db,
      `UPDATE players SET salt=?,verifier=?,recovery_hash=?,reset_hash=NULL,reset_until=NULL
      WHERE name=? AND disabled=0 AND ${condition} RETURNING id,name,disabled,salt,verifier,banned_until,last_active_day`,
      salt,
      await verifyKey(env, next, salt),
      await digest(recovery),
      name,
      ...values,
    ).first<Player>();
    if (!player) return fail('找回码无效、已使用或已过期，或账号已停用', 401);
    await kick(env, player.id);
    return { player, recovery };
  }
  const proof = await verifyKey(env, key, result?.salt || crypto.randomUUID());
  if (!result || !equal(proof, result.verifier) || result.disabled)
    return fail('昵称或密码不正确，或账号已停用', 401);
  const player = await query(
    db,
    `SELECT id,name,disabled,salt,verifier,banned_until,last_active_day FROM players
    WHERE id=? AND verifier=? AND disabled=0`,
    result.id,
    proof,
  ).first<Player>();
  return player ? { player, recovery: undefined } : fail('昵称或密码不正确，或账号已停用', 401);
}
