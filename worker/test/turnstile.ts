import assert from 'node:assert/strict';
import { checks } from '../../shared/turnstile';
import type { Env } from '../src/env';
import { challenge, receipt, verifyTurnstile } from '../src/profile/turnstile';
import { startLocal } from './local';

export async function testTurnstile(origin: string) {
  const admin = crypto.randomUUID();
  const name = '验证玩家', key = 'a'.repeat(64);
  const app = await startLocal({origin, admin, verify: true, deferGame: true});
  try {
    const formPolicy = () => fetch(app.endpoint + '/profile?verification', { headers: { origin } });
    assert.deepEqual(await (await formPolicy()).json(), {enabled:checks,sitekey:'local-test'});
    assert.equal((await fetch(app.endpoint + '/profile?verification')).status,200);
    assert.equal((await fetch(app.endpoint + '/profile?verification', {headers:{origin:'https://unlisted.example'}})).status,403);
    const runtime = await fetch(app.endpoint + '/test-siteverify');
    assert.equal(runtime.status,200);
    assert.deepEqual(await runtime.json(),{valid:true});
    const policy = (enabled?: unknown, auth = admin) => fetch(app.endpoint + '/admin/api/turnstile', {
      method: enabled === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + auth },
      body: enabled === undefined ? undefined : JSON.stringify({enabled}),
    });
    const act = (action: string, fields = {}) => fetch(app.endpoint + '/profile', {
      method: 'POST', headers: { origin }, body: JSON.stringify({name, key, action, ...fields}),
    });
    assert.equal((await policy([], crypto.randomUUID())).status,401);
    assert.equal((await policy(['extra'])).status,400);
    assert.deepEqual(await (await policy()).json(), {configured:true,enabled:checks});
    for (const action of ['history','register','reset','admit','training','change']) {
      const res = await act(action);
      assert.equal(res.status,428);
      const expected = action === 'register' || action === 'reset' ? action : 'login';
      assert.deepEqual((await res.json()).challenge,{sitekey:'local-test',action:expected});
    }
    assert.equal((await act('history',{turnstile:'x'.repeat(2049)})).status,400);
    assert.equal((await policy([])).status,200);
    assert.deepEqual(await (await formPolicy()).json(), {enabled:[]});
    assert.equal((await policy(['suggestion'])).status,200);
    const signup = await act('register',{login:true});
    assert.equal(signup.status,200);
    const {session} = await signup.json();
    assert.ok(session);
    const auth = { token:session, key:undefined };
    const data = { ...auth, suggestion:{category:'其他',mode:'lobby',arena:-1,title:'反馈测试',content:'这是一条测试建议'} };
    const feedback = await act('suggestion',data);
    assert.equal(feedback.status,428);
    assert.equal((await feedback.json()).challenge.action,'suggestion');
    assert.equal((await act('mySuggestions',auth)).status,200);
    await policy(['login']);
    assert.equal((await act('history',auth)).status,200);
    assert.equal((await act('history',{login:true})).status,428);
    assert.equal((await act('suggestion',data)).status,200);
    assert.equal((await act('suggestion',{suggestion:data.suggestion})).status,401);
  } finally {
    await app.stop();
  }
  const req = new Request(origin + '/profile',{headers:{origin}});
  const env = {
    AUTH: { idFromName: () => '', get: () => ({fetch: async () => Response.json(checks)}) },
    TURNSTILE_SITE_KEY:'local-test', TURNSTILE_SECRET:'test', TURNSTILE_TRUST_KEY:crypto.randomUUID(),
  } as unknown as Env;
  const now = Date.now(), body = { action:'history', name, key, login:true };
  const trust = await receipt(env.TURNSTILE_TRUST_KEY!,origin,body,now);
  assert.equal(await challenge(req,env,{...body, trust},now),false);
  for (const [data,time] of [
    [{...body, trust, key:'b'.repeat(64)},now], [{...body, trust, name:'其他玩家'},now],
    [{...body, trust},now + 7 * 86400000], [{...body,trust,action:'suggestion'},now],
  ] as const) {
    const result = await challenge(req,env,data,time);
    assert.ok(result instanceof Response && result.status === 428);
  }
  await assert.rejects(verifyTurnstile('test', 'game.example', 'login', 'once', null,
    async () => Response.redirect('https://example.org/')), /验证服务暂不可用/);
  const target = { success:true, hostname:'game.example', action:'login' };
  for (const delta of [{}, {success:false}, {hostname:'another.example'}, {action:'register'}]) {
    const result = await verifyTurnstile('test-secret',target.hostname,'login','test-token',null,async (url,init) => {
      assert.equal(url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
      assert.equal(init?.redirect, 'manual');
      assert.equal((init?.body as URLSearchParams).get('response'),'test-token');
      return Response.json({...target,...delta});
    });
    assert.equal(result,Object.keys(delta).length === 0);
  }
}
