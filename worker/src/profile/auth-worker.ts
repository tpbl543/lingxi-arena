import type { DurableObjectState } from '@cloudflare/workers-types';
import { checks, validChecks, type Check } from '../../../shared/turnstile';
import { validKey } from '../../../shared/accounts';

// Accessible only through the AUTH binding. One DO keeps PBKDF2 off
// the HTTP Worker's CPU budget. No credential is put in the URL or storage.
export class Auth {
  constructor(private readonly ctx: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === '/turnstile') {
      const storage = this.ctx.storage.kv;
      if (request.method === 'POST') {
        const value = await request.json();
        if (!validChecks(value)) return new Response(null, {status: 400});
        storage.put('turnstile', value);
      }
      return Response.json(storage.get<Check[]>('turnstile') ?? checks);
    }
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/derive')
      return new Response(null, { status: 404 });
    const body = await request.json().catch(() => null);
    if (!validKey(body?.key) || typeof body.salt !== 'string' || !body.salt || body.salt.length > 128)
      return new Response(null, { status: 400 });

    const encoder = new TextEncoder();
    const base = await crypto.subtle.importKey('raw', encoder.encode(body.key), 'PBKDF2', false, [
      'deriveBits',
    ]);
    const proof = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', iterations: 100000, salt: encoder.encode(body.salt) },
      base,
      256,
    );
    return new Response(proof, { headers: { 'Cache-Control': 'no-store' } });
  }
}
