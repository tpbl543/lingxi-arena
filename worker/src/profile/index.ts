import { noticePoll } from '../polls';
import { allowsSession, validKey, validName, type Action } from '../../../shared/accounts';
import { POWERS } from '../../../shared/powers';
import { routes } from '../../../shared/routes';
import { loadControls, saveControls } from './controls';
import { validProgress } from '../../../shared/training';
import { invites, lobby } from '../control';
import type { Env } from '../env';
import { authenticate, digest, fail, isManager, json, manage, newCode, throttle, within } from './auth';
import { noticeReads, published, readEditions, readNotice } from '../publications';
import { cards, publish } from './cards';
import { career, leadersPage, rivalsPage, rewards } from './career';
import { festival, wardrobe } from './festival';
import { collection } from './collection';
import { history, saveDirect, syncTraining } from './history';
import { login, pulse, recordActivity } from './sessions';
import { challenge, policy, receipt } from './turnstile';
import { auditCredential } from './ip-audit';
import { addFollowUp, mySuggestions, notifications, readNotification, readSuggestions, readThrough, validSuggestion } from './inbox';
import { query } from './sql';

export { issueReset } from './auth';
export { duelScore, playerInfo, seasonAt } from './career';

// The lobby is advisory during sign-in. Never fail a valid account login
// because a seat lookup failed; a later admission checks ownership again.
async function roomCode(env: Env, id: number) {
  try {
    const reply = await lobby(env, '/locate', { id });
    if (!reply.ok) return;
    const { code } = await reply.json<{ code: unknown }>();
    if (typeof code === 'string' && /^[A-Z2-9]{8}$/.test(code)) return code;
  } catch {
    return;
  }
}

