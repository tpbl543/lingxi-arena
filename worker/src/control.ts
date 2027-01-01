import { validBuild, validHome } from '../../shared/releases';
import type { Release } from '../../shared/releases';
import { validResources } from '../../shared/monitor';
import { rules } from '../../shared/simulation/version';
import type { Env } from './env';
import type { GameHeartbeat } from '../../shared/cloud';

export function lobby(env: Env, path: string, data?: unknown, upgrade?: Request) {
  const stub = env.LOBBY.get(env.LOBBY.idFromName('arena'));
  return stub.fetch(
    'https://lobby' + path,
    upgrade
      ? { headers: { Upgrade: 'websocket' } }
      : data === undefined
        ? {}
        : { method: 'POST', body: JSON.stringify(data) },
  );
}
export async function invites(env: Env, id: number) {
  return (await lobby(env, '/invites', { id })).json<{ name: string; code: string }[]>();
}
export async function kick(env: Env, id: number) {
  await lobby(env, '/kick', { id });
}
export function defaults(env: Env) {
  return (env.FRONTEND_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173,https://tpbl543.github.io')
    .split(',')
    .map((s) => s.trim());
}
export async function origins(env: Env): Promise<string[]> {
  const row = await env.DB.prepare('SELECT origins FROM origin_policy WHERE id=1').first<string>('origins');
  return row ? JSON.parse(row) : defaults(env);
}

export async function heartbeat(env: Env, data: GameHeartbeat, server: number, target?: Release) {
  if (
    !data ||
    (data.manualBuild !== undefined && (data.managed !== undefined || !validBuild(data.manualBuild))) ||
    (data.managed === undefined ? data.rules !== rules :
      !validHome(data.managed) || !Number.isSafeInteger(data.rules) || data.rules < 1) ||
    !Array.isArray(data.rooms) ||
    !Array.isArray(data.directory) ||
    !Array.isArray(data.incidents) ||
    !Number.isFinite(data.uptime) ||
    data.rooms.length > 200 ||
    data.rooms.some(r => !r ||
      (data.managed ? !validBuild(r.generation) || !Number.isSafeInteger(r.rules) || (r.rules ?? 0) < 1 :
        r.generation !== undefined || r.rules !== undefined) || !/^[A-Z2-9]{8}$/.test(r.code) || !Array.isArray(r.players) ||
      r.players.some(p=>!p || !Number.isInteger(p.slot)) || !Number.isInteger(r.online) || r.online < 0) ||
    data.directory.length > data.rooms.length ||
    data.directory.some(r => !r || !data.rooms.some(room => room.code === r.code)) ||
    (data.traffic && !Array.isArray(data.traffic.buckets))
  )
    return Response.json({ error: '无效的游戏服心跳' }, { status: 400 });
  if (!data.resources || !validResources(data.resources)) delete data.resources;
  const db = env.DB,
    batch = [];
  const buckets = data.traffic?.buckets ?? [];
  if (buckets.length) {
    batch.push(
      db
        .prepare(
          `INSERT INTO network_hour(server,hour,kind,mode,room,up,down,rx,tx) SELECT ?,
      value->>'hour',value->>'kind',value->>'mode',value->>'room',
      value->>'up',value->>'down',value->>'rx',value->>'tx' FROM json_each(?) WHERE true
      ON CONFLICT DO UPDATE SET up=up+excluded.up, down=down+excluded.down,rx=rx+excluded.rx,tx=tx+excluded.tx`,
        )
        .bind(server,JSON.stringify(buckets)),
    );
    data.traffic!.buckets = [];
  }
  if (data.incidents.length) {
    const events = JSON.stringify(data.incidents);
    batch.push(
      db
        .prepare(
          `INSERT INTO violations SELECT value->>'player',value->>'reason',value->>'minute',value->>'hits'
      FROM json_each(?) WHERE true ON CONFLICT DO UPDATE SET hits=hits+excluded.hits`,
        )
        .bind(events),
      db
        .prepare(
          `UPDATE players SET banned_until=max(banned_until,j.until)
      FROM (SELECT value->>'player' pid,max(value->>'banUntil') until FROM json_each(?) GROUP BY pid) j
      WHERE players.id=j.pid AND j.until IS NOT NULL`,
        )
        .bind(events),
      db.prepare('DELETE FROM violations WHERE minute<?').bind(Math.floor(Date.now() / 60000) - 43200),
    );
  }
  if (batch.length) await db.batch(batch);
  const res = await lobby(env, '/internal/heartbeat', { server,heartbeat:data });
  if (!res.ok) return new Response(null, { status: res.status });
  return Response.json({ ...(await res.json<{ kick: number[] }>()), origins: await origins(env), target: data.managed ? target : undefined });
}
