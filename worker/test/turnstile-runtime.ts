// Wrangler test entry only. Construct the actual subrequest in workerd, including redirect
// and timeout options, without sending a secret, token or network request to Cloudflare.
import app from '../src/index';
import type { Env } from '../src/env';
import { verifyTurnstile } from '../src/profile/turnstile';
export { Auth, Lobby } from '../src/index';

export default {
  async fetch(req: Request, env: Env) {
    if (new URL(req.url).pathname !== '/test-siteverify') return app.fetch(req, env);
    const valid = await verifyTurnstile('fixture', 'game.example', 'login', 'local-token', null, async (url, init) => {
      const request = new Request(url, init);
      if (request.method !== 'POST' || request.redirect !== 'manual' ||
          (await request.formData()).get('response') !== 'local-token') throw Error('Invalid Siteverify request');
      return Response.json({success:true, hostname:'game.example', action:'login'});
    });
    return Response.json({ valid });
  },
};
