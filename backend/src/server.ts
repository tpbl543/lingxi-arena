import Fastify from 'fastify';
import { openDatabase } from './database';
import { profile } from './accounts';
import { listenRooms } from './rooms';
export function createServer(options: { file: string; origins: string[]; adminId?: string; adminName?: string }) {
  const app = Fastify({ bodyLimit: 4096 });
  const db = openDatabase(options.file);
  const allowed = new Set(options.origins.filter((origin) => origin && origin !== 'null'));
  const admissions = new Map<string, { playerId: number; expires: number }>();
  const stop = listenRooms(app.server, allowed, token => {
    const pass = admissions.get(token);
    admissions.delete(token);
    if (!pass || pass.expires <= Date.now()) return;
    return db.one<{ id: number }>('SELECT id FROM players WHERE id=? AND disabled=0', pass.playerId)?.id;
  });
  app.addHook('preClose', async () => stop());
  app.addHook('onClose', async () => db.raw.close());
  app.get('/healthz', async () => ({ ok: true }));
  app.addHook('onRequest', async (req, reply) => {
    if (req.routeOptions.url !== '/profile' && req.routeOptions.url !== '/cards') return;
    if (req.method === 'GET' && !req.headers.origin) return;
    const origin = req.headers.origin;
    if (!origin || !allowed.has(origin)) return reply.code(403).send({ error: '请从游戏主页重新打开后登录。' });
    reply.headers({
      'Access-Control-Allow-Origin': origin,
      Vary: 'Origin',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
  });
  app.options('/profile', async (_, reply) => reply.code(204).send());
  app.options('/cards', async (_, reply) => reply.code(204).send());
  app.get<{ Querystring: { since?: string } }>('/cards', async (req, reply) => {
    const since = Number(req.query.since || 0);
    if (!Number.isSafeInteger(since) || since < 0) return reply.code(400).send({ error: '无效版本' });
    const cards = db.many('SELECT p,alias,ability,image,revision FROM character_cards WHERE revision>? ORDER BY revision', since);
    return reply.header('Cache-Control', 'no-store').send({ cards });
  });
  for (const path of ['/profile', '/cards']) {
    app.post<{ Body: Parameters<typeof profile>[1] }>(path, { bodyLimit: path === '/cards' ? 222000 : 8192 }, async (req, reply) => {
      let body = req.body;
      if (typeof body === 'string') {
        try {
          body = JSON.parse(body);
        } catch {
          return reply.code(400).send({ error: '格式错误' });
        }
      }
      if ((path === '/cards') !== (body?.action === 'publish'))
        return reply.code(400).send({ error: '无效请求' });
      const r = await profile(
        { DB: db, ADMIN_PLAYER_ID: options.adminId, ADMIN_PLAYER_NAME: options.adminName },
        body,
        req.ip,
      );
      if (body?.action === 'admit' && r.status === 200 && 'playerId' in r.value && typeof r.value.playerId === 'number') {
        const now = Date.now();
        for (const [key, pass] of admissions) if (pass.expires <= now) admissions.delete(key);
        if (admissions.size >= 2048) return reply.code(429).send({ error: '请稍后重试' });
        const admission = crypto.randomUUID();
        admissions.set(admission, { playerId: r.value.playerId, expires: now + 30000 });
        return reply.send({ admission });
      }
      return reply.code(r.status).send(r.value);
    });
  }
  return app;
}
