import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAccountClient } from '../src/account-client';

test('仅交互请求触发人机验证，重试使用独立字段且保留会话', async () => {
  const actions: string[] = [];
  const u = {name:'游戏玩家', key:'a'.repeat(64)};
  const api = createAccountClient('https://arena.test/profile', async (_,init) => {
    const data = JSON.parse(String(init!.body));
    const action = data.action === 'history' ? 'login' : 'suggestion';
    if (!data.turnstile) return Response.json({challenge:{sitekey:'test',action},error:'请验证'},{status:428});
    assert.equal(data.turnstile,'check-' + action);
    if (action === 'login') return Response.json({name:u.name, session:'my-session',trust:'trusted'});
    assert.equal(data.token,'my-session');
    assert.equal(data.key,undefined);
    return Response.json({ok:true,id:1});
  }, undefined, undefined, async (_, action) => { actions.push(action); return 'check-' + action; });
  await assert.rejects(api.call(u,'history',{login:true}),{status:428});
  const page = await api.enterAccount(u,false,()=>true,()=>{});
  assert.equal(page.trust,'trusted');
  assert.equal((await api.call(u,'suggestion',{},()=>true)).id,1);
  assert.deepEqual(actions,['login','suggestion']);
});

test('取消或关闭人机验证后不再发送登录请求', async () => {
  let count = 0;
  const api = createAccountClient('https://arena.test/profile', async () => {
    count++;
    return Response.json({challenge:{sitekey:'test',action:'login'}},{status:428});
  },undefined,undefined,async () => { throw Error('取消验证'); });
  await assert.rejects(api.enterAccount({name:'游戏玩家',key:'k'},false,()=>true,()=>{}),/取消验证/);
  assert.equal(count,1);
});
