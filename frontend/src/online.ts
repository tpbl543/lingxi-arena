import { updateBeforePlay } from './page-update';
import { shooterWarning, towerConflict } from '../../shared/tower-draft';
import { equipped } from './loadout';
import { skinFor, traitText } from '../../shared/skins';
import { selectedTrait } from '../../shared/traits';
import { validName } from '../../shared/accounts';
import { dress } from './render/mastery';
import { portrait, updateLineup } from './render/lineup';
import { duelNames, paired, scoreText, type DuelRound } from './duel-series';
import { rosterStats } from './handbook';
import './draft.css';
import { readPack } from '../../shared/beasts.ts';
import { readDoubles } from '../../shared/doubles.ts';
import { POWERS, LEVELS } from '../../shared/powers.ts';
import { players, fillCanvas, skinCard, cardLabel as abilityLabel } from './portraits.ts';
import {
  format,
  setState,
  show,
  button,
  icon,
  size,
  selected,
  $,
  match,
  state,
  showShop,
  clearInput,
  clearMatch,
  difficulty,
  resolveMap,
  start,
  back,
  keyLabel,
  modal,
  setClock,
  beep,
  clock,
  aimPoint,
} from './app.ts';
import {tint as applyInk} from './render/regalia';
import {validGifts} from '../../shared/gifts';
import { Dispatch } from '../../shared/dispatch/match';
import { validDispatch } from '../../shared/dispatch/view';
import { validCity } from '../../shared/city/objectives';
import { canSwapTeam } from '../../shared/modes';
import { factions, freightSide, validFreight } from '../../shared/freight.ts';
import { modeTitle, preferences, navigation } from './lobby.ts';
import { WHITE, TEAM_COLORS } from './draw.ts';
import { undercover } from '../../shared/undercover.ts';
import { updateChannel } from './case-ui.ts';
import { arenas } from '../../shared/maps.ts';
import { baseHealth, distance, clamp, angle } from '../../shared/battle.ts';
import { worldFields, fighterFields } from '../../shared/snapshot.ts';
import { equipment, gearLimit } from '../../shared/tactics.ts';
import { gameProfiles } from './accounts.ts';
import { readIceSettings } from './rtc/ice-settings';
import { directHelp, settings, exchange } from './rtc/menu';
import { Negotiation } from './rtc/handoff';
import { DirectSession } from './rtc/session';
import { suspendPresence } from './presence-ui';
import { Session, readReturn, heldRoom, rememberRoom, type Events } from './network.ts';
import { tiers } from '../../shared/career';
import { rangeStepMs, searchRadius, fillAfterMs } from '../../shared/matchmaking';
import { quickLevel, competitiveQueue, requiresFullRoster, chatText as cleanChat } from '../../shared/protocol.ts';
import type { Config, Input, Options, Mode, Frame, Notice } from '../../shared/protocol.ts';
import { isWorldFrame } from '../../shared/snapshot.ts';
import { predictWalk, type Motion } from './prediction.ts';
type ClientRoom = Motion & {
  direct?: DirectSession;
  negotiation?: Negotiation;
  continued?: boolean;
  duel?: DuelRound;
  quick: boolean;
  privateRoom?: boolean;
  active: boolean;
  ready: boolean;
  slot: number;
  server: Session | DirectSession;
  config?: Config;
  code?: string;
  deadline?: number;
  lockUntil?: number;
  search?: { tier: number; since: number; fillAt?: number; reselect?: boolean };
  spectator?: boolean;
  countdown?: number;
  motionMs: number;
  rejoining?: boolean;
  secretChat?: boolean;
  muted?: boolean;
  local?: false;
  lastSent?: number;
};
type LocalChat = { local: true; slot: number; config: { mode: Mode }; muted?: boolean; lastSent?: number };
let room: ClientRoom | null = null;
const validPower = (p: number | null) => p != null && Number.isInteger(p) && p >= 0 && p < POWERS.length;
function requireLogin() {
  if (gameProfiles.loggedIn()) return true;
  setState('help');
  show(
    '联机对战需要登录',
    button('back', icon('cross'), 'close') +
      '<p>请先注册并登录游戏账号，再进入服务器房间或快速匹配。游客可单机练习或使用好友直连。</p>' +
      button('register', '注册账号') +
      button('signIn', '已有账号，登录', 'secondary') +
      button('back', '返回', 'secondary'),
  );
  return false;
}
function wantsQuickRTC() {
  return navigation.casual && format !== 'spy' && navigation.rtcOptIn;
}
function quickMenu() {
  if (!requireLogin()) return;
  setState('room');
  show(
    navigation.casual ? '休闲匹配 · 不计战绩' : '竞技匹配',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<div class="matchSetup"><figure id="priorityPick"><canvas width="680" height="680"></canvas><figcaption></figcaption></figure>' +
      '<section><h3>' + modeTitle(format, size) + '</h3>' +
      (wantsQuickRTC() ? '<p>随机加入休闲 RTC 等待房，没有合适的房间时自动创建。</p>' : '') +
      (navigation.casual
        ? '<p>请在 60 秒内锁定角色。全员锁定 5 秒后开战，空位由 AI 补齐。</p>'
        : '<p>请在 60 秒内锁定角色。优先匹配同段位，每 ' + rangeStepMs / 1000 + ' 秒扩大一档搜索范围。</p>' +
          (format === 'duel' ? '<p>单挑需要两名真人，双方锁定 5 秒后开战。</p>' :
            '<p>满员并锁定后倒计时 5 秒。等候 ' + fillAfterMs / 1000 + ' 秒仍缺人时，由 AI 补位，一人也能开战。' +
            'AI 补位不影响真人计分。' + '</p>')) +
      '<div class="matchActions">' + button('back', '返回', 'secondary') +
      button('match', '开始匹配') + '</div></section></div>',
  );
  const hero = players.find(card => card.p === selected)!;
  const preview = $('#priorityPick');
  preview.dataset.inspect = String(selected);
  preview.querySelector('figcaption')!.textContent = '预选　' + abilityLabel(selected);
  fillCanvas(preview.querySelector('canvas')!, skinCard(hero, equipped(selected).skin));
}
function updateQueue(r: ClientRoom) {
  if (r !== room || r.active || !r.ready || !r.config) return;
  const mine = r.config.seats[r.slot];
  const missing = r.config.seats.filter(s => !s || s.away).length;
  const now = performance.now();
  const seconds = (end:number) => Math.max(0, Math.ceil((end-now)/1000));
  const range = document.getElementById('queueRange');
  const search = r.search;
  if (range) {
    range.hidden = !search || !!r.deadline || !missing || r.rejoining === true;
    if (!range.hidden && search) {
      const elapsed = now - search.since;
      const radius = searchRadius(elapsed);
      const low = Math.max(0, search.tier - radius);
      const high = Math.min(tiers.length - 1, search.tier + radius);
      const full = low === 0 && high === tiers.length - 1;
      const label = full ? '全部段位' : low === high ? tiers[low] : tiers[low] + ' – ' + tiers[high];
      range.textContent = '搜索范围　' + label + (full ? '' : ' · ' + seconds(search.since + (radius + 1) * rangeStepMs) + ' 秒后扩大');
    }
  }
  const text = r.rejoining ? '正在重新连接…' : r.negotiation ? '正在建立 RTC 直连…' :
    r.deadline ? (r.deadline > now ? seconds(r.deadline)+' 秒后自动开战' : '准备开战…') :
    mine?.locked && missing && requiresFullRoster(r.quick, r.config) ? '还差 1 人，等待对手' :
    mine?.locked && missing && search?.fillAt !== undefined && !r.config.seats.some(s => s?.away) ?
      (search.fillAt > now ? '还差 ' + missing + ' 人 · ' + seconds(search.fillAt) + ' 秒后可补 AI' : '等待全员锁定 · AI 补位') :
    mine?.locked ? (r.direct && r.config.seats.filter(Boolean).length < 2 ? '等待好友加入' : '等待其他玩家锁定') :
    '锁定剩余 ' + seconds(r.lockUntil!) + ' 秒';
  const status = $('#queueStatus');
  if (status) status.textContent = (r.quick && r.config.assisted ? 'RTC 直连 · ' : '') + text;
}

