import type { D1Database, DurableObjectNamespace } from '@cloudflare/workers-types';

export interface Env {
  DB: D1Database;
  AUTH: DurableObjectNamespace;
  LOBBY: DurableObjectNamespace;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_TRUST_KEY?: string;
  ADMIN_ID?: string;
  ADMIN_NAME?: string;
  ADMIN_TOKEN?: string;
  GAME_SECRET?: string;
  GAME_URL?: string;
  FRONTEND_ORIGINS?: string;
}
