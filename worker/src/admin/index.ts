import html from '../../admin/index.html';
import css from '../../admin/style.css';
import js from '../../dist/panel.txt';
import { isSuggestionStatus } from '../../../shared/accounts';
import { arenas } from '../../../shared/maps';
import { modeNames } from '../../../shared/modes';
import type { ServerInfo } from '../lobby/fleet';
import type { GameHeartbeat } from '../../../shared/cloud';
import type { Env } from '../env';
import { lobby, defaults, origins } from '../control';
import { fail, json } from '../profile/auth';
import { readSuggestions, validSuggestion } from '../profile/inbox';
import { replyToSuggestion, sendNotifications } from './notifications';
import { publications } from './publications';
import { reader } from './db';
import { accountDetails } from './ip-audit';
import { auditCredential } from '../profile/ip-audit';
import { gameHistory } from './history';
import { livePlayers } from './game-activity';
import { modeStats } from './mode-stats';
import { todayActivity, dailyActivity } from './activity';
import { listPlayers, operate } from './players';
import { trafficReport, zero, hour } from './network';
import { adjustRank, rankHistory, rankPreview } from './ratings';
import { editPolicy } from '../profile/turnstile';
import { adminRewards } from './rewards';

async function api(req: Request, env: Env) {
  const url = new URL(req.url),
    path = url.pathname.slice('/admin/api/'.length);
  if (path === 'turnstile') return editPolicy(req, env);
  if (path === 'rewards') return adminRewards(req, env.DB, env.ADMIN_NAME || '管理台');
  if (path === 'publications')
    return publications(req, env.DB, async () => {
      // D1 has already committed. A failed notification must not cause a
      // duplicate publication if the administrator retries the save.
      for (let attempt = 0; attempt < 2; ++attempt) {
        try {
          if ((await lobby(env, '/publications', {})).ok) return true;
        } catch { /* Retry the idempotent refresh only. */ }
      }
      console.warn('lobby.publications unavailable');
      return false;
    });
  const q = Object.fromEntries(url.searchParams);
  const server = Number(q.server ?? 1);
  if (path === 'servers' || path === 'monitor') {
    if (req.method !== 'GET' && !(path === 'servers' && req.method === 'POST')) return fail('无效请求',405);
    const body = req.method === 'POST' ? await req.json() : undefined;
    if (req.method === 'POST' && (!body || typeof body !== 'object')) return fail('无效请求');
    const res = await lobby(env, path === 'servers' ? '/servers' : '/monitor?server='+server,body);
    return json(await res.json<object>(),res.status);
  }
  const db = reader(env.DB);
  let budget: number | undefined;
  const now = Date.now();
  const overview = async () =>
    (await lobby(env, '/overview')).json<{
      rooms: GameHeartbeat['rooms'];
      traffic?: GameHeartbeat['traffic'];
      incidents: GameHeartbeat['incidents'];
    }>();
  if (req.method === 'POST') {
    const body = await req.json();
    if (!body || typeof body !== 'object') return fail('无效请求');
    if (path === 'players') {
      const reply = await operate(env, body);
      if (reply.ok && (body.action === 'reset' || body.action === 'rename'))
        await auditCredential(env.DB, req, body.ids?.[0] ?? body.id,
          body.action === 'reset' ? 'adminReset' : 'adminRename');
      return reply;
    }
    if (path === 'suggestions/reply') return replyToSuggestion(env.DB, body);
    if (path === 'notifications') return sendNotifications(env.DB, body);
    if (path === 'suggestions/create') {
      const { category, title, content, status } = body;
      if (!isSuggestionStatus(status) || !validSuggestion({ category, title, content, mode: 'lobby', arena: -1 }))
        return fail('请检查分类和状态，标题需 2–60 字，内容需 5–1200 字');
      const added = await env.DB.prepare(
        `INSERT INTO suggestions(player,category,title,content,mode,arena,created,status)
         VALUES(NULL,?,?,?,'lobby',-1,?,?) RETURNING id,status`,
      ).bind(category,title.trim(),content.trim(),Date.now(),status).first();
      return added ? json(added) : fail('建议未保存', 500);
    }
    if (path === 'suggestions') {
      const { id, status } = body;
      if (!Number.isSafeInteger(id) || id < 1) return fail('无效的建议编号');
      if (!isSuggestionStatus(status)) return fail('无效的处理状态');
      const saved = await env.DB.prepare(
        `UPDATE suggestions SET status=?1,
           status_updated=CASE WHEN status<>?1 THEN ?2 ELSE status_updated END
         WHERE id=?3 RETURNING id,status,status_updated AS statusUpdated`,
      )
        .bind(status, now, id)
        .first();
      return saved ? json(saved) : fail('找不到这条建议', 404);
    }
    if (path === 'players/rating/preview') return rankPreview(env.DB, body.players);
    if (path === 'players/rating') return adjustRank(env.DB, body, env.ADMIN_NAME || '管理台');
    if (path !== 'network' || !Number.isInteger(body.mb) || body.mb < 1 || body.mb > 100000000)
      return fail('无效请求');
    budget = body.mb;
  } else if (req.method === 'PUT' && path === 'origins') {
    const body = await req.json();
    if (body?.reset === true) await env.DB.prepare('DELETE FROM origin_policy').run();
    else {
      const values = body?.origins,
        allowed = new Set<string>();
      if (!Array.isArray(values) || values.length > 64) return fail('最多允许 64 个来源');
      for (const v of values) {
        if (typeof v !== 'string' || !/^https?:\/\/[^/@?#\\\s]+\/?$/i.test(v) || !URL.canParse(v))
          return fail('请输入完整的 HTTP 或 HTTPS 来源');
        allowed.add(new URL(v).origin);
      }
      await env.DB.prepare(
        'INSERT INTO origin_policy VALUES(1,?) ON CONFLICT(id) DO UPDATE SET origins=excluded.origins',
      )
        .bind(JSON.stringify([...allowed]))
        .run();
    }
  } else if (req.method !== 'GET') return fail('无效请求', 405);
  const details = /^players\/([1-9]\d*)\/details$/.exec(path);
  const history = /^players\/([1-9]\d*)\/rating$/.exec(path);
  if (history) return rankHistory(env.DB, +history[1], Number(q.before ?? Number.MAX_SAFE_INTEGER));
  if (details) return accountDetails(db, +details[1], q.before);
  switch (path) {
    case 'origins':
      return json({ defaults: defaults(env), origins: await origins(env) });
    case 'players/live':
      return json(await livePlayers(db));
    case 'players':
      return json(await listPlayers(env, q));
    case 'history':
      return json(await gameHistory(db, q));
    case 'live':
      return json(await overview());
    case 'overview':
      return json({
        ...(await overview()),
        today: await todayActivity(db),
        accounts: (await db.one<{ n: number }>('SELECT count(*) n FROM players')).n,
      });
    case 'stats': {
      const hours = ['168', '72'].includes(q.hours) ? Number(q.hours) : 24;
      const start = Math.floor(now / hour) - hours + 1;
      const peaks = new Map(
        (
          await db.many<{ hour: number; peak: number }>('SELECT * FROM hourly_online WHERE hour>=?', start)
        ).map((r) => [r.hour, r.peak]),
      );
      const { count } = await db.one<{ count: number }>(
        'SELECT count(DISTINCT player) count FROM sessions WHERE seen>?',
        now - 90000,
      );
      return json({
        count,
        points: Array.from({ length: hours }, (_, i) => ({
          time: (start + i) * hour,
          peak: peaks.get(start + i) ?? null,
        })),
        modes: await modeStats(db, hours),
        dailyActivity: await dailyActivity(db, q.month),
      });
    }
    case 'network': {
      const report = await lobby(env,'/network?server='+server);
      if (!report.ok) return fail('服务器不存在',404);
      const { rooms, traffic, servers } = await report.json<Pick<GameHeartbeat,'rooms'|'traffic'> & {servers:ServerInfo[]}>();
      if (budget !== undefined) await env.DB.prepare(
        'INSERT INTO network_budget(id,mb) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET mb=excluded.mb'
      ).bind(server,budget).run();
      return json({
        servers,
        ...(q.live === '1' ? {} : await trafficReport(db, now, rooms, server)),
        recent: zero(),
        peak: 0,
        p95: null,
        p99: null,
        rtt: null,
        ...traffic,
      });
    }
    case 'incidents': {
      const live = (await overview()).incidents ?? [];
      const rows = await db.many<GameHeartbeat['incidents'][number] & { name: string }>(
        'SELECT v.*,p.name FROM violations v JOIN players p ON v.player=p.id ORDER BY minute DESC LIMIT 100',
      );
      return json({
        incidents: rows.map((r) => ({
          ...r,
          level: live.find((i) => i.player === r.player && i.reason === r.reason)?.level ?? 0,
        })),
      });
    }
    case 'suggestions': {
      if (q.before !== undefined && (!Number.isSafeInteger(+q.before) || +q.before < 1))
        return fail('无效的建议编号');
      const order = q.order;
      if (order !== undefined && order !== 'asc' && order !== 'desc') return fail('无效的排序方式');
      if ((q.updated !== undefined) !== !!(order && q.before) ||
          (q.updated !== undefined && (!/^\d+$/.test(q.updated) || !Number.isSafeInteger(+q.updated))))
        return fail('无效的状态时间游标');
      const statuses = [...new Set(url.searchParams.getAll('status'))];
      if (!statuses.every(isSuggestionStatus)) return fail('无效的处理状态');
      const rows = await readSuggestions(env.DB, {
        limit: 31, before: q.before ? +q.before : undefined, statuses, awaiting: q.awaiting === '1',
        order, updated: q.updated !== undefined ? +q.updated : undefined,
      });
      return json({
        suggestions: rows
          .slice(0, 30)
          .map(({ mode, arena, ...item }) => ({
            ...item,
            context:
              item.player === null ? '管理台' : mode === 'lobby' ? '主页面' : modeNames[mode] + ' · ' + (arenas[arena]?.name ?? '未知地图'),
          })),
        more: rows.length > 30,
      });
    }
    default:
      return fail('未找到', 404);
  }
}

export async function admin(req: Request, env: Env) {
  const path = new URL(req.url).pathname;
  if (path === '/admin') return Response.redirect(new URL('/admin/', req.url), 302);
  const response =
    path === '/admin/'
      ? new Response(html, { headers: { 'Content-Type': 'text/html;charset=utf-8' } })
      : path === '/admin/style.css'
        ? new Response(css, { headers: { 'Content-Type': 'text/css' } })
        : path === '/admin/panel.js'
          ? new Response(js, { headers: { 'Content-Type': 'text/javascript' } })
          : path.startsWith('/admin/api/')
            ? await api(req, env)
            : fail('未找到', 404);
  response.headers.set('Cache-Control', 'no-store');
  response.headers.set(
    'Content-Security-Policy',
    "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
  );
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'no-referrer');
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  return response;
}