export async function profileRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url),
    db = env.DB;
  const cardRoute = url.pathname === routes.cards;
  if (request.method === 'GET' && cardRoute) return cards(db, url.searchParams);
  if (request.method === 'GET' && url.searchParams.has('verification')) {
    const { enabled } = await policy(env);
    return json({ enabled, sitekey: enabled.length ? env.TURNSTILE_SITE_KEY : undefined });
  }
  if (request.method === 'GET' && url.searchParams.has('publications'))
    return published(db, url.searchParams.get('publications'), url.searchParams.has('inbox'));
  if (request.method !== 'POST') return fail('无效请求', 405);
  const body = (await request.json().catch(() => null)) as Action | null;
  if (!body || typeof body !== 'object' || cardRoute !== (body.action === 'publish')) return fail('无效请求');
  const { action, name, key, cursor = 0 } = body;
  if (action === 'pulse') return json(await pulse(db, body.token, body.leave === true, body.activity));
  if (
    !validName(name) ||
    !(body.token === undefined
      ? validKey(key)
      : !body.login &&
        !key &&
        typeof body.token === 'string' &&
        body.token.length === 36 &&
        allowsSession(action)) ||
    !within(cursor, Number.MAX_SAFE_INTEGER) ||
    ![
      'register',
      'direct',
      'training',
      'controls',
      'noticePoll',
      'noticeReads',
      'readNotice',
      'history',
      'manage',
      'recovery',
      'reset',
      'change',
      'publish',
      'admit',
      'suggestion',
      'mySuggestions',
      'notifications',
      'readNotification',
      'suggestions',
      'collection',
      'festival',
      'equip',
      'buy',
      'career',
      'rewards',
      'leaders',
      'rivals',
      'follow',
      'unfollow',
    ].includes(action)
  )
    return fail('请检查昵称、密码和操作');
  const time = Date.now();
  // A 428 prompt has no effect on submission limits. Count the actual attempt
  // once, before calling Siteverify or the password verifier.
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const limit = () => throttle(env, body, ip, time);
  const denied = body.turnstile && await limit();
  if (denied) return denied;
  const verified = await challenge(request, env, body, time);
  if (verified instanceof Response) return verified;
  if (!body.turnstile) {
    const limited = await limit();
    if (limited) return limited;
  }
  const result = await authenticate(env, body, time);
  if (result instanceof Response) return result;
  const { player, recovery } = result;
  const id = player.id,
    manager = isManager(env, player);
  if (!(body.login === true && ['history', 'register', 'change', 'reset'].includes(action)))
    await recordActivity(db, player, time);

  if (action === 'mySuggestions') return mySuggestions(db, id, cursor, body.id);
  if (action === 'notifications') return notifications(db, id, cursor);
  if (action === 'readNotification') return body.through === undefined
    ? readNotification(db, id, body.id) : readThrough(db, id, body.through);
  if (action === 'collection') {
    const page = await collection(db, id, time, body.collection);
    return typeof page === 'string' ? fail(page) : json(page);
  }
  if (action === 'noticePoll') return noticePoll(db, id, body);
  if (action === 'noticeReads') return noticeReads(db, id);
  if (action === 'readNotice') return body.batch === undefined
    ? readNotice(db, id, body.id, body.revision) : readEditions(db, id, body.batch);
  if (action === 'festival') return json(await festival(db, id, time));
  if (action === 'equip' || action === 'buy') {
    const page =
      action === 'buy'
        ? await wardrobe(db, id, time, body.id ?? -1)
        : await wardrobe(db, id, time, undefined, body.look);
    return typeof page === 'string' ? fail(page) : json(page);
  }
  if (action === 'rewards') {
    if (body.resultId !== undefined && (typeof body.resultId !== 'string' || !/^[0-9a-f-]{36}$/.test(body.resultId)))
      return fail('无效的对局编号');
    return json(await rewards(db, id, time, body.resultId));
  }
  if (action === 'rivals') return json(await rivalsPage(db, id));
  if (action === 'career' || action === 'leaders') {
    if (!within(body.power ?? 0, POWERS.length - 1)) return fail('请选择角色');
    if (action === 'leaders') return json(await leadersPage(db, body.power ?? 0));
    const [page, list] = await Promise.all([career(db, id, time), invites(env, id)]);
    return json({ ...page, invites: list });
  }
  if (action === 'follow' || action === 'unfollow') {
    if (!validName(body.friend)) return fail('请输入好友昵称');
    const friend = await query(
      db,
      'SELECT id FROM players WHERE name=? AND disabled=0',
      body.friend,
    ).first<number>('id');
    if (!friend || friend === id) return fail('请填写其他玩家的昵称');
    await query(
      db,
      action === 'follow'
        ? 'INSERT OR IGNORE INTO friends(owner,player) VALUES(?,?)'
        : 'DELETE FROM friends WHERE owner=? AND player=?',
      id,
      friend,
    ).run();
    return json({ ok: true });
  }
  if (action === 'direct')
    return (await saveDirect(db, id, body.direct)) ? json({ ok: true }) : fail('无效直连记录');
  if (action === 'controls') return saveControls(db,id,body.controls);
  if (action === 'training') {
    if (!validProgress(body.progress)) return fail('无效的教程进度');
    return json({ progress: await syncTraining(db, id, body.progress) });
  }
  if (action === 'admit') {
    const until = player.banned_until;
    if (until > Date.now())
      return fail('暂时无法参赛，剩余 ' + Math.ceil((until - Date.now()) / 60000) + ' 分钟。', 403);
    const admission = await lobby(env, '/admit', { id });
    if (!admission.ok) return fail('请稍后重试', admission.status);
    await auditCredential(db, request, id, 'admit');
    return json(await admission.json<object>());
  }
  if (action === 'suggestion') {
    if (body.followUp) return addFollowUp(db, id, body.followUp, time);
    const s = body.suggestion;
    if (!validSuggestion(s)) return fail('请检查建议分类、标题和内容。');
    const saved = await query(
      db,
      'INSERT INTO suggestions(player,category,title,content,mode,arena,created) VALUES(?,?,?,?,?,?,?) RETURNING id',
      id,
      s.category,
      s.title.trim(),
      s.content.trim(),
      s.mode,
      s.arena,
      time,
    ).first<number>('id');
    return json({ ok: true, id: saved });
  }
  if (action === 'suggestions')
    return manager ? json({ suggestions: await readSuggestions(db, { limit: 100 }) }) : fail('需要管理员权限', 403);
  if (action === 'publish') return manager ? publish(db, player, body.card) : fail('没有角色发布权限', 403);
  if (action === 'manage') {
    if (!manager) return fail('需要管理员权限', 403);
    const reply = await manage(env, body);
    if (reply.ok && body.issue === true && body.id !== undefined)
      await auditCredential(db, request, body.id, 'adminReset');
    return reply;
  }
  if (action === 'recovery') {
    const code = newCode();
    const changed = await query(
      db,
      'UPDATE players SET recovery_hash=? WHERE id=? AND disabled=0 AND verifier=?',
      await digest(code),
      id,
      player.verifier,
    ).run();
    if (!changed.meta.changes) return fail('请重新登录', 401);
    await auditCredential(db, request, id, 'recovery');
    return json({ recovery: code });
  }
  const page = await history(db, id, cursor);
  const session = body.login === true ? await login(db, player, time) : undefined;
  if (body.login === true && !session) return fail('请重新登录', 401);
  if (action === 'register' || action === 'reset' || action === 'change')
    await auditCredential(db, request, id, action);
  else if (session) await auditCredential(db, request, id, 'login');
  return json({
    ...page,
    trust: session && verified
      ? await receipt(env.TURNSTILE_TRUST_KEY!, request.headers.get('origin')!, body, time) : undefined,
    roomCode: session ? await roomCode(env, id) : undefined,
    multiBindings: session ? true : undefined,
    keyboardLayouts: session ? true : undefined,
    controls: session ? await loadControls(db, id) : undefined,
    name: player.name,
    playerId: id,
    manager,
    recovery,
    session,
  });
}
