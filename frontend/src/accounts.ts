import { book, refreshCollection } from './loadout';
import type { ReadBatch } from '../../shared/publications';
import type {CollectionPage,CollectionCommand} from '../../shared/collection';
import { selectRoomAccount } from './network';
import { resumeGame } from './online';
import { loadControls, touchDevice } from './control-profile';
import { giftRecord } from './gift-score';
import { cityRecord } from './city-score';
import { mvpBadge, performanceCharts, recordSummary } from './records';
import { uploads } from './rtc/uploads';
import { activityTracker } from './game-activity';
import { bindAccountFrames, type LoadFestival } from './festival';
import { portraitRing, tint } from './render/regalia';
import { plain } from '../../shared/festival';
import type { Settlement } from './settlement';
import { openCareer } from './career';
import { cacheHeroes, cacheOutfit, localHero } from './render/mastery';
import { pref, save } from './preferences';
import { isMode, modeNames } from '../../shared/modes';
import { prepareChecks, takeReady, verifyHuman } from './turnstile';
import { createAccountClient, accountError, type Account } from './account-client.ts';
import {
  isSuggestionStatus, suggestionStatuses, validName, type HistoryPage, type NotificationPage,
  type FollowUp, type Suggestion, type SuggestionPage,
} from '../../shared/accounts.ts';
type AccountFields = HTMLFormControlsCollection &
  Record<'pass' | 'repeat' | 'nickname' | 'current' | 'code', HTMLInputElement>;
