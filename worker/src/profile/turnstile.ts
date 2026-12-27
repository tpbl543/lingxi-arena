import { checkFor, validChecks, type Check, type VerificationPolicy } from '../../../shared/turnstile';
import type { Action } from '../../../shared/accounts';
import type { Env } from '../env';
import { fail, json } from './auth';

export async function policy(env: Env, update?: unknown): Promise<VerificationPolicy> {
  if (!env.TURNSTILE_SITE_KEY) return { configured: false, enabled: [] };
  const stub = env.AUTH.get(env.AUTH.idFromName('password'));
  const res = await stub.fetch('https://auth/turnstile', update === undefined
    ? {} : { method: 'POST', body: JSON.stringify(update) });
  if (!res.ok) throw Error('读取人机验证设置失败');
  const enabled = await res.json();
  if (!validChecks(enabled)) throw Error('人机验证设置无效');
  return { configured: true, enabled };
}

export async function editPolicy(req: Request, env: Env) {
  if (req.method === 'GET') return json(await policy(env));
  if (req.method !== 'POST') return fail('无效请求', 405);
  const data = await req.json().catch(() => null) as { enabled?: unknown } | null;
  if (!env.TURNSTILE_SITE_KEY || !validChecks(data?.enabled)) return fail('请检查人机验证配置');
  return json(await policy(env, data.enabled));
}

// A short-lived receipt only waives the login challenge. The normal account
// verifier is always checked. Never use the widget secret as a signing key.
const encoder = new TextEncoder();
const lifetime = 7 * 86400000;
const signingKey = (secret: string) => crypto.subtle.importKey(
  'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign','verify'],
);
function payload(origin: string, name: string, key: string, until: number) {
  return encoder.encode(JSON.stringify([origin, name.toLowerCase(), key, until]));
}
export async function receipt(secret: string, origin: string, body: Action, now: number) {
  const until = now + lifetime;
  const key = body.action === 'change' ? body.nextKey! : body.key;
  const signature = await crypto.subtle.sign('HMAC', await signingKey(secret), payload(origin, body.name, key, until));
  return until + '.' + btoa(String.fromCharCode(...new Uint8Array(signature)));
}

async function trusted(secret: string, origin: string, body: Action, now: number) {
  if (typeof body.trust !== 'string' || !/^\d{13}\.[a-zA-Z0-9+/]{43}=$/.test(body.trust)) return false;
  const [timestamp, mac] = body.trust.split('.');
  const until = Number(timestamp);
  if (until <= now || until > now + lifetime) return false;
  return crypto.subtle.verify('HMAC', await signingKey(secret), Uint8Array.from(atob(mac), c => c.charCodeAt(0)),
    payload(origin, body.name, body.key, until));
}

export async function verifyTurnstile(
  secret: string, hostname: string, action: Check, response: string, ip: string | null, send = fetch,
) {
  const form = new URLSearchParams({ secret, response });
  if (ip) form.set('remoteip', ip);
  const result = await send('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    // This workerd compatibility date only supports manual/follow. Never forward the secret.
    method: 'POST', body: form, redirect: 'manual', signal: AbortSignal.timeout(8000),
  });
  if (!result.ok) throw Error('验证服务暂不可用');
  const check = await result.json() as { success?: boolean; hostname?: string; action?: string };
  return check.success === true && check.hostname === hostname && check.action === action;
}

// Must run before any password check or account mutation. All key-based
// actions are covered even when the caller omits the login flag.
export async function challenge(req: Request, env: Env, body: Action, now: number): Promise<Response | boolean> {
  if (!env.TURNSTILE_SITE_KEY || (body.token && body.action !== 'suggestion')) return false;
  const { enabled } = await policy(env);
  if (!enabled.length) return false;
  const secret = env.TURNSTILE_SECRET, key = env.TURNSTILE_TRUST_KEY;
  const origin = req.headers.get('origin');
  if (!origin || !secret || !key || key.length < 32) return fail('人机验证配置不完整', 503);
  const action = checkFor(body.action);
  if (action === 'login' && await trusted(key, origin, body, now)) return body.action === 'change';
  // Suggestions can use a live session or a previously verified credential.
  // A suggestion token must never serve as a password challenge.
  if (action === 'suggestion' && !body.token && enabled.includes('login') && !await trusted(key, origin, body, now))
    return fail('请先重新登录再提交建议', 401);
  if (!enabled.includes(action)) return false;
  if (!body.turnstile) return json({
    error: '需要人机验证，请刷新网页后重试。', challenge: { sitekey: env.TURNSTILE_SITE_KEY, action },
  }, 428);
  if (typeof body.turnstile !== 'string' || body.turnstile.length > 2048)
    return fail('人机验证凭据无效，请重新验证。');
  try {
    const ok = await verifyTurnstile(secret, new URL(origin).hostname, action, body.turnstile,
      req.headers.get('cf-connecting-ip'));
    return ok ? true : fail('人机验证未通过或已过期，请重试。', 422);
  } catch {
    return fail('人机验证服务暂不可用，请稍后重试。', 424);
  }
}
