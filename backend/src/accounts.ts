import { validCard } from '../../shared/cards.ts';
import type { Action, Score } from '../../shared/accounts.ts';
import type { Database } from './database';
import { POWERS } from '../../shared/powers.ts';
import { arenas } from '../../shared/maps.ts';
type Player = { id: number; name: string; disabled: number; salt: string; verifier: string };
type Env = { DB: Database; ADMIN_PLAYER_NAME?: string; ADMIN_PLAYER_ID?: string };
const json = (value: object, status = 200) => ({ value, status });
const fail = (error: string, status = 400) => json({ error }, status);
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
const digest = async (s: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)));
async function verifyKey(key: string, salt: string) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(key), 'PBKDF2', false, ['deriveBits']);
  return hex(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: encoder.encode(salt) },
      base,
      256,
    ),
  );
}
function equal(a: string, b: string) {
  let n = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) n |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return n === 0;
}
const within = (n: unknown, max: number): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= max;
const newCode = () => crypto.randomUUID().replaceAll('-', '').toUpperCase();
function isManager(env: Env, player: Player) {
  return String(player.id) === env.ADMIN_PLAYER_ID && player.name === env.ADMIN_PLAYER_NAME;
}
async function manage(env: Env, body: Action) {
  const db = env.DB;
  if (body.id !== undefined) {
    if (!within(body.id, Number.MAX_SAFE_INTEGER)) return fail('无效编号');
    const target = db.one<Player>('SELECT id,name,disabled FROM players WHERE id=?', body.id);
    if (!target) return fail('找不到账号', 404);
    if (isManager(env, target)) return fail('管理员账号受保护', 403);
    if (body.issue === true) {
      if (target.disabled) return fail('请先恢复账号');
      const code = newCode(),
        until = Date.now() + 15 * 60000;
      db.run(
        'UPDATE players SET reset_hash=?,reset_until=? WHERE id=? AND disabled=0',
        await digest(code),
        until,
        target.id,
      );
      return json({ code, until });
    }
    if (!within(body.disabled, 1)) return fail('无效请求');
    db.run('UPDATE players SET disabled=?,reset_hash=NULL,reset_until=NULL WHERE id=?', body.disabled, target.id);
    return json({ ok: true });
  }
  if (!within(body.cursor, Number.MAX_SAFE_INTEGER)) return fail('无效请求');
  const results = db.many<Player>(
    'SELECT id,name,disabled FROM players WHERE id>? ORDER BY id LIMIT 50',
    body.cursor,
  );
  return json({ players: results.map((p) => (isManager(env, p) ? { ...p, manager: true } : p)) });
}
export async function profile(env: Env, body: Action, ip: string) {
  const db = env.DB;
  if (!body || typeof body !== 'object') return fail('无效请求');
  const { name, key, action, record: r, cursor = 0 } = body;
  if (
    typeof name !== 'string' ||
    !/^[一-鿿a-zA-Z0-9]{2,12}$/.test(name) ||
    typeof key !== 'string' ||
    !/^[a-f0-9]{64}$/.test(key) ||
    !['register', 'history', 'save', 'manage', 'recovery', 'reset', 'change', 'publish', 'admit', 'suggestion', 'suggestions'].includes(action) ||
    !within(cursor, Number.MAX_SAFE_INTEGER)
  )
    return fail('请检查昵称、密码和操作');
  const time = Date.now(),
    period = Math.floor(time / 60000);
  const bucket = await digest(period + ':' + ip + ':' + (action === 'register' ? 'signup' : name.toLowerCase()));
  const hits = db.one<{ count: number }>(
    'INSERT INTO throttle(key,count,expires) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=count+1 RETURNING count',
    bucket,
    time + 120000,
  );
  if (!hits || hits.count > (action === 'register' ? 60 : action === 'suggestion' ? 5 : 45)) return fail('操作频繁，请一分钟后重试', 429);
  if (hits.count === 1)
    db.run('DELETE FROM throttle WHERE key IN (SELECT key FROM throttle WHERE expires<? LIMIT 200)', time);
  let recovery;
  if (action === 'register') {
    recovery = newCode();
    const salt = crypto.randomUUID(),
      proof = await verifyKey(key, salt);
    const added = db.one<Player>(
      'INSERT INTO players(name,salt,verifier,created,recovery_hash) VALUES(?,?,?,?,?) ON CONFLICT(name) DO NOTHING RETURNING id',
      name,
      salt,
      proof,
      time,
      await digest(recovery),
    );
    if (!added) return fail('昵称已被注册，请更换昵称或登录', 409);
  }
  let player = db.one<Player>('SELECT * FROM players WHERE name=?', name);
  if (action === 'reset' || action === 'change') {
    const next = action === 'reset' ? key : body.nextKey;
    if (typeof next !== 'string' || !/^[a-f0-9]{64}$/.test(next)) return fail('无效的新密码');
    const salt = crypto.randomUUID(),
      proof = await verifyKey(next, salt);
    recovery = newCode();
    const nextHash = await digest(recovery);
    let condition, values;
    if (action === 'reset') {
      const code = typeof body.code === 'string' ? body.code.replace(/[-\s]/g, '').toUpperCase() : '';
      if (!/^[A-F0-9]{32}$/.test(code)) return fail('请输入完整的找回码或临时重置码');
      const hash = await digest(code);
      condition = '(recovery_hash=? OR (reset_hash=? AND reset_until>?))';
      values = [hash, hash, Date.now()];
    } else {
      const previous = await verifyKey(key, player?.salt || crypto.randomUUID());
      if (!player || !equal(previous, player.verifier) || player.disabled)
        return fail('当前密码不正确或账号已停用', 401);
      if (next === key) return fail('新密码不能和原密码相同');
      condition = 'verifier=?';
      values = [player.verifier];
    }
    // The check and consumption must be atomic even on simultaneous submissions.
    player = db.one<Player>(
      'UPDATE players SET salt=?,verifier=?,recovery_hash=?,reset_hash=NULL,reset_until=NULL WHERE name=? AND disabled=0 AND ' +
        condition +
        ' RETURNING *',
      salt,
      proof,
      nextHash,
      name,
      ...values,
    );
    if (!player) return fail('找回码无效、已使用或已过期，或账号已停用', 401);
  } else {
    const proof = await verifyKey(key, player?.salt || crypto.randomUUID());
    if (!player || !equal(proof, player.verifier) || player.disabled)
      return fail('昵称或密码不正确，或账号已停用', 401);
  }
  const id = player.id,
    manager = isManager(env, player);
  if (action === 'admit') return json({ playerId: id });
  const cardEditor = manager && player.name === 'tpbl543';
  if (action === 'suggestion') {
    const s = body.suggestion;
    if (
      !s ||
      !['玩法建议', '平衡性', 'Bug 反馈', '其他'].includes(s.category) ||
      typeof s.title !== 'string' || s.title.trim().length < 2 || s.title.trim().length > 60 ||
      typeof s.content !== 'string' || s.content.trim().length < 5 || s.content.trim().length > 1200 ||
      !['solo', 'tower', 'bomb', 'spy', 'freight'].includes(s.mode) ||
      !Number.isInteger(s.arena) || s.arena < 0 || s.arena >= arenas.length
    ) return fail('请检查建议分类、标题和内容。');
    db.run(
      'INSERT INTO suggestions(player,category,title,content,mode,arena,created) VALUES(?,?,?,?,?,?,?)',
      id, s.category, s.title.trim(), s.content.trim(), s.mode, s.arena, time,
    );
    const saved = db.one<{ id: number }>('SELECT last_insert_rowid() AS id');
    return json({ ok: true, id: saved?.id ?? 0 });
  }
  if (action === 'suggestions') {
    if (!manager) return fail('需要管理员权限', 403);
    const items = db.many<{ id: number; name: string; category: string; title: string; content: string; mode: string; arena: number; created: number; status: string }>(
      'SELECT s.id,p.name,s.category,s.title,s.content,s.mode,s.arena,s.created,s.status FROM suggestions s JOIN players p ON p.id=s.player ORDER BY s.id DESC LIMIT 100',
    );
    return json({ suggestions: items });
  }
  if (action === 'publish') {
    if (!cardEditor) return fail('没有角色发布权限', 403);
    if (!validCard(body.card)) return fail('请检查头像和称呼');
    const { p, alias, ability, image, revision } = body.card;
    const saved = db.one<{ revision: number }>(
      `INSERT INTO character_cards(p, alias, ability, image, revision)
         SELECT ?, ?, ?, ?, (SELECT COALESCE(MAX(revision),0)+1 FROM character_cards)
         WHERE COALESCE((SELECT revision FROM character_cards WHERE p=?),0)=?
           AND EXISTS(SELECT 1 FROM players WHERE id=? AND verifier=? AND disabled=0)
         ON CONFLICT(p) DO UPDATE SET alias=excluded.alias, ability=excluded.ability,
           image=excluded.image, revision=excluded.revision
         RETURNING revision`,
      p, alias, ability, image, p, revision, id, player.verifier,
    );
    return saved ? json(saved) : fail('资料已更新，请重新打开角色编辑器', 409);
  }
  if (action === 'manage') return manager ? manage(env, body) : fail('需要管理员权限', 403);
  if (action === 'recovery') {
    const code = newCode();
    const changed = db.one<Player>(
      'UPDATE players SET recovery_hash=? WHERE id=? AND disabled=0 AND verifier=? RETURNING id',
      await digest(code),
      id,
      player.verifier,
    );
    return changed ? json({ recovery: code }) : fail('请重新登录', 401);
  }
  if (action === 'save') {
    if (
      !r ||
      typeof r.uuid !== 'string' ||
      !/^[0-9a-f]{32}$/.test(r.uuid) ||
      !['bomb', 'tower', 'solo', 'freight'].includes(r.mode) ||
      !within(r.arena, 7) ||
      !within(r.power, POWERS.length - 1) ||
      !within(r.rank, 10) ||
      r.rank === 0 ||
      !within(r.played, time + 86400000) ||
      !(['kills', 'deaths', 'assists', 'damage'] as const).every((k) => within(r[k], 1e8)) ||
      !within(r.silver ?? 0, 1) ||
      !within(r.siege ?? 0, 100000) ||
      !within(r.towers ?? 0, 6) ||
      !(['online', 'won', 'mvp'] as const).every((k) => within(r[k], 1))
    )
      return fail('比赛数据无效');
    db.run(
      'INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,silver,siege,towers) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(player,uuid) DO NOTHING',
      id,
      r.uuid,
      r.played,
      r.mode,
      r.arena,
      r.power,
      r.online,
      r.won,
      r.mvp,
      r.kills,
      r.deaths,
      r.assists,
      r.damage,
      r.rank,
      +!!(r.silver && !r.won),
      r.siege ?? 0,
      r.towers ?? 0,
    );
    return json({ ok: true });
  }
  const stats = db.one<Record<string, number>>(
    'SELECT count(*) games,coalesce(sum(won),0) wins,coalesce(sum(won AND mvp),0) mvp, coalesce(sum(NOT won AND (mvp OR silver)),0) silver FROM matches WHERE player=?',
    id,
  );
  const results = db.many<Omit<Score, 'uuid'> & { id: number }>(
    'SELECT id,played,mode,arena,power,online,won,(won AND mvp) AS mvp,(NOT won AND (mvp OR silver)) AS silver,siege,towers,kills,deaths,assists,damage,rank FROM matches WHERE player=? AND (?=0 OR id<?) ORDER BY id DESC LIMIT 21',
    id,
    cursor,
    cursor,
  );
  return json({
    name: player.name,
    manager,
    cardEditor,
    recovery,
    ...stats,
    more: results.length > 20,
    history: results.slice(0, 20),
  });
}
