import { download, target } from './release';
import { digest } from './profile/auth';
import { loadouts } from './profile/collection';
import { articleBytes } from '../../shared/publications';
import { routes } from '../../shared/routes';
import { profileRequest } from './profile';
import { admin } from './admin';
import { heartbeat, lobby, origins } from './control';
import { settle } from './settle';
import type { Env } from './env';
export { Auth } from './profile/auth-worker';
export { Lobby } from './lobby';

function authorized(req: Request, token?: string) {
  if (!token || token.length < 32) return false;
  const header = req.headers.get('authorization') ?? '';
  const expected = 'Bearer ' + token;
  if (header.length !== expected.length) return false;
  let delta = 0;
  for (let i = 0; i < expected.length; i++) delta |= expected.charCodeAt(i) ^ header.charCodeAt(i);
  return delta === 0;
}

async function route(req: Request, env: Env) {
  const { pathname: path } = new URL(req.url);
  const error = (status: number, message = '无效请求') => Response.json({ error: message }, { status });
  if (path === '/healthz') return Response.json({ ok: true });
  if (path === '/admin' || path.startsWith('/admin/')) {
    if (path.startsWith('/admin/api/')) {
      if (env.ADMIN_TOKEN === env.GAME_SECRET || !authorized(req, env.ADMIN_TOKEN))
        return error(401, '管理密钥无效');
      const length = req.headers.get('content-length');
      // The editor sends a small envelope with kind, visibility, id and revision.
      const max = path === '/admin/api/publications' ? articleBytes + 1024
        : path === '/admin/api/players/rating' ? 65536 : 16384;
      if (req.method !== 'GET' && (!length || +length > max)) return error(413);
    }
    return admin(req, env);
  }
  if (path.startsWith('/internal/')) {
    if (req.method !== 'POST' || authorized(req, env.ADMIN_TOKEN)) return error(403);
    let server: number | undefined;
    if (authorized(req, env.GAME_SECRET)) server = 1;
    else {
      const key = req.headers.get('authorization')?.match(/^Bearer (lxg_[a-f0-9]{64})$/)?.[1];
      if (!key) return error(403);
      const result = await lobby(env,'/resolve',{hash:await digest(key)});
      server = (await result.json<{server?:number}>()).server;
      if (!server) return error(403);
    }
    const length = req.headers.get('content-length');
    if (!length || +length > 1048576) return error(413);
    const data = await req.json();
    if (path === '/internal/release') return download(data?.id);
    if (path === '/internal/heartbeat') return heartbeat(env, data, server, target);
    if (path === '/internal/redeem') return lobby(env, path, {server,ticket:data?.ticket,generation:data?.generation});
    if (path === '/internal/loadouts') {
      if (typeof data !== 'number' || !Number.isSafeInteger(data) || data < 1) return error(400);
      return Response.json(await loadouts(env.DB, data));
    }
    if (path === '/internal/settle') {
      return settle(env.DB, data, async (matchId) => {
        const queued = await lobby(env, '/public-match', { server, matchId });
        if (!queued.ok) throw Error('Missing match context');
        return queued.json<number[] | null>();
      });
    }
    return error(404);
  }
  if (path !== routes.rooms && path !== routes.profile && path !== routes.cards) return error(404);
  const origin = req.headers.get('origin');
  if (
    !(req.method === 'GET' && !origin && (path === routes.cards ||
      (path === routes.profile && ['publications','verification'].some(key => new URL(req.url).searchParams.has(key))))) &&
    (!origin || !(await origins(env)).includes(origin))
  )
    return error(403);
  if (path === routes.rooms) {
    if (req.method !== 'GET' || req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return error(426);
    // Never forward an external path to the object's internal control API.
    return lobby(env, routes.rooms, undefined, req);
  }
  const cors = (res: Response) => {
    res.headers.set('Cache-Control', 'no-store');
    res.headers.set('Vary', 'Origin');
    if (origin) res.headers.set('Access-Control-Allow-Origin', origin);
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type');
    return res;
  };
  if (req.method === 'OPTIONS') return cors(new Response(null, { status: 204 }));
  if (!['GET', 'POST'].includes(req.method)) return cors(error(405));
  if (req.method === 'POST') {
    const max = path === routes.cards ? 222000 : 8192;
    const length = req.headers.get('content-length');
    if (!length || Number(length) > max) return cors(error(413));
  }
  return cors(await profileRequest(req, env));
}

export default {
  async fetch(request: Request, env: Env) {
    try {
      return await route(request, env);
    } catch (e) {
      const status =
        e instanceof SyntaxError || (e instanceof Error && 'statusCode' in e && e.statusCode === 400)
          ? 400
          : 500;
      return Response.json({ error: status === 400 ? '无效请求' : '服务暂时不可用' }, { status });
    }
  },
};
