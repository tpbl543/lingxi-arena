import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { closeBulletin } from './bulletin';

// Mock the third-party widget and a challenge response at the browser boundary.
// All subsequent requests use the local test account service.
export async function checkTurnstile(browser: Browser, url: string) {
  const page = await browser.newPage({viewport:{width:844,height:390}, hasTouch:true});
  const errors: string[] = [];
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => errors.push(e.message));
  let scripts = 0;
  const completed: string[] = [];
  await page.route('https://challenges.cloudflare.com/**', route => {
    scripts++;
    return route.fulfill({ contentType:'text/javascript', body:`
      window.turnstile = {
        render(el, options) {
          const next = document.createElement('button');
          next.type = 'button';
          next.textContent = options.action;
          next.onclick = () => options.callback('local-' + options.action);
          const expire = document.createElement('button');
          expire.type = 'button';
          expire.textContent = '模拟过期';
          expire.onclick = options['expired-callback'];
          el.append(next, expire);
          return "test";
        },
        remove() {}
      };` });
  });
  let unavailable = true, registrationPosts = 0;
  let policies = 0;
  await page.route('**/profile?verification', route => route.fulfill({
    headers:{'Access-Control-Allow-Origin':url},
    status: ++policies === 1 ? 503 : 200,
    json:{enabled:policies === 2 ? ['login'] : ['login','register','reset','suggestion'],sitekey:'local-test'},
  }));
  await page.route('**/profile', async route => {
    const req = route.request();
    if (req.method() !== 'POST') return route.continue();
    const data = req.postDataJSON();
    if (data.action === 'register') registrationPosts++;
    const action = data.action === 'history' && data.login ? 'login' : data.action;
    if (!['login','register','suggestion'].includes(action) || data.trust === 'remembered')
      return route.continue();
    if (!data.turnstile) return route.fulfill({
      status:428, headers:{'Access-Control-Allow-Origin': url},
      json:{error:'需要人机验证',challenge:{sitekey:'local-test', action}},
    });
    assert.equal(data.turnstile,'local-' + action);
    if (action === 'register' && unavailable) {
      unavailable = false;
      return route.fulfill({ status:424, headers:{'Access-Control-Allow-Origin':url},
        json:{error:'人机验证服务暂不可用，请稍后重试。'} });
    }
    completed.push(action);
    const response = await route.fetch();
    if (action === 'suggestion') return route.fulfill({response});
    return route.fulfill({response,json:{...await response.json(),trust:'remembered'}});
  });
  try {
    await page.goto(url);
    await closeBulletin(page);
    assert.equal(scripts,0);
    await page.tap('#accountBtn');
    const inline = page.locator('#accountForm .humanWidget');
    const submit = page.locator('#accountForm [type=submit]');
    async function checkSubmit(label?: string) {
      await submit.filter({hasText:label ?? '请先通过人机验证'}).waitFor();
      assert.equal(await submit.textContent(),label ?? '请先通过人机验证');
      assert.equal(await submit.isDisabled(),!label);
      if (!label) assert.equal(await submit.evaluate(el => getComputedStyle(el).backgroundColor),'rgb(85, 85, 85)');
    }
    await checkSubmit();
    await page.getByText('验证加载失败，点击重试').tap();
    await checkSubmit('注册并登录');
    assert.equal(scripts,0);
    await page.reload();
    await closeBulletin(page);
    await page.tap('#accountBtn');
    await inline.getByText('register').waitFor();
    await checkSubmit();
    assert.equal(await page.locator('dialog[open]').count(),1);
    await page.tap('#accountTabs [data-action=login]');
    assert.equal(await page.locator('#modal [data-action=localHistory]').count(),0);
    assert.equal(await page.innerText('#forgotPass'),'找回密码');
    assert.ok(await page.evaluate(() => {
      const [input, reveal, reset] = ['gamePass','revealPass','forgotPass']
        .map(id => document.getElementById(id)!.getBoundingClientRect());
      return reveal.left > input.left + input.width / 2 && reveal.right <= input.right &&
        reveal.top >= input.top && reveal.bottom <= input.bottom && reset.top >= input.bottom &&
        reset.top - input.bottom < 10;
    }));
    await page.fill('#gamePass','example-pass');
    await page.tap('#revealPass');
    assert.equal(await page.getAttribute('#gamePass','type'),'text');
    await page.tap('#revealPass');
    assert.equal(await page.getAttribute('#gamePass','type'),'password');
    assert.equal(await page.inputValue('#gamePass'),'example-pass');
    await page.fill('#gamePass','');
    await checkSubmit();
    await inline.getByText('login').tap();
    await checkSubmit('登录');
    await inline.getByText('模拟过期').tap();
    await checkSubmit();
    await page.getByText('重新验证',{exact:true}).tap();
    await inline.getByText('login').tap();
    await checkSubmit('登录');
    await page.tap('#forgotPass');
    await inline.getByText('reset').waitFor();
    await page.tap('[data-action=signIn]');
    await inline.getByText('login').tap();
    await checkSubmit('登录');
    await page.tap('#accountTabs [data-action=register]');
    assert.ok(await page.locator('#forgotPass').isHidden());
    await inline.getByText('register').waitFor();
    await checkSubmit();
    await page.fill('#gameName','验证专用玩家');
    await page.fill('#gamePass','test-' + Date.now());
    await page.press('#gamePass','Enter');
    await page.locator('form#accountForm').evaluate(form => (form as HTMLFormElement).requestSubmit());
    await inline.getByText('register').tap();
    await checkSubmit('注册并登录');
    assert.equal(registrationPosts,0);
    await submit.tap();
    await page.locator('#accountError',{hasText:'服务暂不可用'}).waitFor();
    await checkSubmit();
    assert.equal(registrationPosts,1);
    assert.equal(await page.inputValue('#gameName'),'验证专用玩家');
    assert.ok(await page.inputValue('#gamePass'));
    await page.getByRole('button',{name:'register',exact:true}).tap();
    await checkSubmit('注册并登录');
    await submit.tap();
    await page.locator('#recoveryCode').waitFor();
    await page.reload();
    await closeBulletin(page);
    await page.locator('#accountBtn',{hasText:'验证专用玩家'}).waitFor();
    assert.equal(scripts,1);
    await page.evaluate(() => {
      for (const storage of [localStorage,sessionStorage]) {
        const key = Object.keys(storage).find(k => k.startsWith('lx.account.v3.'))!;
        const saved = JSON.parse(storage.getItem(key)!);
        delete saved.trust;
        storage.setItem(key,JSON.stringify(saved));
      }
    });
    await page.reload();
    await closeBulletin(page);
    await page.locator('#accountBtn',{hasText:'验证并登录'}).tap();
    await checkSubmit();
    await inline.getByText('login').tap();
    assert.equal(await page.locator('#humanCheck').count(),0);
    await page.locator('#accountBtn',{hasText:'验证专用玩家'}).waitFor();
    await page.getByRole('button', { name:'建议反馈', exact:true }).tap();
    await page.fill('#suggestionTitle','验证反馈');
    await page.fill('#suggestionContent','取消后保留草稿');
    await page.tap('#suggestionForm [type=submit]');
    await page.locator('#suggestionForm .humanStatus button',{hasText:'取消验证'}).tap();
    assert.equal(await page.inputValue('#suggestionContent'),'取消后保留草稿');
    await page.tap('#suggestionForm [type=submit]');
    await page.getByRole('button',{name:'suggestion',exact:true}).tap();
    await page.locator('#suggestionDetail').waitFor();
    await page.getByRole('button',{name:'补充信息'}).tap();
    await page.fill('#suggestionForm textarea','补充后也要验证');
    await page.tap('#suggestionForm [type=submit]');
    await page.getByRole('button',{name:'suggestion',exact:true}).tap();
    await page.locator('.suggestionReply.mine p', {hasText:'补充后也要验证'}).waitFor();
    assert.deepEqual(completed,['register','login','suggestion','suggestion']);
    assert.deepEqual(errors,[]);
  } finally {
    await page.close();
  }
}