const chatInterval = 800;
// 单机记录独立于网络房间，不会进入匹配、存档或联机传输。
let localChat: LocalChat | null = null;
// Local to this match. A replacement in the same seat must not inherit a mute.
const mutedSpeakers = new Map<number, string>();
const unreadSpeakers = new Set<number>();
function readChat() {
  unreadSpeakers.clear();
  $('#chatToggle').classList.remove('unread');
}
export function speakerMuted(slot: number) {
  return mutedSpeakers.get(slot) === (room?.config?.seats[slot]?.name ?? '');
}
export function speakerControl(slot: number) {
  const current = room;
  const seat = current?.config?.seats[slot];
  if (!current || !seat || (slot === current.slot && !current.spectator)) return;
  const name = seat.name ?? '';
  return {
    active: speakerMuted(slot),
    toggle() {
      if (room !== current || room.config?.seats[slot] !== seat) return;
      if (speakerMuted(slot)) {
        mutedSpeakers.delete(slot);
        return;
      }
      mutedSpeakers.set(slot, name);
      for (const row of document.querySelectorAll('#chatLog [data-sender], #messageFeed [data-sender]')) {
        if ((row as HTMLElement).dataset.sender === String(slot)) row.remove();
      }
      unreadSpeakers.delete(slot);
      if (!unreadSpeakers.size) readChat();
    },
  };
}
function resetChat() {
  mutedSpeakers.clear();
  localChat = null;
  $('#game').append($('#chat'));
  $('#chat').hidden = $('#chatToggle').hidden = true;
  readChat();
  $('#chatToggle').setAttribute('aria-expanded', 'false');
  $('#chatInput').value = '';
  $('#chatLog').textContent = '';
  $('#messageFeed').replaceChildren();
  $('#muteChat').setAttribute('aria-pressed', String(false));
  $('#muteChat').textContent = '屏蔽消息';
}
function startBattleChat(online: boolean) {
  if (!match) return;
  if (!online) {
    resetChat();
    localChat = { slot: 0, local: true, config: { mode: match.mode } };
  }
  $('#game').append($('#chat'));
  $('#chatToggle').hidden = !!room?.spectator;
  toggleChat(false);
}
function localTip(mode: Mode) {
  return {
    dispatch: '打开双层地图查看同号传送门，靠近取件，敌站站定长按互动投递，收件方可长按拒收。',
    city: '潮汐双港已扩大至推塔同等大小。角色技能和觉醒照常使用。送己方塔到对岸部署圈守 8 秒得 2 分，夺敌塔回己方金圈守 5 秒得 1 分。先得 6 分获胜。',
    gift: '靠近拾取，送回己方基地得分。最后 30 秒双倍，平分加时。阵亡掉落，5 秒复活。',
    duel: '只有一条命。利用掩体躲避攻击，注意缩圈，留好体力再反击。',
    solo: '利用草丛避开交火，留好闪避，注意安全区。',
    bomb: '安放和拆除时站定并长按互动键，移动会中断。',
    tower: '跟着兵线拆塔，打穿一路后再进攻水晶。',
    freight: '按住互动键取件、贴身偷盗或采样。拿到货后看方向箭头。超市集齐三份样本时注意运输车。',
    spy: '在中央站验货或开会。遇到倒地队友，先确认周围是否安全。',
  }[mode];
}
function displayChat(r: ClientRoom | LocalChat, slot: number, text: string, secret = false) {
  if (!r.config) return;
  if ((r.muted && slot !== r.slot) || (!r.local && speakerMuted(slot))) return;
  const log = $('#chatLog');
  const row = document.createElement('div');
  row.dataset.sender = String(slot);
  const sender = document.createElement('b');
  sender.textContent = (secret ? '[密聊] ' : '') + (slot === r.slot ? '你 · ' : '') + 'P' + (slot + 1);
  if (r.local) sender.textContent = slot === 0 ? '你' : '对战提示';
  const team =
    r.config.mode === 'freight'
      ? freightSide(slot, r.local ? preferences.firstSide : r.config.firstSide, r.local ? 0 : r.config.rotation)
      : (slot + (r.local ? 0 : r.config.rotation ?? 0)) % 2;
  sender.style.color = ['solo', 'spy', 'duel'].includes(r.config.mode) ? WHITE : TEAM_COLORS[team];
  const seat='seats' in r.config?r.config.seats[slot]:null;
  if (!r.local && r.config.mode!=='spy' && seat?.name) {
    sender.textContent=(slot===r.slot?'你 · ':'')+seat.name;
    applyInk(sender,seat.look);
  }
  row.append(sender, document.createTextNode(text));
  log.append(row);
  if (log.childElementCount > 40) log.firstChild?.remove();
  log.scrollTop = log.scrollHeight;
  if ($('#chat').hidden) {
    unreadSpeakers.add(slot);
    $('#chatToggle').classList.add('unread');
    if (state === 'battle') {
      const feed = $('#messageFeed');
      const notice = row.cloneNode(true) as HTMLElement;
      feed.append(notice);
      if (feed.childElementCount > 4) feed.firstElementChild?.remove();
      window.setTimeout(() => notice.remove(), 5000);
    }
  }
}
function toggleChat(open: boolean) {
  if (open && room?.spectator) return;
  if (open && state === 'battle' && !$('#store').hidden) showShop(false);
  clearInput();
  $('#chat').hidden = !open;
  $('#chatToggle').setAttribute('aria-expanded', String(open));
  if (open) {
    $('#messageFeed').replaceChildren();
    readChat();
    $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
    $('#chatInput').focus();
  } else if ($('#game').contains(document.activeElement)) (document.activeElement as HTMLElement)?.blur();
}
function bindChat() {
  $('#spyChannel').onclick = () => {
    if (room?.active && match?.caseFile && !match.me.dead && undercover.brief(match, room.slot)?.agent) {
      room.secretChat = !room.secretChat;
      updateChannel();
    }
  };
  $('#muteChat').onclick = () => {
    if (!room) return;
    room.muted = !room.muted;
    $('#muteChat').setAttribute('aria-pressed', String(room.muted));
    $('#muteChat').textContent = room.muted ? '恢复消息' : '屏蔽消息';
    if (room.muted) {
      readChat();
      $('#chatLog').textContent = '';
      $('#messageFeed').replaceChildren();
    }
  };
  $('#chatForm').onsubmit = (event) => {
    event.preventDefault();
    const input = $('#chatInput');
    const text = cleanChat(input.value);
    const r = room || localChat;
    if (!r || input.disabled || !text) return;
    if (!r.local && (!r.ready || r.rejoining || !r.server?.open)) {
      input.setCustomValidity('等待重连，消息尚未发送');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    if (!r.local && performance.now() - (r.lastSent ?? -Infinity) < chatInterval) {
      input.setCustomValidity('发送太快，请稍后再试');
      input.reportValidity();
      input.setCustomValidity('');
      return;
    }
    r.lastSent = performance.now();
    if (r.local) {
      displayChat(r, 0, text);
      if (/^(提示|帮助|怎么打|[?？])$/.test(text)) displayChat(r, 1, localTip(r.config.mode));
    } else r.server.send({ type: 'chat', text, secret: !!r.secretChat });
    input.value = '';
    input.focus();
  };
}

function onlineMenu(invite = '') {
  if (!requireLogin()) return;
  setState('room');
  const code = invite || (/^#room=[A-Z0-9]{8}$/.test(location.hash) ? location.hash.slice(6) : '');
  show(
    '邀请码连接',
    button('back', icon('cross'), 'close') +
      '<label class="autoRoute"><input type="checkbox" id="codeRTC"> 使用服务器辅助 RTC 直连</label>' +
      '<div class="joinRow"><input id="roomCode" maxlength="8" placeholder="输入 8 位房间码" aria-label="房间码" autocomplete="off"><button data-action="join">加入</button></div>' +
      '<p>仅与信任的朋友分享房间码。开战后可旁观或接管 AI，中途加入不计个人战绩。</p><p id="netStatus" role="status"></p>',
  );
  $('#roomCode').value = code;
  $('#roomCode').onpaste = (e) => {
    const pasted = e.clipboardData
      ?.getData('text')
      .trim()
      .match(/(?:^|#room=)([a-z0-9]{8})$/i);
    if (!pasted) return;
    e.preventDefault();
    $('#roomCode').value = pasted[1].toUpperCase();
  };
  $('#roomCode').onkeydown = (e) => {
    if (e.key === 'Enter' && !e.isComposing) joinRoom();
  };
}
function joinRoom() {
  const code = $('#roomCode').value.toUpperCase().trim();
  if (!/^[A-Z2-9]{8}$/.test(code)) {
    $('#netStatus').textContent = '请输入 8 位房间码';
    return;
  }
  connectRoom(code, false, null, undefined, !!document.querySelector<HTMLInputElement>('#codeRTC')?.checked);
}
function showAssembly(r: ClientRoom, m: Extract<Notice, { type: 'assembly' }>) {
  if (r.active || r.direct) return;
  rememberRoom();
  Object.assign(r, { ready: true, quick: m.quick, code: m.code, slot: m.slot });
  clearInterval(r.countdown);
  if (!$('#assemblyCount')) {
    if ($('#castPicks')) $('#game').append($('#chat'));
    show('正在集合',
      '<div class="assemblyHead">已连接 <strong id="assemblyCount" role="status"></strong><span id="assemblyTime"></span></div>' +
      '<div id="arrivalSeats"></div><p>到齐立即开战。' +
      (m.quick && !r.config ? '正在等待其他玩家。' :
        r.config && requiresFullRoster(m.quick, r.config) ? '单挑超时未到齐将取消本局。' : '超时未到的玩家由 AI 暂代。') + '</p>' +
      button('back', '退出房间', 'secondary'));
  }
  $('#assemblyCount').textContent = m.players.filter(p => p.online).length + ' / ' + m.players.length;
  $('#arrivalSeats').replaceChildren(...m.players.map(p => {
    const face = portrait(p.p, p.name);
    face.classList.toggle('waiting', !p.online);
    const status = document.createElement('small');
    status.textContent = p.online ? '✓ 已连接' : '连接中…';
    face.append(status);
    return face;
  }));
  const until = performance.now() + m.remaining;
  const time = $('#assemblyTime');
  const update = () => {
    const seconds = Math.ceil((until - performance.now()) / 1000);
    time.textContent = seconds > 0 ? '最多等待 ' + seconds + ' 秒' : '正在确认连接…';
  };
  update();
  r.countdown = window.setInterval(update, 250);
}

function clearRetry() {
  document.getElementById('retryRoom')?.remove();
}
function showRetry(server:Session) {
  clearRetry();
  const bar=document.createElement('div');
  bar.id='retryRoom';
  bar.innerHTML='<span role="status">正在重连…</span><button>立即重试</button><button>断开选项</button>';
  bar.querySelector('button')!.onclick=()=>server.retryNow();
  bar.querySelectorAll('button')[1].onclick=()=>{
    if(room?.server!==server || !room.rejoining || !room.code)return;
    rememberRoom(room.code);
    back();
    resumeGame();
  };
  (modal.open ? modal : document.body).append(bar);
}
function closeRoom() {
  clearRetry();
  if (room) {
    clearInterval(room.countdown);
    room.negotiation?.cancel();
    room.server.close();
    if (room.direct) suspendPresence(false);
    room = null;
    navigation.connected = false;
  }
  resetChat();
  updateChannel();
}
function netFail(msg: string) {
  if (state === 'end') {
    closeRoom();
    for(const el of document.querySelectorAll<HTMLButtonElement>('.resultActions [data-action=rematch],.resultActions [data-action=rotate]')) el.disabled=true;
    return;
  }
  const direct = !!room?.direct;
  const quick = room?.quick;
  closeRoom();
  clearInput();
  setState('room');
  clearMatch();
  $('#game').hidden = true;
  $('#lobby').hidden = false;
  show(
    '联机提示',
    '<p id="netProblem" role="alert"></p>' +
      button('start', '先和 AI 对战') +
      (direct ? '' : quick ? button('quick', '重新匹配') : button('online', '重新连接')) +
      button('manualRoutes', '手动连接', 'secondary') +
      button('back', '返回', 'secondary'),
  );
  $('#netProblem').textContent = msg;
}
function directMenu(offer = '', hosting = false) {
  closeRoom();
  setState('room');
  if (!window.RTCPeerConnection)
    return show('好友直连', '<p>此浏览器不支持好友直连，请更换浏览器。</p>' + button('back', '返回'));
  show(
    '好友直连',
    button('back', icon('cross'), 'close') +
      directHelp(hosting) +
      (hosting ? button('rtcHost', '创建直连房间') : button('rtcJoin','接受邀请')),
  );
  settings(offer);
}
function inviteFriend() {
  if (room?.direct?.host) exchange(room.direct);
}
function connectRoom(
  code = '',
  queueing: boolean | 'again' = false,
  saved: ReturnType<typeof readReturn> = null,
  direct?: 'host' | 'guest',
  joinRTC = false,
  opponent?: string,
  recovery?: 'resume'|'leave',
) {
  if (!saved && !recovery && updateBeforePlay()) return;
  if (!direct && !requireLogin()) return;
  const ice = direct ? readIceSettings() : null;
  if (direct && !ice) return;
  const offer = direct === 'guest' ? document.querySelector<HTMLTextAreaElement>('#rtcOffer')!.value : '';
  closeRoom();
  if (direct) suspendPresence(true);
  const quick = saved?.quick ?? !!queueing;
  const options: Options = opponent ? {mode:"duel",size:2,map:0,level:quickLevel} : { mode: format, size, level: !queueing ? difficulty : quickLevel, map: resolveMap() };
  if (queueing) options.casual = navigation.casual;
  if (options.mode === 'freight') options.firstSide = preferences.firstSide;
  if (location.hash.startsWith('#room=')) history.replaceState(null, '', location.pathname + location.search);
  setState('room');
  show(
    direct ? '好友直连' : quick ? '快速匹配' : '服务器房间',
    '<p id="netProgress">正在连接…</p>' + button('back', '取消', 'secondary'),
  );
  const events: Events = {
    admission: gameProfiles.admission,
    error: (msg) => {
      if (r !== room) return;
      if (recovery || saved) rememberRoom();
      if (state !== 'end') return netFail(msg);
      closeRoom();
      const again = document.querySelector<HTMLButtonElement>('[data-action=rematch]');
      if (again) {
        again.disabled = true;
        again.textContent = '房间已关闭';
      }
    },
    status(retrying) {
      if (r !== room) return;
      r.rejoining = retrying;
      if(retrying && r.server instanceof Session) showRetry(r.server);
      else clearRetry();
      if (retrying) {
        r.negotiation?.cancel();
        r.negotiation=undefined;
        r.prediction = null;
        r.motionAt = null;
        clearInput();
        if ($('#netStatus')) $('#netStatus').textContent = '连接中断，正在重连…';
      }
    },
    world(frame) {
      if (r === room && r.active) readWorld(frame);
    },
    notice(m) {
      if (r !== room) return;
      switch (m.type) {
        case 'occupied':
          closeRoom();
          rememberRoom(m.code);
          return resumeGame();
        case 'released':
          rememberRoom();
          back();
          return;
        case 'prepare':
          if (!(r.server instanceof Session) || r.active || m.slot!==r.slot) return;
          if (!r.server.rtcOptIn) return r.server.send({type:'rtc',step:'fail',id:m.id});
          r.negotiation?.cancel();
          r.negotiation=new Negotiation(m,c=>r.server.send(c));
          $('#netStatus').textContent='正在建立 WebRTC 直连…';
          r.negotiation.start();
          return;
        case 'signal':
          if (r.negotiation?.plan.id===m.id) void r.negotiation.receive(m.from,m.data);
          return;
        case 'cancelRTC':
          if (r.negotiation?.plan.id===m.id) {
            r.negotiation.cancel();
            r.negotiation=undefined;
          }
          return;
        case 'commitRTC': {
          const pending=r.negotiation;
          if (!pending || pending.plan.id!==m.id) return;
          r.server.close();
          r.negotiation=undefined;
          suspendPresence(true);
          const next=new DirectSession(events,{});
          r.direct=r.server=next;
          try { next.adopt(pending); }
          catch { pending.cancel(); netFail('直连已中断，请重新进入房间。'); }
          return;
        }
        case 'assembly':
          return showAssembly(r, m);
        case 'liveChoices':
          showLiveChoices(r,m.available,m.remaining);
          return;
        case 'roster': {
          if(!r.direct)rememberRoom();
          if (m.rematch && state === 'end') {
            resetChat();
            clearMatch();
            setState('room');
            $('#game').hidden = true;
            $('#lobby').hidden = false;
            Object.assign(r,{continued:true,active:false,prediction:null,motionAt:null,secretChat:false,muted:false});
          }
          const merged = r.ready && r.code !== m.code && m.quick;
          if (merged) resetChat();
          const now = performance.now();
          const changedLeader = r.slot !== m.slot && (m.slot === 0 || r.slot === 0);
          Object.assign(r, {
            ready: true,
            quick: m.quick,
            config: m.config,
            code: m.code,
            slot: m.slot,
            search: m.search && { tier: m.search.tier, since: now - m.search.elapsed,
              fillAt: m.search.fillIn === undefined ? undefined : now + m.search.fillIn, reselect: m.search.reselect },
            lockUntil: now + m.lockRemaining,
            deadline: m.remaining < 0 ? 0 : now + m.remaining,
          });
          if ((merged || changedLeader) && $('#castPicks')) {
            $('#game').append($('#chat'));
            clearInterval(r.countdown);
            buildPicker(r);
          }
          showSeats();
          break;
        }
        case 'votes': {
          const button = document.querySelector<HTMLButtonElement>('[data-action=rematch]');
          if (!button || state !== 'end') return;
          button.dataset.ready = String(m.mine);
          button.textContent = r.direct && m.total < 2 ? '好友已离开' :
            (m.mine ? '取消准备' : '再来一局') + (m.swap ? ' · 交换阵营' : '') + ' · ' + m.ready + ' / ' + m.total;
          button.disabled = !!r.direct && m.total < 2;
          return;
        }
        case 'substitute': {
          const { slot, name } = m;
          if (r.direct || !r.active || !match || !r.config || !validName(name) ||
              !Number.isInteger(slot) || !match.fighters[slot]) return;
          const pick = r.config.seats[slot];
          if (pick && (!pick.away || pick.name)) return;
          mutedSpeakers.delete(slot);
          r.config.seats[slot] = { p: match.fighters[slot].p, name, takeover: true };
          dress(match, r.config);
          break;
        }
        case 'begin':
          clearInterval(r.countdown);
          if(!r.direct)rememberRoom();
          r.spectator = !!m.spectator;
          r.privateRoom = !!m.privateRoom;
          Object.assign(r, { ready: true, config: m.config, slot: m.slot });
          if (!r.direct) Object.assign(r, { quick: m.quick, code: m.code });
          if (!r.active) {
            r.active = true;
            start({ ...m.config, openingCarrier: m.openingCarrier });
          } else if (match) dress(match, m.config);
          break;
        case 'taken':
          $('#netStatus').textContent = m.message;
          break;
        case 'chat':
          displayChat(r, m.slot, m.text, m.secret);
          break;
      }
    },
  };
  const allowRTC = saved ? saved.rtcOptIn === true : code ? joinRTC :
    quick ? wantsQuickRTC() : !opponent && format !== 'spy' && navigation.assisted;
  navigation.joinRTC = false;
  const server = ice ? new DirectSession(events, ice) : new Session(events, allowRTC);
  const r: ClientRoom = {
    direct: server instanceof DirectSession ? server : undefined,
    quick,
    active: false,
    ready: false,
    slot: -1,
    server,
    motionAt: null,
    motionMs: 67,
  };
  room = r;
  navigation.connected = true;
  if (server instanceof DirectSession) {
    if (direct === 'host') server.create(options);
    else exchange(server, offer);
    return;
  }
  server.connect(
    recovery ? {type:'recover',code,leave:recovery==='leave'} : saved
      ? { type: 'resume', code: saved.code, ticket: saved.ticket }
      : queueing
        ? { type: 'queue', options, p: selected }
        : code
          ? { type: 'join', code }
          : { type: 'create', options, opponent, listed: !opponent && navigation.hosting === 'public' },
    queueing === 'again',
  );
}
export function repeatQueue(previous?: DuelRound) {
  connectRoom('', 'again');
  if (room?.quick) room.duel = previous;
}
function resumeGame() {
  const code = heldRoom;
  if (!code) {
    const t = readReturn();
    if (t) connectRoom(t.code, false, t);
    else back();
    return;
  }
  setState('room');
  show('已在房间中', '<p>房间 <strong>'+code+'</strong> 仍保留你的席位。重新加入会断开其他页面上的对局连接。</p>'+
    '<button class="primary" id="recoverRoom">重新加入</button><button id="releaseRoom">永久断开</button>'+
    button('back','稍后处理','secondary'));
  $('#recoverRoom').onclick=()=>connectRoom(code,false,null,undefined,false,undefined,'resume');
  $('#releaseRoom').onclick=()=>{
    show('放弃当前席位？','<p>永久断开后，所有设备都无法再恢复这个席位。</p>'+
      '<button id="confirmRelease">确认永久断开</button>'+button('returnGame','取消','secondary'));
    $('#confirmRelease').onclick=()=>connectRoom(code,false,null,undefined,false,undefined,'leave');
  };
}
function offerReturn() {
  const t = readReturn();
  $('#returnGame').hidden = !t && !heldRoom;
  if (location.hash.startsWith('#room=') || !gameProfiles.loggedIn()) return false;
  if (t && (!heldRoom || t.code === heldRoom)) connectRoom(t.code,false,t);
  else if(heldRoom) resumeGame();
  else return false;
  return true;
}
function pickInRoom(p: number) {
  if (room?.ready && !room.active) room.server.send({ type: 'pick', p });
}
function lockRole() {
  if (!room?.ready || room.active) return;
  const power = room.config?.seats[room.slot]?.p;
  if (power == null) return;
  const {skin, trait} = equipped(power);
  // Only manual RTC accepts the peer's selection. Server rooms read their own signed-in profile.
  room.server.send(room.direct ? {type:'lock', loadout:{skin,trait}} : {type:'lock'});
}

function showLiveChoices(r: ClientRoom, available: (number|null)[], remaining: number) {
  const end = performance.now() + remaining;
  if (!$('#liveChoices')) {
    show('对战进行中', button('back',icon('cross'),'close') +
      '<p>接管存活的 AI 会沿用其当前状态，本局不计个人战绩。旁观期间不能发言或操作。</p>' +
      '<p class="inspectTip">右键或长按角色查看图鉴</p><div id="liveChoices"></div><p id="netStatus"></p>' + button('watch','仅旁观','secondary'));
    modal.querySelector<HTMLButtonElement>('[data-action=watch]')!.onclick = () => r.server.send({type:'watch'});
    r.countdown = window.setInterval(() => {
      if ($('#liveChoices')) $('#menuTitle').textContent = '对战进行中 · ' + Math.max(0,Math.ceil((end-performance.now())/1000)) + ' 秒';
    },250);
  }
  const list = $('#liveChoices');
  list.replaceChildren();
  available.forEach((p,slot) => {
    if (p === null || !validPower(p)) return;
    const btn = document.createElement('button');
    btn.dataset.takeover = String(slot);
    btn.dataset.inspect = String(p);
    btn.append(portrait(p,'AI · P'+(slot+1)), '接管 · '+abilityLabel(p));
    btn.onclick = () => r.server.send({type:'takeover',slot});
    list.append(btn);
  });
  if (!list.childElementCount) list.textContent = '暂无可接管的 AI';
}
function buildPicker(r: ClientRoom) {
  if (!r.config) return;
  const conf = r.config;
  const competitive = competitiveQueue(r.quick, conf);
  show(
    r.direct ? '好友直连' : r.quick ? (conf.casual ? '休闲匹配 · 不计战绩' : '竞技匹配') : '服务器房间',
    button('back', icon('cross') + '<span class="sr">离开房间</span>', 'close') +
      '<div class="roomPanel">' +
      (r.quick
        ? ''
        : r.direct
          ? '<div class="invite">' +
            (r.slot === 0 ? button('rtcInvite', '邀请好友') : '好友直连') +
            '</div><small id="roomRoute" role="status"></small>'
          : '<div class="invite"><strong>' +
            r.code +
            '</strong><button data-action="copy">复制邀请</button></div><small id="roomRoute" role="status"></small>') +
      '<div class="seats"></div><div class="roomSummary"><span id="roomInfo"></span>' +
      '<strong id="queueStatus"></strong><span id="roomCount"></span></div>' +
      '<div class="draft"><section class="teamList"><div id="pickPreview"></div></section>' +
      '<section><h3>选择出战角色 <small class="inspectTip">右键或长按查看图鉴</small></h3><div id="castPicks"></div></section></div>' +
      '<div class="roomFooter"><div><strong id="myPick"></strong><div id="netStatus" role="status"></div></div>' +
      (r.quick ? button('back', '取消匹配', 'secondary') :
        r.slot !== 0 && (canSwapTeam(conf.mode) || conf.mode === 'freight') ? button('switchTeam','切换阵营','secondary') : '') +
      '<button type="button" id="draftWardrobe" class="secondary">' + (gameProfiles.loggedIn() ? '换装' : '属性') + '</button>' +
      button('lockRole','锁定角色') +
      '</div></div>',
  );
  if (competitive) {
    const range = document.createElement('small');
    range.id = 'queueRange';
    $('#menuTitle').append(range);
  }
  const chat = $('#chat');
  $('.teamList').append(chat);
  updateChannel();
  // Reveal the shared chat without focusing its input and opening the phone keyboard.
  chat.hidden = false;
  $('#chatLog').scrollTop = $('#chatLog').scrollHeight;
  r.countdown = window.setInterval(() => updateQueue(r), 250);
  for (const card of players) {
    const p = card.p;
    const btn = document.createElement('button');
    btn.dataset.pick = String(p);
    btn.dataset.inspect = String(p);
    btn.style.setProperty('--tint', card.color);
    btn.title = POWERS[p].skills.map(([n, d], i) => keyLabel('qer'[i]) + ' ' + n + ' · ' + d).join('\n');
    const img = document.createElement('canvas');
    img.width = 256;
    img.height = 190;
    fillCanvas(img, skinCard(card, equipped(p).skin), true);
    const name = document.createElement('span');
    name.textContent = card.alias;
    const ability = document.createElement('span');
    ability.textContent = card.ability;
    btn.append(img, name, ability);
    btn.append(document.createElement('small'));
    btn.onclick = () => pickInRoom(p);
    $('#castPicks').append(btn);
  }
}
function showSeats() {
  const r = room;
  if (!r?.config) return;
  const conf = r.config,
    solo = ['solo', 'spy', 'duel'].includes(conf.mode);
  if (!$('#castPicks')) buildPicker(r);
  $('#roomInfo').textContent = modeTitle(conf.mode, conf.size) +
    (requiresFullRoster(r.quick, conf) ? ' · 仅限真人' : ' · AI ' + LEVELS[conf.level].name) +
    ' · ' + arenas[conf.map].name;
  if (!r.quick)
    $('#roomRoute').textContent = r.direct ? '请保持页面在前台，发起直连的一方退出会结束对局。' : conf.assisted ? '使用服务器辅助 RTC 直连' : '服务器直连';
  const count = conf.seats.filter((s) => s && !s.away).length;
  const waiting = conf.seats.filter((s) => s && !s.away && !s.locked).length;
  const mine = conf.seats[r.slot]!.p;
  const team = (i: number) => (conf.mode === 'freight' ? freightSide(i, conf.firstSide, conf.rotation) : (i + (conf.rotation ?? 0)) % 2);
  const seatName = (i: number) =>
    (solo ? '' : conf.mode === 'freight' ? factions[team(i)] + ' · ' : team(i) ? '红 · ' : '蓝 · ') +
    'P' +
    (i + 1);
  const seats = $('.seats');
  const showHost = !r.quick && !r.direct && !conf.assisted && !conf.opponent;
  seats.replaceChildren();
  conf.seats.forEach((s,i) => {
    if (!s) return;
    const face = portrait(s.p, s.name || seatName(i), solo ? undefined : TEAM_COLORS[team(i)],s.look);
    face.classList.add('seat');
    if (s.p !== null) face.dataset.inspect = String(s.p);
    face.classList.toggle('current',i===r.slot);
    face.dataset.slot = s.away ? 'away' : s.locked ? 'ready' : s.p===null ? 'picking' : 'preview';
    const tag = document.createElement('small');
    const role = i === r.slot ? '你' : showHost && i === 0 ? '房主' : '';
    tag.textContent = [role, s.away ? '离线' : s.p === null ? '选人中' : players.find(c=>c.p===s.p)?.alias].filter(Boolean).join(' · ');
    face.append(tag);
    if (s.locked) {
      const check = document.createElement('b');
      check.textContent = '✓';
      check.setAttribute('aria-label','已锁定');
      face.append(check);
    }
    seats.append(face);
  });
  // A new duel queue may show one empty seat before the opponent arrives.
  if (r.duel && !r.quick && !paired(conf)) r.duel = undefined;
  if (r.duel?.result !== undefined && paired(conf) && r.duel.matches(duelNames(conf, r.slot))) {
    // The left seat always corresponds to the local score, including for P2.
    if (r.slot === 1) seats.prepend(seats.lastElementChild!);
    const badge = document.createElement('div');
    badge.className = 'draftDuel';
    const score = document.createElement('b');
    score.textContent = scoreText(r.duel.score);
    badge.append('第 ' + (r.duel.number + 1) + ' 局', score);
    seats.insertBefore(badge, seats.lastElementChild);
  }
  const preview = $('#pickPreview');
  const card = players.find(c=>c.p===(mine ?? selected));
  const own = conf.seats[r.slot]!;
  const outfit = (own.locked && own.look) || equipped(mine ?? selected);
  const previewKey = card?.p + '/' + outfit.skin + '/' + outfit.trait;
  if (card && preview.dataset.id !== previewKey) {
    preview.dataset.id = previewKey;
    preview.dataset.inspect = String(card.p);
    preview.style.setProperty('--hero',card.color);
    preview.innerHTML = `<canvas width="460" height="460"></canvas><div><h3></h3>
      ${rosterStats(card.p,conf.mode)}<div class="pickedSkills">${POWERS[card.p].skills.map(([n,d],i)=>
        `<span title="${d}"><kbd>${keyLabel('qer'[i])}</kbd> ${n}</span>`).join('')}</div></div>`;
    preview.querySelector('h3')!.textContent = card.alias+' · '+card.ability;
    fillCanvas(preview.querySelector('canvas')!,skinCard(card,outfit.skin));
  }
  for (const btn of modal.querySelectorAll<HTMLButtonElement>('[data-pick]')) {
    const owner = conf.seats.findIndex((s) => s?.p === Number(btn.dataset.pick));
    const conflict = towerConflict(conf, r.slot, Number(btn.dataset.pick));
    btn.title = conflict ? shooterWarning : '';
    btn.disabled = conflict || !!conf.seats[r.slot]?.locked || (owner >= 0 && owner !== r.slot);
    btn.setAttribute('aria-pressed', String(owner === r.slot));
    btn.querySelector('small')!.textContent = owner < 0 ? (conflict ? '同队互斥' : '') : owner === r.slot ? '你' : 'P' + (owner + 1);
  }
  const short = competitiveQueue(r.quick, conf) && count < conf.seats.length && !r.deadline;
  $('#roomCount').textContent = count + ' / ' + conf.seats.length + ' 真人 · ' +
    (waiting ? waiting + ' 人未锁定' : short ? '等待加入' : '全员锁定');
  $('#myPick').textContent =
    seatName(r.slot) +
    '　' +
    (mine === null ? '请选择角色' : abilityLabel(mine) + ' · ' + baseHealth(mine, conf.mode) + ' HP');
  const locked = !!conf.seats[r.slot]?.locked;
  const wardrobe = document.querySelector<HTMLButtonElement>('#draftWardrobe')!;
  wardrobe.dataset.power = String(mine ?? selected);
  wardrobe.disabled = locked;
  const slot = selectedTrait(outfit);
  if (mine !== null && slot !== undefined) {
    const trait = skinFor(mine, slot + 1)?.trait;
    if (trait) $('#myPick').textContent += ' · ' + trait + ' ' + traitText[trait];
  }
  const lock = $('[data-action=lockRole]');
  lock.disabled = mine === null || locked;
  lock.textContent = locked ? '✓ 已锁定' : '锁定角色';
  $('#netStatus').textContent = r.search?.reselect ? '匹配后角色冲突，请重新选角。' : mine === null ? '请先选择可用角色。' : locked ? '' : '锁定前可更换角色。';
  updateQueue(r);
  if (conf.opponent && count < 2) $('#netStatus').textContent = '等待 ' + conf.opponent + ' 在「个人战绩」中应战。';
  const swap = $('[data-action=switchTeam]');
  if (swap) swap.disabled = locked || !conf.seats.some((s, i) => !s && team(i) !== team(r.slot));
}
export function refreshDraft() {
  if (!room?.ready || room.active || !$('#castPicks')) return;
  for (const card of players) {
    const image = document.querySelector<HTMLCanvasElement>('[data-pick="' + card.p + '"] canvas');
    if (image) fillCanvas(image, skinCard(card, equipped(card.p).skin), true);
  }
  showSeats();
}
function switchTeam() {
  if (room && room.slot !== 0 && !room.active) room.server.send({ type: 'swap' });
}
async function copyRoom() {
  if (!room?.code) return;
  const invite = new URL(location.href);

  invite.hash = 'room=' + room.code;
  const text = location.protocol.startsWith('http') ? invite.href : room.code;
  const status = $('#netStatus');
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = '已复制，发给好友即可。';
  } catch {
    status.textContent = text;
  }
}
function readWorld(m: Frame) {
  if (!isWorldFrame(m) || !match || !room) throw Error();
  const currentRoom = room;
  const b = match;
  if (
    !Array.isArray(m.people) ||
    m.people.length !== b.fighters.length ||
    !Number.isFinite(m.state?.time) ||
    !Array.isArray(m.state.score)
  )
    throw Error();
  if (b instanceof Dispatch) {
    if (!validDispatch(m.post,b.fighters.length) || !m.state.bomb) throw Error();
    b.post=m.post!;
  } else if (m.post) throw Error();
  if (b.mode === 'city') {
    if (!validCity(m.state.city, b.fighters.length) || m.state.score.length !== 2 ||
        !m.state.score.every(n => Number.isSafeInteger(n) && n >= 0)) throw Error();
  } else if (m.state.city !== undefined) throw Error();
  if (b.mode === 'gift') {
    const totals = m.giftTotals;
    if (!validGifts(m.state.gifts) || !Array.isArray(totals) || totals.length !== b.fighters.length ||
      !totals.every(v => v && [v.delivered, v.dropped].every(n => Number.isSafeInteger(n) && n >= 0))) throw Error();
    b.giftDrops = totals.map(v => v.dropped);
    b.fighters.forEach((f, i) => { f.delivered = totals[i].delivered; });
  }
  if (b.mode === 'freight' && (!validFreight(m.state.freight) || m.state.score.length !== 3)) throw Error();
  if (
    b.mode === 'bomb' &&
    m.state.bomb?.owner != null &&
    m.state.bomb.owner !== -1 &&
    !b.fighters[m.state.bomb.owner]
  )
    throw Error();
  const now = performance.now(),
    gap = now - (room.motionAt ?? now);
  const step = (m.state.time - b.time) * 1000;
  // Accelerated AI moves farther per batch. Interpolate over its real playback interval.
  const interval = step / m.state.speedRate;
  const moving =
    room.motionAt != null &&
    gap < 350 &&
    step > 0 &&
    interval < 300 &&
    b.round === m.state.round &&
    !m.state.pauseRound &&
    !m.clock &&
    !m.result;
  room.motionMs = moving ? Math.max(45, Math.min(135, room.motionMs * 0.75 + interval * 0.25)) : 67;
  room.motionAt = now;
  for (const k of worldFields) Reflect.set(b, k, m.state[k]);
  b.refunds = m.state.refunds;
  if (b.teamGame && Array.isArray(m.state.readySeats)) {
    b.readySeats = m.state.readySeats.filter((i) => Number.isInteger(i) && i >= 0 && i < b.fighters.length);
  }
  b.storyEnabled = Array.isArray(m.stories) && m.stories.length === b.fighters.length;
  if (b.storyEnabled) {
    if (
      !m.stories.every(
        (q) =>
          q &&
          [0, 1].includes(q.visited) &&
          Number.isFinite(q.safe) &&
          q.safe >= 0 &&
          q.safe <= 35 &&
          Number.isSafeInteger(q.actions) &&
          q.actions >= 0 &&
          Number.isInteger(q.done) &&
          q.done >= 0 &&
          q.done <= 7,
      )
    )
      throw Error();
    b.fighters.forEach((f, i) => {
      f.story = m.stories[i];
    });
  }
  if (b instanceof Dispatch || b.city || b.gifts || b.freight || b.mode === 'duel') b.storyEnabled = false;
  if (b.mode === 'spy') {
    if (!m.caseFile?.pack || !Array.isArray(m.personal?.partners) || !Array.isArray(m.personal.cds))
      throw Error();
    b.caseFile = m.caseFile;
    b.personal = room.spectator ? undefined : m.personal;
    b.storyEnabled = false;
  }
  setClock(m.clock);
  const oldUlt = b.me.ultTime,
    oldHP = b.me.hp,
    oldAttack = b.me.attack;
  b.screened = !m.result;
  m.people.forEach((values, id) => {
    const f = b.fighters[id],
      n = fighterFields.length;
    if (values[0] === null) {
      if (!b.screened || f.team === b.me.team || values.length !== 8) throw Error();
      const [, p, human, dead, kills, deaths, assists, total] = values;
      if (!validPower(Number(p))) throw Error();
      Object.assign(f, {
        hidden: true,
        p,
        human,
        dead,
        kills,
        deaths,
        assists,
        total,
        x: -10000,
        y: -10000,
        vx: 0,
        vy: 0,
        hp: 0,
        energy: 0,
        cd: [],
        history: [],
        windup: null,
        aim: null,
        from: null,
        to: null,
        drift: null,
        name: (human || b.caseFile ? 'P' + (id + 1) : 'AI') + '·' + abilityLabel(Number(p)),
        profile: players.find((v) => v.p === p),
      });
      return;
    }
    f.hidden = false;
    const prev = { x: f.x, y: f.y },
      last = f.to,
      alive = !f.dead;
    fighterFields.forEach((k, i) => (f[k] = values[i]));
    if (
      !validPower(f.p) ||
      (f.windup?.heading != null && !Number.isFinite(f.windup.heading)) ||
      !Number.isFinite(f.gold) ||
      !Number.isFinite(f.xp) ||
      !Array.isArray(f.gear) ||
      f.gear.length !== equipment.length ||
      !f.gear.every((n, i) => Number.isInteger(n) && n >= 0 && n <= gearLimit(i)) ||
      !Number.isSafeInteger(f.kills) ||
      !Number.isSafeInteger(f.deaths) ||
      !Number.isFinite(f.total)
    )
      throw Error();
    f.cd = values.slice(n, n + 3).map(Number);
    f.history = values[n + 3] == null ? [] : [{ x: values[n + 3], y: values[n + 4] }];
    f.profile = players.find((c) => c.p === f.p);
    f.color = f.profile?.color || POWERS[f.p].color;
    f.name = (f.human || b.caseFile ? 'P' + (id + 1) : 'AI') + '·' + abilityLabel(f.p);
    f.aim = { x: f.x, y: f.y };
    if (f === b.me && (!moving || !alive || f.dead || !last || distance(last, f) >= 100))
      currentRoom.prediction = null;
    f.from = moving && alive && !f.dead && last && distance(prev, f) < 100 ? prev : null;
    // 只按实际位移短暂推算，撞墙、停步或瞬移不继续向前滑。
    f.drift =
      f.from && m.state.speedRate === 1 && distance(last, f) <= step * 0.48
        ? { x: (f.x - last.x) / step, y: (f.y - last.y) / step }
        : null;
    f.to = { x: f.x, y: f.y };
  });
  updateLineup(b,room.config,room.duel);
  readDoubles(b, m.doubles, moving);
  readPack(b, m.beasts, m.hunts, moving);
  b.shots = m.shots.map(([x, y, vx, vy, r, color, type]) => ({ x, y, vx, vy, r, color, type }));
  b.blocks = m.blocks.map(([x, y, w, h, type, hp, max, style, flash]) => ({
    x,
    y,
    w,
    h,
    type,
    hp,
    max,
    style,
    flash,
  }));
  for (const k of ['fx', 'fields', 'items', 'news', 'minions'] as const) Reflect.set(b, k, m[k]);
  b.towers = b.city?.towers ?? m.towers;
  for (const e of b.fx) e.received = now;
  if (b.me.ultTime != null && oldUlt !== b.me.ultTime && b.me.profile)
    b.special = { profile: b.me.profile, title: b.me.profile.ability, time: b.time };
  if (b.me.hp < oldHP) beep('hit');
  else if (b.me.attack > oldAttack) beep('shot');
  if (m.result) {
    if (
      !Array.isArray(m.result) ||
      m.result.length !== b.fighters.length ||
      m.result.some((n) => !Number.isInteger(n) || n < 1 || n > b.fighters.length)
    )
      throw Error();
    b.mvpId = m.mvp;
    b.silverId = m.silver;
    const takes = m.towerTakes;
    if (Array.isArray(takes))
      b.fighters.forEach((f, i) => {
        if (Number.isInteger(takes[i]) && takes[i] >= 0 && takes[i] <= 6) f.towerTakes = takes[i];
      });
    b.rank = m.result[room.slot];
    for (const f of b.fighters) f.rank = m.result[f.id];
  }
}
function smoothGuests(now: number, input: Input) {
  if (!room || !match) return;
  const elapsed = now - (room.motionAt ?? now);
  const t = clamp(elapsed / room.motionMs, 0, 1);
  const extra = clamp(elapsed - room.motionMs, 0, 50);
  for (const f of match.combatants())
    if (f.from)
      for (const k of ['x', 'y']) f[k] = f.from[k] + (f.to[k] - f.from[k]) * t + (f.drift?.[k] || 0) * extra;
  if (room.spectator) return;
  predictWalk(room, match, clock, now, input);
  match.me.aim = aimPoint() || match.autoAim(match.me);
  match.me.angle = input.heading ?? angle(match.me, match.me.aim);
}

export {
  directMenu,
  inviteFriend,
  toggleChat,
  room,
  startBattleChat,
  abilityLabel,
  closeRoom,
  quickMenu,
  connectRoom,
  resumeGame,
  onlineMenu,
  joinRoom,
  lockRole,
  copyRoom,
  switchTeam,
  smoothGuests,
  bindChat,
  offerReturn,
  localChat,
};