import { $, back, selected, challengePlayer, button, icon, show, state, setState, groupInvite } from './app.ts';
import { arenas } from '../../shared/maps.ts';
import type { Card } from '../../shared/cards.ts';
import { portrait } from './render/lineup';
import { cardLabel, players, fillCanvas } from './portraits.ts';
import { endpoints,configReady,credentialOrigin,storageScope } from './config.ts';
const positive = (value: number) => Number.isSafeInteger(value) && value > 0;
function validSuggestions({ suggestions, more }: SuggestionPage) {
  return typeof more === 'boolean' && Array.isArray(suggestions) && (!more || suggestions.length > 0) &&
    suggestions.every(item => item && positive(item.id) && positive(item.created) &&
      typeof item.title === 'string' && typeof item.content === 'string' && typeof item.category === 'string' &&
      isSuggestionStatus(item.status) && (item.mode === 'lobby' || isMode(item.mode)) && Number.isInteger(item.arena) &&
      (item.replies === undefined || (Array.isArray(item.replies) && item.replies.every(reply =>
        reply && (reply.author === 'player' || reply.author === 'admin' || reply.author === undefined) &&
        typeof reply.body === 'string' && positive(reply.created)))));
}
function validNotifications({ notifications, more, unread }: NotificationPage) {
  return typeof more === 'boolean' && Number.isSafeInteger(unread) && unread >= 0 &&
    Array.isArray(notifications) && (!more || notifications.length > 0) && notifications.every(item =>
      item && positive(item.id) && positive(item.created) && typeof item.title === 'string' &&
      typeof item.body === 'string' && typeof item.read === 'boolean' &&
      (item.suggestionId === undefined || positive(item.suggestionId)));
}
function profiles() {
  const { credential, restoreAccount, nickname, call, enterAccount, registerBatch, batchEntries, random, hex } =
    createAccountClient(endpoints.profile,undefined,undefined,credentialOrigin,verifyHuman,takeReady);
  let look=plain();
  let session = '', timer = 0;
  let playerId: number | undefined;
  let unread = 0;
  let readThrough = 0;
  const readIds = new Set<number>();
  function notificationCount(count = 0) {
    unread = positive(count) ? count : 0;
    window.dispatchEvent(new CustomEvent<number>('notification-count', { detail: unread }));
  }
  function notificationSession(count?: number) {
    readThrough = 0;
    readIds.clear();
    notificationCount(count);
  }
  const tracker = activityTracker(() => void pulse());
  let renewing = '';
  async function pulse(leave = false, token = session) {
    if (!token) return;
    const activity = leave ? undefined : tracker.pending();
    const outstanding = unread;
    try {
      const res = await fetch(endpoints.profile, {
        method:'POST', credentials:'omit', redirect:'error', keepalive:leave,
        body: JSON.stringify({ action:'pulse', token, leave, activity }), signal:AbortSignal.timeout(10000),
      });
      if (leave || !res.ok) return;
      const { ok, unreadNotifications } = await res.json();
      if (session !== token || !user) return;
      if (ok) {
        if (unread === outstanding && Number.isSafeInteger(unreadNotifications) && unreadNotifications !== unread) {
          if (unreadNotifications > unread && !document.hidden) void refreshCollection();
          notificationCount(unreadNotifications);
        }
        return tracker.acknowledge(activity);
      }
      if (renewing === token) return;
      renewing = token;
      try {
        const page = await call(user,'history',{login:true});
        if (session !== token) {
          if (page.session) void pulse(true, page.session);
          return;
        }
        session = page.session || '';
        notificationSession(page.unreadNotifications);
        tracker.newSession();
      } finally {
        if (renewing === token) renewing = '';
      }
    } catch (caught) {
      const { status } = accountError(caught);
      if (session === token && (status === 401 || status === 403 || status === 428)) {
        clearInterval(timer);
        session = '';
        queue?.stop();
        queue=undefined;
        user = null;selectRoomAccount();loadControls();cacheOutfit();
        notificationSession();
        cacheHeroes();
        window.dispatchEvent(new Event('card-access'));
        update();
      }
    }
  }
  let queue: ReturnType<typeof uploads> | undefined;
  function stopTracking(){
    queue?.stop();
    queue=undefined;
    clearInterval(timer);
    void pulse(true);
    session='';
  }
  function signedIn(u: Account, page: HistoryPage) {
    stopTracking();
    if (page.trust) u.trust = page.trust;
    playerId = page.playerId;
    selectRoomAccount(playerId,page.roomCode);
    window.addEventListener('pagehide', stopTracking);
    session = page.session || '';
    if(session) timer=window.setInterval(()=>void pulse(),30000);
    u.manager = page.manager === true;
    user = u;
    notificationSession(page.unreadNotifications);
    tracker.newSession();
    const localKeys = !touchDevice && !page.keyboardLayouts
      ? 'lx.controls.keyboard.' + storageScope.profile + '/' + (playerId ?? u.name.toLowerCase()) : undefined;
    loadControls(page.controls, async controls => {
      if (user !== u || !(await call(u,'controls',{controls})).ok) throw Error('配置保存失败，请重试。');
    }, localKeys, !!page.multiBindings);
    look=page.look??plain();
    cacheOutfit(u.name,look,page.crystals);
    cacheHeroes(page.heroes);
    if (playerId) queue = uploads(storageScope.profile + '/' + playerId + '/' + u.name.toLowerCase(), async direct =>
      user === u && (await call(u,'direct',{direct})).ok === true);
    window.dispatchEvent(new Event('card-access'));
  }
  let user: Account | null=null;
  const sessionKey = 'lx.account.v3.' + storageScope.profile;
  const knownAccount = 'hasAccount.' + storageScope.profile;
  function remember(u: Account) {
    const session = JSON.stringify({ name: u.name, key: u.key, trust: u.trust });
    try { localStorage.setItem(sessionKey, session); } catch {}
    try { sessionStorage.setItem(sessionKey, session); } catch {}
    save(knownAccount, '1');
  }
  async function restore() {
    if (!endpoints.profile) return false;
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(sessionKey) || sessionStorage.getItem(sessionKey) || 'null');
    } catch {}
    const u = await restoreAccount(saved);
    if (!u) return false;
    const btn = $('#accountBtn');
    if (btn) {
      btn.textContent = '正在恢复登录…';
      btn.title = '正在验证账号会话';
    }
    let lastError: ReturnType<typeof accountError> | undefined;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt && state !== 'lobby') {
        update();
        return false;
      }
      try {
        const page = await call(u, 'history', { login: true });
        signedIn(u, page);
        if (page.trust) remember(u);
        update();
        return true;
      } catch (caught) {
        const e = accountError(caught);
        lastError = e;
        if (e.status === 428 || e.status === 422 || e.status === 424) break;
        if (e.status === 401 || e.status === 403) {
          try {
            sessionStorage.removeItem(sessionKey);
            localStorage.removeItem(sessionKey);
          } catch {}
          break;
        }
        if (attempt < 2) await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
      }
    }
    if (btn) {
      btn.textContent = lastError?.status === 428 ? '验证并登录' : '恢复登录失败 · 点击重试';
      btn.title = lastError?.message || '账号服务暂时不可用';
      btn.onclick = async event => {
        event.stopPropagation();
        btn.onclick = null;
        if (lastError?.status === 428) {
          btn.textContent = '注册 / 登录';
          menu(false, back, u);
          return;
        }
        btn.textContent = '正在恢复登录…';
        const ok = await restore();
        if (!ok) {
          btn.textContent = '注册 / 登录';
          btn.onclick = null;
        }
      };
    }
    return false;
  }
  function update() {
    const btn = $('#accountBtn');
    btn.onclick = null;
    tint(btn,user?look:undefined);
    btn.textContent = user ? '' : '注册 / 登录';
    if (user) {
      const name = document.createElement('span');
      name.className = 'playerName';
      name.textContent = user.name;
      btn.append(name);
      btn.insertAdjacentHTML('afterbegin', portraitRing(look.frame));
      fillCanvas(btn.querySelector('canvas')!, players.find(c => c.p === selected) ?? players[0], true);
    }
    btn.title = user ? '个人比赛记录' : '注册或登录当前服务器账号';
  }
  function close() {
    return button('back', icon('cross') + '<span class="sr">返回</span>', 'close');
  }
  function showCode(code: string, target?: string, created = false) {
    show(
      target ? '临时重置码' : created ? '注册成功 · 保存找回码' : '保存你的找回码',
      close() +
        '<p id="codeHelp"></p><input id="recoveryCode" aria-label="找回码" readonly>' +
        '<button id="copyCode" class="primary">复制</button>' +
        button('accountSettings', '返回账号设置', 'secondary'),
    );
    $('#codeHelp').textContent = target
      ? '请核实身份后私下交给 ' + target + '。15 分钟内可用一次，在「忘记密码」中设置新密码。'
      : '请私下保存此码，忘记密码时可以用它重设密码。只能使用一次，离开后无法再次查看。可在「设置 → 账号」中重新生成。';
    const field = $('#recoveryCode'),
      copy = $('#copyCode');
    field.value = code;
    field.onclick = () => field.select();
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(field.value);
        copy.textContent = '已复制';
      } catch {
        field.select();
        copy.textContent = '已选中，请手动复制';
      }
    };
  }
  function resetPage(u: Account | null, initial = '') {
    show(
      u ? '修改密码' : '找回密码',
      close() +
        '<p>' +
        (u
          ? '修改密码后将生成新的找回码。'
          : '输入个人找回码或管理员提供的临时重置码。没有找回码时请联系管理员。') +
        ' 已有比赛记录会保留。</p><form id="accountForm">' +
        '<label>游戏昵称<input name="nickname" required minlength="2" maxlength="12" autocomplete="username"></label>' +
        (u
          ? '<label>当前密码<input name="current" required type="password" autocomplete="current-password"></label>'
          : '<label>找回码或临时重置码<input name="code" required maxlength="48" spellcheck="false" autocomplete="one-time-code"></label>') +
        '<label>新密码<input type="password" autocomplete="new-password" name="pass" required minlength="8" maxlength="80" placeholder="8–80 位，请使用独立密码"></label>' +
        '<label>确认新密码<input type="password" autocomplete="new-password" name="repeat" required maxlength="80"></label>' +
        '<p id="accountError" role="alert"></p><button type="submit" class="primary">设置新密码</button></form>' +
        (u ? button('accountSettings', '返回账号设置', 'secondary') : button('signIn', '返回登录', 'secondary')),
    );
    const form = $('#accountForm'),
      fields = form.elements as AccountFields,
      msg = $('#accountError'),
      submit = form.querySelector('button')!;
    fields.nickname.value = u ? u.name : initial;
    fields.nickname.readOnly = !!u;
    if (!u) prepareChecks(form, endpoints.profile)('reset');
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      const pass = fields.pass.value,
        name = nickname(fields.nickname.value);
      if (pass !== fields.repeat.value) {
        msg.textContent = '两次输入的新密码不一致。';
        return;
      }
      submit.disabled = true;
      msg.textContent = '正在更新…';
      try {
        if (u) {
          const current = await credential(name, fields.current.value);
          if (current.key !== u.key) throw Error('当前密码不正确。');
        }
        const next = await credential(name, pass);
        if (!form.isConnected || state !== 'help') return;
        const page = u
          ? await call(u, 'change', { nextKey: next.key, login:true }, () => form.isConnected)
          : await call(next, 'reset', { code: fields.code.value.trim(), login:true }, () => form.isConnected);
        if (!form.isConnected || state !== 'help') return;
        next.name = page.name;
        signedIn(next, page);
        remember(next);
        update();
        showCode(page.recovery);
      } catch (caught) {
        const err = accountError(caught);
        msg.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    };
  }
  function batchPage(u: Account) {
    show(
      '创建账号',
      close() +
        '<p>每人一行，设置独立的游戏密码。创建后即可登录，已有账号会跳过。</p>' +
        '<form id="batchForm" autocomplete="off"><div id="batchRows"></div>' +
        '<button type="button" class="secondary" id="addPlayer">＋ 再加一人</button>' +
        '<button class="primary" type="submit">创建账号</button></form>' +
        '<p id="batchStatus" role="status"></p><div id="batchResults"></div>' +
        '<button id="backToPlayers" class="secondary">返回账号管理</button>',
    );
    const form = $('#batchForm'),
      rows = $('#batchRows'),
      status = $('#batchStatus'),
      done = $('#backToPlayers');
    const active = () => form.isConnected && state === 'help' && user === u;
    done.onclick = () => managerPage(u);
    function addRow() {
      const row = document.createElement('div');
      row.innerHTML =
        '<label>游戏昵称<input autocomplete="off" placeholder="2–12 字" required></label>' +
        '<label>游戏密码<input type="password" autocomplete="new-password" placeholder="8–80 位" required></label>' +
        '<button type="button" aria-label="删除此行">×</button>';
      row.querySelector('button')!.onclick = () => {
        row.remove();
        if (!rows.childElementCount) addRow();
      };
      rows.append(row);
      return row;
    }
    addRow();
    $('#addPlayer').onclick = () => addRow().querySelector('input')!.focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (done.disabled) return;
      const items = [...rows.children];
      try {
        const entries = batchEntries(
          items.map((row) => {
            const [name, pass] = row.querySelectorAll('input');
            return { name: name.value, pass: pass.value };
          }),
        );
        done.disabled = true;
        for (const el of form.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button'))
          el.disabled = true;
        status.textContent = '正在创建…';
        await registerBatch(u, entries, active, (name, created) => {
          const row = items.shift()!;
          row.querySelector<HTMLInputElement>('input[type=password]')!.value = '';
          row.remove();
          const item = document.createElement('div');
          item.textContent = name + (created ? '　已创建，可直接登录' : '　已存在，未修改密码');
          $('#batchResults').prepend(item);
        });
        if (active()) status.textContent = '处理完成，请私下告知本人账号密码。';
      } catch (caught) {
        const err = accountError(caught);
        if (active()) status.textContent = err.message;
      } finally {
        done.disabled = false;
        for (const el of form.querySelectorAll<HTMLInputElement | HTMLButtonElement>('input,button'))
          el.disabled = false;
        if (!rows.childElementCount) addRow();
      }
    };
  }
  async function suggestionPage(u: Account) {
    show(
      '玩家建议箱',
      close() + '<p id="suggestionInboxStatus" role="status">正在读取玩家建议…</p>' +
        '<div id="suggestionInbox"></div>' +
        '<button id="backManager" class="secondary">返回账号管理</button>',
    );
    const status = $('#suggestionInboxStatus'), list = $('#suggestionInbox');
    $('#backManager').onclick = () => managerPage(u);
    try {
      const reply = await call(u, 'suggestions');
      if (!list.isConnected || user !== u) return;
      if (!('suggestions' in reply)) throw Error('无法读取建议列表。');
      status.textContent = '最近 ' + reply.suggestions.length + ' 条建议';
      for (const item of reply.suggestions) {
        const card = document.createElement('article');
        const heading = document.createElement('strong');
        const meta = document.createElement('small');
        const body = document.createElement('p');
        heading.textContent = '#' + item.id + ' · ' + suggestionStatuses[item.status] + ' · ' + item.category + ' · ' + item.title;
        const context = item.player === null ? '管理台' : item.mode === 'lobby' ? '主页面' : modeNames[item.mode] + ' · ' + (arenas[item.arena]?.name || '未知地图');
        meta.textContent = item.name + ' · ' + context + ' · ' + new Date(item.created).toLocaleString('zh-CN');
        body.textContent = item.content;
        card.append(heading, meta, body);
        list.append(card);
      }
      if (!reply.suggestions.length) status.textContent = '暂时还没有玩家建议。';
    } catch (caught) {
      status.textContent = accountError(caught).message;
    }
  }
  async function managerPage(u: Account) {
    show(
      '账号管理',
      close() +
        '<p>核对本人身份后再重置。停用会断开对局并暂停登录，已有战绩保留。</p>' +
        '<button id="batchCreate" class="primary" hidden>创建账号</button>' +
        '<button id="suggestionInboxButton" class="secondary">查看玩家建议</button>' +
        '<div id="playerAdmin"></div><p id="adminMsg" role="status"></p><button id="adminMore" class="secondary">加载更多</button>' +
        button('accountSettings', '返回账号设置', 'secondary'),
    );
    const list = $('#playerAdmin'),
      msg = $('#adminMsg'),
      more = $('#adminMore');
    $('#suggestionInboxButton').onclick = () => suggestionPage(u);
    let cursor = 0;
    async function loadPlayers() {
      more.disabled = true;
      msg.textContent = '正在读取账号…';
      try {
        const reply = await call(u, 'manage', { cursor });
        const players = 'players' in reply ? reply.players : null;
        if (!list.isConnected || user !== u) return;
        msg.textContent = '';
        if (!Array.isArray(players)) throw Error('无法确认管理员身份。');
        $('#batchCreate').hidden = false;
        $('#batchCreate').onclick = () => batchPage(u);
        for (const p of players) {
          cursor = p.id;
          const row = document.createElement('div'),
            label = document.createElement('span');
          label.textContent = '#' + p.id + '　' + p.name;
          row.append(label);
          list.append(row);
          if (p.manager) {
            label.textContent += ' · 管理员';
            continue;
          }
          const issue = document.createElement('button'),
            toggle = document.createElement('button');
          issue.textContent = '重置密码';
          row.append(issue, toggle);
          function refresh() {
            toggle.textContent = p.disabled ? '恢复' : '停用';
            issue.disabled = !!p.disabled;
            toggle.disabled = false;
          }
          refresh();
          async function manage(reset: boolean) {
            if (
              !confirm(
                reset
                  ? '为 ' + p.name + ' 生成临时重置码？上次生成的临时码将失效。'
                  : toggle.textContent + '账号 ' + p.name + '？',
              )
            )
              return;
            issue.disabled = toggle.disabled = true;
            try {
              const reply = await call(
                u,
                'manage',
                reset ? { id: p.id, issue: true } : { id: p.id, disabled: 1 - p.disabled },
              );
              if (!list.isConnected || user !== u) return;
              if (reset) {
                if (!('code' in reply)) throw Error('生成临时码失败，请重试。');
                showCode(reply.code, p.name);
              } else {
                p.disabled = 1 - p.disabled;
                msg.textContent = p.name + (p.disabled ? ' 已停用' : ' 已恢复');
              }
            } catch (caught) {
              const e = accountError(caught);
              msg.textContent = e.message;
            } finally {
              refresh();
            }
          }
          issue.onclick = () => manage(true);
          toggle.onclick = () => manage(false);
        }
        more.hidden = players.length < 50;
      } catch (caught) {
        const e = accountError(caught);
        msg.textContent = e.message;
      } finally {
        more.disabled = false;
      }
    }
    more.onclick = loadPlayers;
    await loadPlayers();
  }
  function loadFestival(current: Account): LoadFestival {
    return async (action, args) => {
      if (user !== current) throw Error('请重新登录');
      const data = await call(current, action, args);
      if (user !== current) throw Error('请重新登录');
      look = data.look;
      cacheOutfit(current.name, look, data.points);
      update();
      return data;
    };
  }
  function bindSettings(section: HTMLElement, inGame: boolean, returnToSettings: () => void) {
    const account = user;
    const local = location.protocol === 'file:';
    const available = !!endpoints.profile && !!window.crypto?.subtle;
    section.innerHTML = '<div class="accountIdentity"><small>当前身份</small><strong></strong></div>' +
      '<div class="accountOptions"></div><p role="status"></p>';
    section.querySelector('strong')!.textContent = account
      ? account.name + (account.manager ? ' · 管理员' : '')
      : '游客';
    const options = section.querySelector<HTMLElement>('.accountOptions')!;
    const status = section.querySelector<HTMLElement>('[role=status]')!;
    let active = true;
    if (inGame) {
      status.textContent = '结束本局或返回主页面后可更改账号设置。';
    } else if (!account) {
      if (available) {
        options.innerHTML = '<button id="settingsLogin">登录</button><button id="settingsSignup">注册新账号</button>';
        $('#settingsLogin').onclick = () => menu(false, returnToSettings);
        $('#settingsSignup').onclick = () => menu(true, returnToSettings);
        status.textContent = '登录后可同步战绩、角色熟练度和教程进度。';
      } else if (local) {
        status.textContent = '请从游戏网页登录。游客也能单人练习或和好友直连。';
      } else {
        status.textContent = '账号服务暂不可用。请到高级设置检查服务器，或使用支持安全登录的浏览器。';
        options.innerHTML = button('advanced', '高级设置', 'secondary');
      }
    } else {
      options.innerHTML = '<button id="changePass">修改密码</button><button id="newCode">生成找回码</button>' +
        (account.manager ? '<button id="managePlayers">账号管理</button>' : '') +
        '<button data-action="logout">退出登录</button>';
      status.textContent = '请私下保存找回码。修改密码或生成新码后，原找回码会失效。';
      $('#changePass').onclick = () => resetPage(account);
      if (account.manager) $('#managePlayers').onclick = () => managerPage(account);
      const frames = document.createElement('div');
      section.append(frames);
      bindAccountFrames(frames, selected, loadFestival(account), look.frame);
      const generate = $('#newCode');
      generate.onclick = async () => {
        if (!confirm('生成后，原个人找回码将立即失效。继续吗？')) return;
        generate.disabled = true;
        status.textContent = '正在生成找回码…';
        try {
          const data = await call(account, 'recovery');
          if (active && user === account) showCode(data.recovery);
        } catch (caught) {
          status.textContent = accountError(caught).message;
        } finally {
          generate.disabled = false;
        }
      };
    }
    window.addEventListener('card-access', returnToSettings);
    return () => {
      active = false;
      window.removeEventListener('card-access', returnToSettings);
    };
  }
  function menu(signup?: boolean, returnToSettings?: () => void, saved?: Account) {
    setState('help');
    if (user) return historyPage(user);
    if (signup == null) signup = !pref(knownAccount, '');
    if (!endpoints.profile || !window.crypto?.subtle) {
      show(
        '游戏账号',
        close() +
          (location.protocol === 'file:' ? '<p>请从游戏网页登录，或返回主页面选择练习或好友直连。</p>' :
            '<p>账号暂时不可用，请检查服务器选择。</p>' + button('advanced','高级设置')) +
          button('back', '返回', 'secondary'),
      );
      return;
    }
    const invite = groupInvite();
    show(
      '游戏账号',
      close() +
        '<div id="accountTabs" role="group" aria-label="账号操作">' +
        '<button data-action="register">注册新账号</button><button data-action="login">登录</button></div>' +
        '<div id="betaSignup">' +
        (invite ? invite + '<p>无法注册时，可加群联系群主申请账号。</p>' : '') + '</div>' +
        '<form id="accountForm" novalidate><div class="accountLine"><label for="gameName">游戏昵称</label>' +
        '<button id="suggestName" type="button">随机昵称</button></div>' +
        '<input id="gameName" name="nickname" required placeholder="2–12 个汉字、字母或数字" autocomplete="username" autocapitalize="none" spellcheck="false">' +
        '<div class="passField"><label for="gamePass">游戏密码</label><div class="passInput">' +
        '<input id="gamePass" type="password" name="pass" required placeholder="8–80 位独立密码">' +
        '<button id="revealPass" type="button" aria-controls="gamePass" aria-pressed="false">显示密码</button></div></div>' +
        '<button id="forgotPass" type="button">找回密码</button>' +
        '<p id="accountError" role="alert"></p><button type="submit" class="primary"></button></form>' +
        '<small>登录和申请凭据时会记录 IP 和大致属地。管理员可查看最近 200 条及近 30 天的全部记录。</small>' +
        '<p id="accountNote"></p>' +
        (returnToSettings && !saved ? button('accountSettings', '返回账号设置', 'secondary') : ''),
    );
    const form = $('#accountForm'),
      fields = form.elements as AccountFields,
      msg = $('#accountError');
    const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!,
      suggest = $('#suggestName'),
      reveal = $('#revealPass');
    const tabs = [...$('#accountTabs').querySelectorAll('button')];
    const attached = () => state === 'help' && form.isConnected && !!form.closest('dialog[open]');
    let verified = false, submitting = false, resumeSaved = !!saved;
    function updateSubmit() {
      const waiting = !verified && !submitting;
      submit.disabled = submitting || !verified;
      submit.toggleAttribute('data-verification-pending', waiting);
      submit.textContent = waiting ? '请先通过人机验证' : signup ? '注册并登录' : '登录';
    }
    const prepare = prepareChecks(form, endpoints.profile, ready => {
      verified = ready;
      updateSubmit();
      if (resumeSaved && ready && attached()) {
        resumeSaved = false;
        form.requestSubmit();
      }
    });
    function toggle(next: boolean) {
      signup = next;
      setVisible(false);
      prepare(signup ? 'register' : 'login');
      msg.textContent = '';
      tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String((i === 0) === signup)));
      fields.pass.autocomplete = signup ? 'new-password' : 'current-password';
      suggest.hidden = !signup;
      $('#forgotPass').hidden = signup;
      $('#betaSignup').hidden = !signup;
      $('#accountNote').textContent = signup
        ? '昵称在当前服务器内唯一。注册后请保存找回码，换设备也能登录。'
        : '用注册时的昵称和密码登录。';
    }
    toggle(signup);
    tabs.forEach(
      (tab, i) =>
        (tab.onclick = (e) => {
          e.stopPropagation();
          if (saved) return menu(i === 0);
          toggle(i === 0);
        }),
    );
    function setVisible(visible: boolean) {
      fields.pass.type = visible ? 'text' : 'password';
      reveal.textContent = visible ? '隐藏密码' : '显示密码';
      reveal.setAttribute('aria-pressed', String(visible));
    }
    reveal.onclick = () => setVisible(fields.pass.type === 'password');
    suggest.onclick = () => {
      const base = nickname(fields.nickname.value)
        .replace(/[^一-鿿a-zA-Z0-9]/g, '')
        .replace(/\d+$/, '')
        .slice(0, 6);
      fields.nickname.value = (base || '灵犀') + hex(random(3));
      msg.textContent = '';
      fields.pass.focus();
    };
    $('#forgotPass').onclick = () => resetPage(null, nickname(fields.nickname.value));
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (submit.disabled) return;
      const name = nickname(fields.nickname.value),
        pass = fields.pass.value;
      fields.nickname.value = name;
      if (!validName(name)) {
        msg.textContent = '昵称限 2–12 个汉字、字母或数字。' + (signup ? '也可以点「随机昵称」。' : '');
        fields.nickname.focus();
        return;
      }
      if (!saved && (pass.length < 8 || pass.length > 80)) {
        msg.textContent = '密码需要 8–80 位，当前为 ' + pass.length + ' 位。';
        fields.pass.focus();
        return;
      }
      function busy(value: boolean) {
        submitting = value;
        updateSubmit();
        for (const el of [...tabs, suggest, $('#forgotPass')]) if (el) el.disabled = value;
        fields.pass.readOnly = value;
        fields.nickname.readOnly = !!saved || value;
      }
      busy(true);
      msg.textContent = signup ? '正在注册…' : '正在登录…';
      const wakeHint = setTimeout(() => {
        if (attached() && !form.querySelector('.humanCheck')) msg.textContent = '正在等待账号服务响应…';
      }, 7000);
      try {
        const u = saved ?? await credential(name, pass);
        if (!attached()) return;
        const page = await enterAccount(u, !!signup, attached, (tip) => {
          msg.textContent = tip;
        });
        if (!attached()) return;
        u.name = page.name;
        if (!attached()) return;
        signedIn(u, page);
        remember(u);
        update();
        if (page.recovery) showCode(page.recovery, undefined, !!signup);
        else if (signup)
          show(
            '账号已确认',
            close() +
              '<p>登录成功。若未收到找回码，请在「设置 → 账号」中生成并妥善保存。</p>' +
              button('accountSettings', '进入账号设置'),
          );
        else if (page.roomCode && state !== 'paused') resumeGame();
        else if (returnToSettings) returnToSettings();
        else historyPage(u, page);
      } catch (caught) {
        const err = accountError(caught);
        if (!attached()) return;
        const duplicate = signup && (err.status === 409 || /已被|已存在|重名|占用|已注册/.test(err.message));
        msg.textContent = duplicate ? '昵称已被使用。点「随机昵称」换一个，或切换到「登录」。' : err.message;
        if (duplicate) suggest.textContent = '换个随机昵称';
        prepare(signup ? 'register' : 'login');
      } finally {
        clearTimeout(wakeHint);
        if (attached()) busy(false);
      }
    };
    if (saved) {
      fields.nickname.value = saved.name;
      fields.nickname.readOnly = true;
      reveal.closest<HTMLElement>('.passField')!.hidden = true;
      $('#accountNote').textContent = '验证后继续使用已保存的账号。';
      $('#forgotPass').textContent = '切换账号';
      $('#forgotPass').onclick = () => menu(false);
    }
  }
  function historyPage(u: Account, page?: HistoryPage | null) {
    show('个人战绩', close() + '<div id="career"></div>');
    const overview = document.createElement('section');
    overview.className = 'records';
    overview.setAttribute('aria-label', '战绩总览');
    overview.innerHTML =
      '<div id="cloudStats"></div><p id="syncState" role="status">正在同步…</p>' +
      '<div id="performanceCharts"></div><div class="recordNav"><h3>对局记录</h3>' +
      button('localHistory','本机战绩','secondary') + '<button class="secondary" id="refreshRecords">刷新战绩</button></div>' +
      '<div id="matchHistory"></div><button class="secondary" id="moreRecords" hidden>查看更多</button>';
    const list = overview.querySelector<HTMLElement>('#matchHistory')!,
      status = overview.querySelector<HTMLElement>('#syncState')!,
      more = overview.querySelector<HTMLButtonElement>('#moreRecords')!,
      refresh = overview.querySelector<HTMLButtonElement>('#refreshRecords')!;
    let loaded = false;
    refresh.onclick = () => void loadRecords();
    openCareer($('#career'),u.name,selected,async (power,action,friend) => {
        if (action) await call(u,action,{friend});
        const data = await call(u,'career',{power});
        if (u !== user) throw Error('请重新登录');
        cacheHeroes(data.heroes);
        return data;
      },async (kind,power) => {
        const data = await call(u,kind,{power});
        if (u !== user) throw Error('请重新登录');
        return data;
      }, challengePlayer, overview, () => {
        if (!loaded) void loadRecords();
      });
    update();
    function render(data: HistoryPage) {
      if (data.heroes && u === user) cacheHeroes(data.heroes);
      if (!list.isConnected || user !== u) return;
      if (data.breakdown) recordSummary($('#cloudStats'), data);
      status.textContent = '仅统计服务器结算的竞技匹配和自建房对局。休闲匹配、卧底、单挑平局和迁城平局不计战绩。';
      if(data.breakdown)performanceCharts($('#performanceCharts'), data.breakdown, data.giftTotals, data.cityTotals);
      for (const r of data.history) {
        const row = document.createElement('article'),
          title = document.createElement('strong'),
          detail = document.createElement('small');
        const result = r.direct && !r.rank ? '平局' : r.mode === 'solo' ? '第 ' + r.rank + ' 名' : r.won ? '胜利' : '失利';
        title.textContent =
          result +
          '　' +
          modeNames[r.mode] +
          ' · ' +
          arenas[r.arena].name;
        if (r.mvp || r.silver) title.append(mvpBadge(r.mvp ? 'gold' : 'silver'));
        title.style.color = r.won ? '#d5ff38' : '#ffada4';
        detail.textContent = new Date(r.played).toLocaleString('zh-CN') + ' · ' + (r.verified ? '正式对局' : r.direct ? '直连记录 · 不计入统计' + (r.agreement === -1 ? ' · 结算不一致' : r.agreement === 1 ? ' · 各方名次一致' : '') : '历史记录 · 不计入统计');
        row.className = 'recordRow';
        row.append(
          portrait(r.power,cardLabel(r.power)),
          title,
          document.createTextNode(
            cardLabel(r.power) + '　' + (r.mode === 'gift'
              ? giftRecord(r.gift, r.legacyDelivered)
              : r.mode === 'city' ? cityRecord(r.city)
              : r.kills + ' 击败 / ' + r.deaths + ' 阵亡 / ' + r.assists + ' 助攻　' + r.damage + ' 伤害' +
                (r.mode === 'tower' ? ' · 攻城 ' + (r.siege || 0) + ' · 参与拆塔 ' + (r.towers || 0) : '')),
          ),
          detail,
        );
        list.append(row);
      }
      if (!list.childElementCount) list.textContent = '还没有账号战绩，完成一场联机对局后可在这里查看。';
      more.hidden = !data.more;
      more.onclick = () => void loadRecords(data.history.at(-1)?.id);
    }

    async function loadRecords(cursor?: number) {
      if (refresh.disabled || user !== u) return;
      refresh.disabled = more.disabled = true;
      status.textContent = '正在同步…';
      try {
        const data = page ?? await call(u, 'history', { cursor });
        page = undefined;
        if (!cursor) list.replaceChildren();
        render(data);
        loaded = true;
      } catch (caught) {
        status.textContent = accountError(caught).message;
      } finally {
        refresh.disabled = more.disabled = false;
      }
    }
  }
  return {
    update,
    bindSettings,
    menu,
    restore,
    loggedIn: () => !!user,
    accountName:()=>user?.name,
    async collection(collection?: CollectionCommand):Promise<CollectionPage>{
      if(!user)throw Error('请先登录');
      const owner = user;
      const page = await call(owner,'collection',{collection});
      if (owner === user && page.unreadNotifications !== undefined) notificationCount(page.unreadNotifications);
      return page;
    },
    reportGame: tracker.update,
    storefront() {
      return { name: user?.name ?? '旅行者', load: user ? loadFestival(user) : null };
    },
    async rewards(uuid: string, power: number, panel: HTMLElement): Promise<Settlement | undefined> {
      const u = user;
      if (!u) return;
      const old = localHero(power);
      const previous = book.value;
      try {
        const request = () => call(u, 'rewards', { power, resultId: uuid });
        let data = await request();
        for (const delay of [800, 1600, 3200]) {
          if (data.receipt) break;
          await new Promise(resolve => setTimeout(resolve, delay));
          if (u !== user || !panel.isConnected) return;
          data = await request();
        }
        if (u !== user || !panel.isConnected) return;
        if (data.receipt?.uuid !== uuid) return;
        cacheHeroes(data.heroes);
        const last = data.last?.uuid === uuid ? data.last : undefined;
        const income = last ? data.income : undefined;
        // The match receipt contains earnings, not the balances after credit.
        // Do not add them again to a collection already refreshed by a notification.
        let balance = previous;
        if (income || data.receipt.festivalGifts != null) {
          balance = await refreshCollection() ? book.value : undefined;
          if (u !== user) return;
          const points = balance?.crystals ?? income?.points;
          if (points != null) cacheOutfit(u.name, look, points);
        }
        if (u !== user || !panel.isConnected) return;
        return { ...data, receipt: data.receipt, last, income, balance, previous, old };
      } catch { return; }
    },
    uploadDirect(row: import('../../shared/direct-score').DirectScore) { queue?.add(row); },
    pollReader() {
      const owner = user;
      if (!owner) return null;
      return async (id: number, revision: number, choice?: number) => {
        if (owner !== user) throw Error('账号已变更，请重新打开通知');
        const result = await call(owner, 'noticePoll', { id, revision, choice });
        if (owner !== user) throw Error('账号已变更，请重新打开通知');
        const { choice: saved, counts } = result;
        if (saved !== null && (!Number.isInteger(saved) || saved < 0 || !Array.isArray(counts) ||
            !counts[saved] || !counts.every(n => Number.isSafeInteger(n) && n >= 0)))
          throw Error('投票结果异常，请重新查询');
        return result;
      };
    },
    noticeReader() {
      const current = user;
      if (!current) return null;
      return {
        id: playerId ? '#' + playerId : current.name.toLowerCase(),
        async reads() {
          const { read } = await call(current, 'noticeReads');
          if (!Array.isArray(read) || !read.every(v => typeof v === 'string')) throw Error('通知状态无效');
          return read;
        },
        async acknowledge(id: number, revision: number) {
          if (current !== user) throw Error('请重新登录');
          const result = await call(current, 'readNotice', { id, revision });
          if (current !== user || !result.ok) throw Error('无法标记已读。');
        },
        async acknowledgeAll(batch: ReadBatch) {
          if (current !== user) throw Error('请重新登录');
          const { read } = await call(current, 'readNotice', { batch });
          if (current !== user || !Array.isArray(read) || !read.every(v => typeof v === 'string'))
            throw Error('无法标记已读。');
          return read;
        },
      };
    },
    trainingAccount() {
      const current = user;
      if (!current) return null;
      return {
        scope: storageScope.profile + '/' + (playerId ? '#' + playerId : current.name.toLowerCase()),
        async sync(progress: import('../../shared/training').Checkpoint[]) {
          if (current !== user) throw Error('请重新登录');
          return (await call(current, 'training', { progress })).progress;
        },
      };
    },
    async submitSuggestion(suggestion: Suggestion | FollowUp) {
      const current = user;
      if (!current) throw Error('请先登录游戏账号。');
      const form = document.querySelector('#suggestionForm');
      const result = await call(current, 'suggestion', 'request' in suggestion ? { followUp: suggestion } : { suggestion }, () =>
        current === user && !!form?.isConnected && !!form.closest('[open]'));
      if (current !== user || !result.ok || !positive(result.id) || ('request' in suggestion && result.id !== suggestion.id)) throw Error('未能确认提交结果。内容已保留。');
      return result;
    },
    async mySuggestions(cursor?: number, id?: number): Promise<SuggestionPage> {
      const current = user;
      if (!current) throw Error('请先登录游戏账号。');
      const page = await call(current, 'mySuggestions', { cursor, id });
      if (current !== user || !validSuggestions(page)) throw Error('无法读取建议列表。');
      return page;
    },
    async notifications(cursor?: number): Promise<NotificationPage> {
      const current = user;
      if (!current) throw Error('请先登录游戏账号。');
      const boundary = readThrough;
      const page = await call(current, 'notifications', { cursor });
      if (current !== user || !validNotifications(page)) throw Error('无法读取通知列表。');
      // A read confirmation may arrive before an earlier list request finishes.
      for (const item of page.notifications) {
        if (item.id <= readThrough) item.read = true;
        else if (item.read) readIds.add(item.id);
        else if (readIds.has(item.id)) {
          item.read = true;
          page.unread = Math.max(0, page.unread - 1);
        }
      }
      if (boundary === readThrough) notificationCount(page.unread);
      return page;
    },
    async readNotificationsThrough(through: number) {
      const current = user;
      if (!current) throw Error('请先登录游戏账号。');
      const result = await call(current, 'readNotification', { through });
      if (current !== user || !result.ok || result.unread === undefined || !Number.isSafeInteger(result.unread) || result.unread < 0)
        throw Error('无法标记已读。');
      if (through <= readThrough) return;
      readThrough = through;
      for (const id of readIds) if (id <= through) readIds.delete(id);
      notificationCount(result.unread);
    },
    async readNotification(id: number): Promise<void> {
      const current = user;
      if (!current) throw Error('请先登录游戏账号。');
      if (id <= readThrough || readIds.has(id)) return;
      const result = await call(current, 'readNotification', { id });
      if (current !== user || !result.ok) throw Error('无法标记已读。');
      if (id > readThrough && !readIds.has(id)) {
        readIds.add(id);
        notificationCount(unread - 1);
      }
    },
    async admission() {
      if (!user) throw Error('请先注册并登录游戏账号。');
      const current = user;
      const { admission } = await call(current, 'admit');
      if (current !== user || !admission) throw Error('请重新登录后再联机。');
      return admission;
    },
    canEdit: () => !!user?.manager,
    publish(card: Card) {
      if (!user?.manager) throw Error('请先登录有发布权限的账号。');
      return call(user, 'publish', { card });
    },
    logout() {
      stopTracking();
      cacheHeroes();
      user = null;selectRoomAccount();loadControls();cacheOutfit();
      notificationSession();
      window.dispatchEvent(new Event('card-access'));
      try {
        sessionStorage.removeItem(sessionKey);
        localStorage.removeItem(sessionKey);
      } catch {}
      update();
    },
  };
}
let gameProfiles=profiles();
void configReady.then(()=>{gameProfiles=profiles()});
export { gameProfiles };
