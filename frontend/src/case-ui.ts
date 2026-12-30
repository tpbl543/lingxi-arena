import { monoCaption, basic, WHITE } from './render/brush';
import { meter } from './render/basic';
import { localChat, room, toggleChat } from './online.ts';
import {
  match,
  $,
  state,
  held,
  clock,
  queue,
  casts,
  aimPoint,
  clearInput,
  keyLabel,
  beep,
  show,
} from './app.ts';
import { undercover } from '../../shared/undercover.ts';
import { offset, distance, angle } from '../../shared/battle.ts';
import { cardLabel } from './portraits.ts';
import { circle, label, path, INK, rect, type HudPanel, timeText } from './draw.ts';
import type { Battle, Point } from '../../shared/battle.ts';
function updateChannel() {
  const local = !!localChat && !room;
  const active = (local || room?.active) && match?.caseFile;
  const canWhisper = room && active && match && !match.me.dead && undercover.brief(match, room!.slot)?.agent;
  if (room && !canWhisper) room.secretChat = false;
  const secret = !!room?.secretChat;
  const title = local ? '本局聊天 · 仅本机' : secret ? '卧底密聊' : '全房聊天';
  $('#channelTitle').textContent = title;
  $('#chat').setAttribute('aria-label', title);
  $('#chatToggle').setAttribute('aria-label', title);
  $('#chatToggle').title = title + ' (Enter)';
  $('#muteChat').hidden = local;
  $('#spyChannel').hidden = !canWhisper;
  $('#spyChannel').textContent = secret ? '切回全房' : '切换密聊';
  const muted = !!(active && match?.me.dead);
  $('#chatInput').disabled = muted;
  $('#chatInput').placeholder = muted
    ? '出局或倒地时不能发言'
    : local
      ? '输入消息或「提示」…'
      : secret
        ? '仅发送给存活卧底…'
        : '发给所有人…';
  $('#chatForm button').disabled = muted;
}
function setupCase() {
  if (!match) return;
  const panel = $('#casePanel');
  panel.hidden = !match.caseFile;
  $('#storyHud').hidden = !!match.caseFile;
  $('#debate').hidden = true;
  $('#game').classList.toggle('undercover', !!match.caseFile);
  updateChannel();
  if (!match.caseFile) return;
  const rule = undercover.rooms[match.size];
  panel.innerHTML =
    '<details open><summary id="caseRole"></summary><div id="caseBody">' +
    '<div id="caseGoal"></div><div id="caseClue"></div><div id="caseFeed"></div>' +
    '<button id="caseUse" hidden></button><div id="tricks"></div>' +
    '<details><summary>规则与记录</summary><div id="caseRules"></div><div id="caseHistory"></div></details></div></details>';
  $('#caseRules').textContent =
    `12 分钟内真件达到 ${rule.real} 分或淘汰全部卧底，快递员获胜。送达 ${rule.fake} 件假件、卧底人数追平或超时，卧底获胜。送件匿名。倒地后 15 秒内可救。中央站可验货，每人可在此召集一次会议，也可到遗体旁报告。` +
    (rule.spies === 1
      ? `单人卧底对快递员造成的伤害提高 ${undercover.soloAttack}%，受到快递员的伤害降低 ${undercover.soloDefense}%。`
      : '卧底共用调包冷却。') +
    `调包冷却 ${rule.swap} 秒。`;
  const use = $('#caseUse');
  use.onpointerdown = (e) => {
    if (state !== 'battle') return;
    use.setPointerCapture(e.pointerId);
    held.add('f');
  };
  use.onpointerup = use.onpointercancel = use.onlostpointercapture = () => held.delete('f');
  const tips = [
    `距未验包裹 135 内调包，${rule.spies > 1 ? '全队共用' : ''}冷却 ${rule.swap} 秒`,
    '屏蔽小地图 10 秒',
    '关闭监控并缩小视野 9 秒',
    '伪造离准星最近者的痕迹',
    '面前生成 9 秒路障',
    '发出 16 秒假求援',
  ];
  $('#tricks').innerHTML = undercover.skills
    .map((name, i) => '<button title="' + tips[i] + '" data-trick="' + i + '">' + name + '</button>')
    .join('');
  $('#tricks').onclick = (e) => {
    if (!(e.target instanceof HTMLElement) || !match) return;
    const i = e.target.dataset.trick;
    if (i == null || state !== 'battle' || clock) return;
    const key = 'trick' + i;
    queue.push(key);
    casts[key] = aimPoint() || offset(match.me, match.me.angle, 180);
  };
  $('#debate').onclick = (e) => {
    if (state !== 'battle' || !(e.target instanceof HTMLElement)) return;
    if (e.target.dataset.order) queue.push(e.target.dataset.order);
    if (e.target.id === 'discuss') toggleChat(true);
  };
  refreshCase();
}
function refreshCase() {
  const b = match!,
    c = b.caseFile!,
    f = b.me,
    info = undercover.brief(b, f.id);
  const put = (sel: string, txt: string) => {
    const el = $(sel);
    if (el.textContent !== txt) el.textContent = txt;
  };
  const role = $('#caseRole'),
    panel = $('#casePanel'),
    poll = $('#debate');
  if (!info || !c.pack) {
    panel.hidden = true;
    return;
  }
  const m = c.poll;
  panel.hidden = !!m;
  if (poll.hidden === !!m) {
    clearInput();
    poll.hidden = !m;
  }
  if (panel.dataset.channel !== [!!info.agent, f.dead].join()) {
    updateChannel();
    panel.dataset.channel = [!!info.agent, f.dead].join();
  }
  if (m) {
    const talking = m.phase === 'talk',
      key = [m.by, m.phase, f.dead, info.vote, m.ready.includes(f.id)].join();
    if (poll.dataset.key !== key) {
      poll.dataset.key = key;
      poll.innerHTML =
        '<div class="caseSeal">绝密快递　/　临时会议</div><h2></h2><div class="debateInfo"></div><p></p><div class="ballots"></div>';
      poll.querySelector('p')!.textContent =
        c.feed.slice(0, 4).join('　·　') + (info.intel ? '　你的线索 · ' + info.intel : '');
      const add = (txt: string, order?: string) => {
        const el = document.createElement('button');
        el.textContent = txt;
        if (order) el.dataset.order = order;
        else el.id = 'discuss';
        poll.querySelector('.ballots')!.append(el);
      };
      if (!f.dead && talking && !m.ready.includes(f.id)) add('准备投票', 'skipTalk');
      if (!f.dead && !talking && info.vote == null) {
        for (const o of b.fighters)
          if (o !== f && !o.dead) add('P' + (o.id + 1) + ' ' + cardLabel(o.p), 'vote' + o.id);
        add('弃票', 'abstain');
      }
      add(f.dead ? '查看聊天' : '打开聊天');
    }
    put('#debate h2', (talking ? '讨论' : '投票') + ' · ' + Math.ceil(m.left) + ' 秒');
    put(
      '.debateInfo',
      'P' +
        (m.by + 1) +
        (m.report != null ? ' 报告遗体' : ' 召集会议') +
        '　' +
        (f.dead
          ? '仅可旁观'
          : talking
            ? m.ready.includes(f.id)
              ? '等待其他玩家'
              : '所有真人准备后提前投票'
            : '已投 ' +
              m.count +
              ' 票 · ' +
              (info.vote == null ? '平票不驱逐' : info.vote < 0 ? '你已弃票' : '你投给了 P' + (info.vote + 1))),
    );
    return;
  }
  poll.dataset.key = '';
  role.classList.toggle('agent', info.agent);
  const partners = info.partners
    .filter((i: number) => i !== f.id)
    .map((i: number) => 'P' + (i + 1))
    .join('、');
  put(
    '#caseRole',
    'P' + (f.id + 1) + '　' + (info.agent ? '卧底' : '快递员') + (partners ? ' · 同伴 ' + partners : ''),
  );
  const q = c.pack,
    a = undercover.task(b, f),
    down = c.down[f.id];
  const tip = info.tip?.until > b.time ? info.tip.text : '';
  const goal = q.owner == null ? '前往金色信封取件' : q.owner === f.id ? '前往青色签收站' : '运输中 · 前往签收站';
  put(
    '#caseGoal',
    down
      ? '倒地 · ' + Math.ceil(down.until - b.time) + ' 秒内等待救援'
      : f.dead
        ? '已出局 · 观战中'
        : goal +
          (info.altered ? ' · 已调包' : q.checked ? ' · 已验真' : q.owner === f.id ? ' · 可到中央验货' : ''),
  );
  put(
    '#caseClue',
    [
      tip,
      info.intel,
      c.jam > b.time ? '信号中断' : '',
      c.black > b.time ? '停电' : '',
      c.event,
      c.urgent === c.serial ? '真件双倍' : '',
      c.alert ? '支援橙色警报点' : '',
    ]
      .filter(Boolean)
      .join(' · '),
  );
  put('#caseFeed', c.feed[0] || '');
  put('#caseHistory', c.feed.slice(1).join('\n'));
  $('#caseUse').hidden = !a;
  if (a) put('#caseUse', '长按 ' + keyLabel('f') + ' · ' + a[0] + ' ' + Math.floor(100 * c.progress[f.id]) + '%');
  const actions = $('#tricks');
  actions.hidden = !info.agent || f.dead;
  if (!actions.hidden)
    actions.querySelectorAll('button').forEach((el, i) => {
      const left = Math.ceil(info.cds[i] - b.time);
      el.disabled = left > 0 || clock > 0;
      const text = undercover.skills[i] + (left > 0 ? ' ' + left : '');
      if (el.textContent !== text) el.textContent = text;
    });
}
function finishCase(won: boolean, actions: string) {
  const b = match!,
    info = undercover.brief(b, b.me.id)!;
  $('#debate').hidden = $('#casePanel').hidden = true;
  beep(won ? 'win' : 'lose');
  const outcome = (b.winner ? '卧底' : '快递员') + '获胜';
  show(
    won ? '任务成功' : '任务失败',
    '<p id="caseOutcome"></p><div id="caseRoster"></div>' +
      '<details class="caseReport"><summary>作案与行动记录</summary><p></p></details>' +
      actions,
  );

  $('#caseOutcome').textContent = outcome + ' · ' + b.reason + '　真件 ' + b.score[0] + ' / 假件 ' + b.score[1];
  for (const f of b.fighters) {
    const row = document.createElement('div'),
      spy = info.partners.includes(f.id);
    row.className = spy ? 'agent' : '';
    row.textContent =
      'P' +
      (f.id + 1) +
      '　' +
      (spy ? '卧底' : '快递员') +
      '　' +
      cardLabel(f.p) +
      (f === b.me ? '（你）' : '') +
      '　' +
      f.kills +
      ' 击倒';
    $('#caseRoster').append(row);
  }
  $('.caseReport p').textContent = info.log?.join('\n') || '暂无记录';
}
function paintCase(c: CanvasRenderingContext2D, b: Battle, mini = 0) {
  const s = b.caseFile!,
    q = s.pack;
  if (!q) return;
  const pin = (p: Point, txt: string, color: string, r = 75, mark = '●') => {
    if (basic(c)) {
      const x = p.x * (mini || 1), y = p.y * (mini || 1), d = mini ? 3 : 14;
      circle(c, x, y, mini ? 6 : r, null, WHITE, 1.5);
      if (mark === '+' || mark === '×') {
        c.save();
        c.translate(x, y);
        if (mark === '×') c.rotate(Math.PI / 4);
        path(c, [-d, 0, d, 0], null, WHITE, 2);
        path(c, [0, -d, 0, d], null, WHITE, 2);
        c.restore();
      } else if (mark === '收') path(c, [x-d, y-d, x, y+d, x+d, y-d], WHITE);
      else if (mark === '验') circle(c, x, y, d, null, WHITE, 2);
      else rect(c, x-d, y-d, d*2, d*2, WHITE);
      return;
    }
    if (mini) {
      circle(c, p.x * mini, p.y * mini, 6, '#10152c', color, 1.5);
      label(c, mark, p.x * mini, p.y * mini, 10, color, 'center');
    } else {
      circle(c, p.x, p.y, r, color + '14', color, 2);
      label(c, txt, p.x, p.y - r - 13, 16, color, 'center', 4);
    }
  };
  pin(s.meeting, s.black > b.time ? '中央站 · 监控中断' : '中央站 · 验货 / 会议', '#c4aeff', 155, '验');
  if (!mini && s.black <= b.time) {
    c.setLineDash([8, 13]);
    circle(c, s.meeting.x, s.meeting.y, 350, null, '#c4aeff88', 2);
    c.setLineDash([]);
  }
  if (!mini && !b.me.dead && s.jam <= b.time) {
    const target = q.owner == null ? q : s.to;
    if (distance(b.me, target) > 190) {
      c.save();
      c.translate(b.me.x, b.me.y);
      c.rotate(angle(b.me, target));
      path(c, [94, 0, 70, -12, 76, 0, 70, 12], q.owner == null ? '#ffcf55' : '#67ffe2', INK, 2);
      c.restore();
    }
  }
  pin(s.to, '签收站', '#67ffe2', 96, '收');
  if (q.owner == null || q.owner === b.me.id)
    pin(q, q.owner == null ? '绝密快递 · 取件' : '运输中', '#ffcf55', q.owner == null ? 68 : 38, '✉');
  if (!mini && q.owner == null) {
    rect(c, q.x - 26, q.y - 17, 52, 34, '#ffcf55');
    path(c, [q.x - 26, q.y - 17, q.x, q.y + 3, q.x + 26, q.y - 17], null, INK, 4);
  }
  for (const [id, p] of Object.entries<Point & { until: number }>(s.down))
    pin(p, 'P' + (+id + 1) + ' · 救援 ' + Math.ceil(p.until - b.time) + 's', '#8bff9c', 60, '+');
  for (const p of s.bodies) pin(p, 'P' + (p.id + 1) + ' · 报告', '#ff9aa6', 40, '×');
  if (s.alert) pin(s.alert, '紧急求援', '#ff9b48', 94, '!');
  for (const u of s.monsters)
    if (u.hp > 0) {
      if (!mini) {
        circle(c, u.x, u.y, 28, '#431742', '#ff88ff', 3);
        path(
          c,
          [
            u.x - 22,
            u.y - 25,
            u.x - 25,
            u.y - 44,
            u.x - 7,
            u.y - 27,
            u.x + 8,
            u.y - 27,
            u.x + 25,
            u.y - 44,
            u.x + 22,
            u.y - 25,
          ],
          '#ff99f6',
        );
        label(c, '◆ ◆', u.x, u.y, 14, '#ffe8ff');
      }
      pin(u, '入侵者 · ' + Math.ceil(u.hp), '#ff88ff', 32, '!');
    }
}
function caseHud(c: CanvasRenderingContext2D, b: Battle, mid: number, glass: HudPanel) {
  const rule = undercover.rooms[b.size];
  glass(mid - 108, 15, 216, 56, '#bcaaff99');
  if (basic(c)) {
    monoCaption(c, b.score[0] + '/' + rule.real, mid - 72, 35, 15, 52);
    monoCaption(c, timeText(Math.ceil(b.timer)), mid, 35, 16, 72);
    monoCaption(c, b.score[1] + '/' + rule.fake, mid + 72, 35, 15, 52);
    const progress = b.caseFile!.progress[b.me.id];
    if (progress) meter(c, mid - 64, 53, 128, 9, progress);
    return;
  }
  label(
    c,
    `真件 ${b.score[0]}/${rule.real}     ${timeText(Math.ceil(b.timer))}     假件 ${b.score[1]}/${rule.fake}`,
    mid,
    33,
    15,
    '#fff',
  );
  const info = undercover.brief(b, b.me.id);
  label(
    c,
    info ? (info.agent ? '卧底 · 调包或阻止交付' : '快递员 · 护送真件') : '正在分配身份',
    mid,
    55,
    13,
    info?.agent ? '#ff9a90' : '#77ffdd',
  );
}

export { setupCase, finishCase, refreshCase, paintCase, caseHud, updateChannel };
