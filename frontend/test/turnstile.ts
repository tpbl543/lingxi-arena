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
          el.append(next);
          return "test";
        },
        remove() {}
      };` });
  });
  let unavailable = true, registrationPosts = 0;
  await page.route('**/profile?verification', route => route.fulfill({
    headers:{'Access-Control-Allow-Origin':url},
    json:{enabled:['login','register','reset','suggestion'],sitekey:'local-test'},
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
    await inline.getByText('register').waitFor();
    assert.equal(await page.locator('dialog[open]').count(),1);
    await page.tap('#accountTabs [data-action=login]');
    await inline.getByText('login').waitFor();
    await page.tap('#forgotPass');
    await inline.getByText('reset').waitFor();
    await page.tap('[data-action=signIn]');
    await inline.getByText('login').waitFor();
    await page.tap('#accountTabs [data-action=register]');
    await inline.getByText('register').waitFor();
    await page.fill('#gameName','验证专用玩家');
    await page.fill('#gamePass','test-' + Date.now());
    await inline.getByText('register').tap();
    await page.tap('#accountForm [type=submit]');
    await page.locator('#accountError',{hasText:'服务暂不可用'}).waitFor();
    assert.equal(registrationPosts,1);
    assert.equal(await page.inputValue('#gameName'),'验证专用玩家');
    assert.ok(await page.inputValue('#gamePass'));
    await page.tap('#accountForm [type=submit]');
    await page.getByRole('button',{name:'register',exact:true}).tap();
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
