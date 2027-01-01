import type { D1Database, IncomingRequestCfProperties } from '@cloudflare/workers-types';
import { query } from './sql';

export const auditLifetime = 30 * 86400000;
export const auditMinimum = 200;
export type AuditEvent =
  | 'register' | 'login' | 'change' | 'reset' | 'recovery' | 'admit'
  | 'adminReset' | 'adminRename';

// Only read the edge's client IP. Do not fall back to request bodies or a forwarding chain.
export function edgeLocation(request: Request & { cf?: Partial<IncomingRequestCfProperties> }) {
  const raw = request.headers.get('cf-connecting-ip') ?? '';
  const ipv4 = /^(?:\d{1,3}\.){3}\d{1,3}$/.test(raw) && raw.split('.').every(octet => +octet <= 255);
  const ipv6 = raw.includes(':') && /^[a-f0-9:.]{2,45}$/i.test(raw) && URL.canParse('http://[' + raw + ']/');
  const ip = ipv4 || ipv6 ? raw : null;
  const cf = ip ? request.cf : undefined;
  const country: string | undefined = cf?.country;
  function area(s: unknown) {
    return typeof s === 'string' && s.trim() && s.length <= 96 && !/\p{C}/u.test(s) ? s.trim() : null;
  }
  return {
    ip,
    country: country && /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : null,
    region: area(cf?.region),
    city: area(cf?.city),
  };
}

export async function auditCredential(db: D1Database, request: Request, player: number, event: AuditEvent) {
  const now = Date.now();
  const { ip, country, region, city } = edgeLocation(request);
  try {
    await db.batch([
      query(db, `INSERT INTO ip_audit(player,created,event,ip,country,region,city)
        VALUES(?,?,?,?,?,?,?)`, player, now, event, ip, country, region, city),
      // Sweep the writer and rotate through idle accounts using the new log ID.
      // Check the oldest entry first so recent-only accounts need no 200-row scan.
      query(db, `WITH targets(player) AS (
        SELECT ?1 UNION SELECT 1 + max(id) % (SELECT max(id) FROM players) FROM ip_audit
      ), boundaries AS MATERIALIZED (
        SELECT t.player, (SELECT id FROM ip_audit WHERE player=t.player
          ORDER BY id DESC LIMIT 1 OFFSET ?3) AS oldest_kept
        FROM targets t WHERE (SELECT created FROM ip_audit WHERE player=t.player ORDER BY id LIMIT 1) < ?2
      )
      DELETE FROM ip_audit WHERE id IN (
        SELECT a.id FROM boundaries b CROSS JOIN ip_audit a
        WHERE a.player=b.player AND a.id<b.oldest_kept AND a.created<?2 LIMIT 32
      )`, player, now - auditLifetime, auditMinimum - 1),
    ]);
  } catch {
    // The credential has already been issued. Never lose a one-time code to a failed log write.
    console.warn('账号凭据审计写入失败，请检查 D1 迁移和配额');
  }
}
