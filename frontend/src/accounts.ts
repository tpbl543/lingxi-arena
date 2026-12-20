import { createAccountClient, accountError, type Account } from './account-client.ts';
import type { HistoryPage } from '../../shared/accounts.ts';
import type { Battle } from '../../shared/battle.ts';
type AccountFields = HTMLFormControlsCollection &
  Record<'pass' | 'repeat' | 'nickname' | 'current' | 'code', HTMLInputElement>;
import { $, button, icon, show, state, save, setState, pref, groupInvite, match, back } from './app.ts';
import { arenas } from '../../shared/maps.ts';
import type { Card } from '../../shared/cards.ts';
import { cardLabel } from './portraits.ts';
import { endpoints } from './config.ts';
const gameProfiles = (() => {
  const modes: Record<string, string> = { solo: '个人乱斗', bomb: '爆破', tower: '推塔', freight: '亡命快递' };
  const { credential, nickname, call, enterAccount, registerBatch, batchEntries, validName, random, hex } =
    createAccountClient(endpoints.profile);
  let editor: Account | null = null;
  function signedIn(u: Account, page: { name: string; cardEditor?: boolean }) {
    user = u;
    editor = page.cardEditor === true ? u : null;
    window.dispatchEvent(new Event('card-access'));
  }
  let user: Account | null = null,
    saving = Promise.resolve(),
    running: Battle | null = null;
  // 只暂存未确认的比赛。使用单独的本地密钥加密，重试沿用原比赛编号。
  async function recover(u: Account) {
    try {
      for (const id of Object.keys(localStorage).filter((k) => k.startsWith(u.prefix))) {
        try {
          const { iv, body } = JSON.parse(localStorage.getItem(id)!);
          const plain = await crypto.subtle.decrypt(
            { name: 'AES-GCM', iv: new Uint8Array(iv) },
            u.secret,
            new Uint8Array(body),
          );
          u.queue.push(JSON.parse(new TextDecoder().decode(plain)));
        } catch {}
      }
    } catch {}
  }
  async function flush(u: Account) {
    if (u.sync) return u.sync;
    u.sync = (async () => {
      while (u.queue.length) {
        const record = u.queue[0];
        await call(u, 'save', { record });
        u.queue.shift();
        try {
          localStorage.removeItem(u.prefix + record.uuid);
        } catch {}
      }
    })();
    try {
      await u.sync;
    } finally {
      u.sync = null;
    }
  }
  const sessionKey = 'lx.account.v2.' + endpoints.profile;
  async function restore() {
    let saved;
    try {
      saved = JSON.parse(localStorage.getItem(sessionKey) || sessionStorage.getItem(sessionKey) || 'null');
    } catch {}
    if (
      !saved ||
      typeof saved.name !== 'string' ||
      !/^[0-9a-f]{64}$/.test(saved.key || '') ||
      !/^[0-9a-f]{64}$/.test(saved.aesKey || '')
    )
      return false;
    const btn = $('#accountBtn');
    if (btn) {
      btn.textContent = '正在恢复登录…';
      btn.title = '正在验证账号会话';
    }
    const secret = await crypto.subtle.importKey(
      'raw',
      Uint8Array.from(saved.aesKey.match(/../g), (x: string) => parseInt(x, 16)),
      'AES-GCM',
      false,
      ['encrypt', 'decrypt'],
    );
    const u = {
      name: saved.name,
      key: saved.key,
      aesKey: saved.aesKey,
      secret,
      queue: [],
      prefix: 'lx.sync.' + endpoints.profile + '.' + saved.name.toLowerCase() + '.',
    };
    let lastError;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const page = await call(u, 'history');
        if (page.name?.toLowerCase() !== u.name.toLowerCase())
          throw Object.assign(Error('账号校验失败'), { status: 401 });
        await recover(u);
        signedIn(u, page);
        update();
        return true;
      } catch (caught) {
        const e = accountError(caught);
        lastError = e;
        if (e.status === 401 || e.status === 403 || /账号校验失败/.test(e.message)) {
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
      btn.textContent = '恢复登录失败 · 点击重试';
      btn.title = lastError?.message || '账号服务暂时不可用';
      btn.onclick = async () => {
        btn.onclick = null;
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
    btn.textContent = user ? user.name + (user.queue.length ? ' ↑' : '') : '注册 / 登录';
    btn.title = user ? '个人比赛记录' : '注册或登录全站账号';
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
        button('accounts', '返回个人战绩', 'secondary'),
    );
    $('#codeHelp').textContent = target
      ? '请核实身份后私下交给 ' + target + '。15 分钟内可用一次，在「忘记密码」中设置新密码。'
      : '请私下保存此码，忘记密码时可以用它重设密码。只能使用一次，离开后无法再次查看。可在个人战绩中重新生成。';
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
        ' 已同步的比赛记录会保留。</p><form id="accountForm">' +
        '<label>游戏昵称<input name="nickname" required minlength="2" maxlength="12" autocomplete="username"></label>' +
        (u
          ? '<label>当前密码<input name="current" required type="password" autocomplete="current-password"></label>'
          : '<label>找回码或临时重置码<input name="code" required maxlength="48" spellcheck="false" autocomplete="one-time-code"></label>') +
        '<label>新密码<input type="password" autocomplete="new-password" name="pass" required minlength="8" maxlength="80" placeholder="8–80 位，请使用独立密码"></label>' +
        '<label>确认新密码<input type="password" autocomplete="new-password" name="repeat" required maxlength="80"></label>' +
        '<p id="accountError" role="alert"></p><button type="submit" class="primary">设置新密码</button></form>' +
        button('accounts', '返回', 'secondary'),
    );
    const form = $('#accountForm'),
      fields = form.elements as AccountFields,
      msg = $('#accountError'),
      submit = form.querySelector('button')!;
    fields.nickname.value = u ? u.name : initial;
    fields.nickname.readOnly = !!u;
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
          await saving;
          await flush(u);
          const current = await credential(name, fields.current.value);
          if (current.key !== u.key) throw Error('当前密码不正确。');
        }
        const next = await credential(name, pass);
        if (!form.isConnected || state !== 'help') return;
        const page = u
          ? await call(u, 'change', { nextKey: next.key })
          : await call(next, 'reset', { code: fields.code.value.trim() });
        if (!form.isConnected || state !== 'help') return;
        next.name = page.name;
        signedIn(next, page);
        save('hasAccount', '1');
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
        heading.textContent = '#' + item.id + ' · ' + item.category + ' · ' + item.title;
        const modeNames: Record<string, string> = { solo: '个人乱斗', tower: '推塔', bomb: '爆破', spy: '卧底', freight: '亡命快递' };
        meta.textContent = item.name + ' · ' + modeNames[item.mode] + ' · ' + (arenas[item.arena]?.name || '未知地图') + ' · ' + new Date(item.created).toLocaleString('zh-CN') + ' · ' + item.status;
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
        '<p>核对本人身份后再重置。停用会暂停登录和同步，已同步战绩保留。</p>' +
        '<button id="batchCreate" class="primary" hidden>创建账号</button>' +
        '<button id="suggestionInboxButton" class="secondary">查看玩家建议</button>' +
        '<div id="playerAdmin"></div><p id="adminMsg" role="status"></p><button id="adminMore" class="secondary">加载更多</button>' +
        button('accounts', '返回个人战绩', 'secondary'),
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
  function menu(signup?: boolean | 'activate') {
    setState('help');
    if (user) return historyPage(user);
    if (signup == null) signup = !pref('hasAccount', '');
    if (!endpoints.profile || !window.crypto?.subtle) {
      show(
        '游戏账号',
        close() +
          '<p>账号暂时不可用。请从游戏网页重新打开，或返回大厅以游客身份练习。</p>' +
          button('back', '返回大厅', 'secondary'),
      );
      return;
    }
    if (signup === 'activate') return resetPage(null);
    show(
      '游戏账号',
      close() +
        '<div id="accountTabs" role="group" aria-label="账号操作">' +
        '<button data-action="register">注册新账号</button><button data-action="login">登录</button></div>' +
        '<div id="betaSignup">' +
        groupInvite() +
        '<p>无法注册时，可加群联系群主申请账号。</p></div>' +
        '<form id="accountForm" novalidate><div class="accountLine"><label for="gameName">游戏昵称</label>' +
        '<button id="suggestName" type="button">随机昵称</button></div>' +
        '<input id="gameName" name="nickname" required placeholder="2–12 个汉字、字母或数字" autocomplete="username" autocapitalize="none" spellcheck="false">' +
        '<div class="accountLine"><label for="gamePass">游戏密码</label><button id="revealPass" type="button" aria-pressed="false">显示密码</button></div>' +
        '<input id="gamePass" type="password" name="pass" required placeholder="8–80 位，请使用独立密码">' +
        '<p id="accountError" role="alert"></p><button type="submit" class="primary"></button></form>' +
        '<button id="forgotPass" class="secondary">忘记密码</button><p id="accountNote"></p>' +
        button('back', '继续游客模式', 'secondary'),
    );
    const form = $('#accountForm'),
      fields = form.elements as AccountFields,
      msg = $('#accountError');
    const submit = form.querySelector<HTMLButtonElement>('[type=submit]')!,
      suggest = $('#suggestName'),
      reveal = $('#revealPass');
    const tabs = [...$('#accountTabs').querySelectorAll('button')];
    const attached = () => state === 'help' && form.isConnected;
    function toggle(next: boolean) {
      signup = next;
      msg.textContent = '';
      tabs.forEach((tab, i) => tab.setAttribute('aria-pressed', String((i === 0) === signup)));
      fields.pass.autocomplete = signup ? 'new-password' : 'current-password';
      submit.textContent = signup ? '注册并登录' : '登录';
      suggest.hidden = !signup;
      $('#forgotPass').hidden = signup;
      $('#betaSignup').hidden = !signup;
      $('#accountNote').textContent = signup
        ? '昵称全站唯一。注册后请保存找回码，换设备也能登录。'
        : '用注册时的昵称和密码登录。';
    }
    toggle(signup);
    tabs.forEach(
      (tab, i) =>
        (tab.onclick = (e) => {
          e.stopPropagation();
          toggle(i === 0);
        }),
    );
    reveal.onclick = () => {
      const visible = fields.pass.type === 'password';
      fields.pass.type = visible ? 'text' : 'password';
      reveal.textContent = visible ? '隐藏密码' : '显示密码';
      reveal.setAttribute('aria-pressed', String(visible));
    };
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
      if (pass.length < 8 || pass.length > 80) {
        msg.textContent = '密码需要 8–80 位，当前为 ' + pass.length + ' 位。';
        fields.pass.focus();
        return;
      }
      function busy(value: boolean) {
        for (const el of [...tabs, submit, suggest, $('#forgotPass')]) if (el) el.disabled = value;
        fields.pass.readOnly = fields.nickname.readOnly = value;
      }
      busy(true);
      msg.textContent = signup ? '正在注册…' : '正在登录…';
      const wakeHint = setTimeout(() => {
        if (attached()) msg.textContent = '正在等待账号服务响应…';
      }, 7000);
      try {
        const u = await credential(name, pass);
        if (!attached()) return;
        const page = await enterAccount(u, !!signup, attached, (tip) => {
          msg.textContent = tip;
        });
        if (!attached()) return;
        u.name = page.name;
        await recover(u);
        if (!attached()) return;
        signedIn(u, page);
        try {
          const session = JSON.stringify({ name: u.name, key: u.key, aesKey: u.aesKey });
          localStorage.setItem(sessionKey, session);
          sessionStorage.setItem(sessionKey, session);
        } catch {}
        save('hasAccount', '1');
        update();
        if (page.recovery) showCode(page.recovery, undefined, !!signup);
        else if (signup)
          show(
            '账号已确认',
            close() +
              '<p>登录成功。若未收到找回码，请进入个人战绩，点击「生成找回码」并妥善保存。</p>' +
              button('accounts', '进入个人战绩'),
          );
        else historyPage(u, u.queue.length ? null : page);
      } catch (caught) {
        const err = accountError(caught);
        if (!attached()) return;
        const duplicate = signup && (err.status === 409 || /已被|已存在|重名|占用|已注册/.test(err.message));
        msg.textContent = duplicate ? '昵称已被使用。点「随机昵称」换一个，或切换到「登录」。' : err.message;
        if (duplicate) suggest.textContent = '换个随机昵称';
      } finally {
        clearTimeout(wakeHint);
        if (attached()) busy(false);
      }
    };
  }
  async function historyPage(u: Account, page?: HistoryPage | null) {
    show(
      '个人战绩',
      close() +
        '<h3 id="who"></h3><div id="cloudStats"></div><p id="syncState" role="status">正在同步…</p>' +
        '<div id="accountTools"><button id="managePlayers" hidden>账号管理</button><button id="changePass">修改密码</button>' +
        '<button id="newCode">生成找回码</button></div><div id="matchHistory"></div><button class="secondary" id="moreRecords" hidden>查看更多</button>' +
        button('accounts', '刷新战绩', 'secondary') +
        button('logout', '退出登录，切换游客', 'secondary'),
    );
    $('#who').textContent = u.name;
    const list = $('#matchHistory'),
      status = $('#syncState'),
      more = $('#moreRecords');
    $('#changePass').onclick = () => resetPage(u);
    $('#managePlayers').onclick = () => managerPage(u);
    $('#newCode').onclick = async (e) => {
      if (!confirm('生成后，原个人找回码将立即失效。继续吗？')) return;
      const btn = e.currentTarget as HTMLButtonElement;
      btn.disabled = true;
      try {
        const data = await call(u, 'recovery');
        if (list.isConnected && user === u) showCode(data.recovery);
      } catch (caught) {
        const err = accountError(caught);
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
      }
    };
    function render(data: HistoryPage) {
      if (!list.isConnected || user !== u) return;
      $('#managePlayers').hidden = !data.manager;
      $('#who').textContent = u.name + (data.manager ? ' · 管理员' : '');
      $('#cloudStats').innerHTML =
        '<section class="stats"><div><b>' +
        Number(data.games) +
        '</b>场次</div><div><b>' +
        Number(data.wins) +
        '</b>胜场</div><div><b>' +
        Number(data.mvp) +
        '</b>金色 MVP</div><div><b>' +
        Number(data.silver || 0) +
        '</b>银色 MVP</div></section>';
      status.textContent = data.games ? '云端已同步 · 仅本人可见' : '还没有比赛记录，完成一场对战后再来看看。';
      for (const r of data.history) {
        const row = document.createElement('article'),
          title = document.createElement('strong'),
          detail = document.createElement('small');
        const result = r.mode === 'solo' ? '第 ' + r.rank + ' 名' : r.won ? '胜利' : '失利';
        title.textContent =
          result +
          (r.mvp ? ' · 金色 MVP' : r.silver ? ' · 银色 MVP' : '') +
          '　' +
          modes[r.mode] +
          ' · ' +
          arenas[r.arena].name;
        title.style.color = r.won ? '#d5ff38' : '#ffada4';
        detail.textContent = new Date(r.played).toLocaleString('zh-CN') + ' · ' + (r.online ? '联机' : '单机');
        row.append(
          title,
          document.createTextNode(
            cardLabel(r.power) +
              '　' +
              r.kills +
              ' 击败 / ' +
              r.deaths +
              ' 阵亡 / ' +
              r.assists +
              ' 助攻　' +
              r.damage +
              ' 伤害' +
              (r.mode === 'tower' ? ' · 攻城 ' + (r.siege || 0) + ' · 参与拆塔 ' + (r.towers || 0) : ''),
          ),
          detail,
        );
        list.append(row);
      }
      more.hidden = !data.more;
      more.onclick = async () => {
        more.disabled = true;
        try {
          render(await call(u, 'history', { cursor: data.history[data.history.length - 1].id }));
        } catch (caught) {
          const e = accountError(caught);
          status.textContent = e.message;
        } finally {
          more.disabled = false;
        }
      };
    }
    try {
      await saving;
      await flush(u);
      update();
      render(page || (await call(u, 'history')));
    } catch (caught) {
      const e = accountError(caught);
      status.textContent = (u.queue.length ? '有 ' + u.queue.length + ' 场待同步。' : '') + e.message;
    }
  }
  function record(won: boolean, mvp: boolean, silver: boolean) {
    const u = user,
      m = match!,
      f = m.me;
    if (!u || running === m) return;
    running = m;
    const r = {
      uuid: hex(random(16)),
      played: Date.now(),
      arena: m.map,
      mode: m.mode,
      power: f.p,
      rank: m.rank!,
      online: +m.online,
      won: +won,
      mvp: +mvp,
      silver: +silver,
      siege: Math.round(f.siegeDamage),
      towers: f.towerTakes,
      kills: f.kills,
      deaths: f.deaths,
      assists: f.assists,
      damage: Math.round(f.total),
    };
    saving = saving
      .then(async () => {
        u.queue.push(r);
        try {
          const iv = random(12),
            enc = new TextEncoder().encode(JSON.stringify(r));
          const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, u.secret, enc));
          localStorage.setItem(u.prefix + r.uuid, JSON.stringify({ iv: [...iv], body: [...body] }));
        } catch {}
        await flush(u);
      })
      .catch(() => {})
      .finally(update);
  }
  window.addEventListener('online', () => {
    if (user)
      saving = saving
        .then(() => (user ? flush(user) : undefined))
        .catch(() => {})
        .finally(update);
  });
  return {
    update,
    menu,
    record,
    restore,
    loggedIn: () => !!user,
    submitSuggestion(suggestion: { category: string; title: string; content: string; mode: string; arena: number }) {
      if (!user) throw Error('请先登录游戏账号。');
      return call(user, 'suggestion', { suggestion });
    },
    async suggestions() {
      if (!user) throw Error('请先登录管理员账号。');
      return call(user, 'suggestions');
    },
    async admission() {
      if (!user) throw Error('请先注册并登录游戏账号。');
      const current = user;
      const { admission } = await call(current, 'admit');
      if (current !== user || !admission) throw Error('请重新登录后再联机。');
      return admission;
    },
    canEdit: () => !!user && editor === user,
    publish(card: Card) {
      if (!user || editor !== user) throw Error('请先登录有发布权限的账号。');
      return call(user, 'publish', { card });
    },
    logout() {
      editor = user = null;
      window.dispatchEvent(new Event('card-access'));
      running = null;
      try {
        sessionStorage.removeItem(sessionKey);
        localStorage.removeItem(sessionKey);
      } catch {}
      update();
      back();
    },
  };
})();

export { gameProfiles };
