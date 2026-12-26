import {installRewards} from './rewards';
import {equipped,selectedPower,bindCollection,refreshCollection,openLook,openDaily} from './loadout';
import { giftSummary, giftCounts } from './gift-score';
import { spectatorFocus } from './render/spectate';
import { eligiblePlayers } from '../../shared/simulation/pace';
import { updateSpectator } from './render/spectator-hud';
import { readSpeed, resetSpeed } from './fast-forward';
import {keyLabel,keyGroup,physicalKey,keySettings,bindKeyboard} from './key-settings';
import {initPads} from './pad-layout';
import {keyboard, touchDevice} from './control-profile';
import {keyOrder, allowedBinding} from '../../shared/controls';
import {touchSettings,bindPads} from './touch-settings';
import {basics,modeGuide,faq} from './help';
import { strikeVector, stop } from '../../shared/input';
import './records.css';
import { celebrate } from './render/victory';
import { AttackSight, resolveAttack } from './attack';
import { dress } from './render/mastery';
import { series } from './render/honors';
import { buildShop } from './shop';
import { dismissLineup, resetLineup, updateLineup } from './render/lineup';
import { bindHandbook, rosterStats } from './handbook';
import { bulletins, loadPublications, noticeBody, noticeText } from './bulletins';
import { alertActive, dailyBulletin, installBulletinGate, refreshAlerts } from './bulletin-gate';
import { Course } from './course';
import { Scenario } from './scenarios';
import { GuidePanel } from './guide-panel';
import { renderChangelog } from './changelog';
import type { Mode } from '../../shared/protocol';
import { installTheme, themeSettings, bindTheme } from './render/theme';
import { display } from './render/display';
import { Training, Lesson, canPractice } from './training';
import { directory } from './directory';
import { configReady, endpoints } from './config';
import { recordLocal, localHistory } from './practice';
import { pref, save } from './preferences';
import { modeNames } from '../../shared/modes';
import { suggestionCategories } from '../../shared/accounts';
import { bindTouch, toggleScreen } from './mobile';
import { isHelp, settingsView, bindServerSettings, serverSettings, type SettingsTab } from './settings';
import { arenas, supportsMap, duel } from '../../shared/maps.ts';
import { UDON } from '../../shared/doubles.ts';
import { CHARLOTTE, POWERS, LEVELS, skillNotes, schoolGuide } from '../../shared/powers.ts';
import { Battle, type Fighter, shoppingSeconds, offset } from '../../shared/battle.ts';
import { editor } from './card-editor.ts';
import { players, fillCanvas, syncCards, skinCard } from './portraits.ts';
import { headline } from './render/feedback';
import { mapPreview, View, timeText, LIME, TEAM_COLORS, WHITE } from './draw.ts';
import {
  toggleChat,directMenu,inviteFriend,
  room,
  startBattleChat,

  closeRoom,
  quickMenu, repeatQueue,
  connectRoom,
  resumeGame,
  onlineMenu,
  joinRoom,
  lockRole,
  refreshDraft,
  copyRoom,
  switchTeam,
  smoothGuests,
  bindChat,
  offerReturn,
} from './online.ts';
import {
  equipment,
  levelCap,
  utilityKeys,
  utilityIndex,
} from '../../shared/tactics.ts';
import { setupFreight, refreshFreight, freightSummary, freightStats } from './freight-ui.ts';
import { factions } from '../../shared/freight.ts';
import { setupCase, finishCase, refreshCase } from './case-ui.ts';
import {outfit} from './render/mastery';
import {tint as applyInk} from './render/regalia';
import { remaining } from './festival';
import { midnight, closing } from '../../shared/festival';
import { gameProfiles } from './accounts.ts';
import { playing } from './game-activity';
import { presenceSettings, bindPresence, initPresence } from './presence-ui.ts';
import { navigation, preferences } from './lobby.ts';
import { watch } from 'vue';
import { readReturn, heldRoom } from './network.ts';
import type { Point } from '../../shared/battle.ts';
import type { Config, Input } from '../../shared/protocol.ts';
type Elements = {
  '#storyHud': HTMLDetailsElement;
  '[data-action=lockRole]': HTMLButtonElement;
  '[data-action=switchTeam]': HTMLButtonElement;
  '#modal': HTMLDialogElement;
  '#field': HTMLCanvasElement;
  '#sample': HTMLCanvasElement;
  '#chatForm': HTMLFormElement;
  '#accountForm': HTMLFormElement;
  '#batchForm': HTMLFormElement;
  '#chatInput': HTMLInputElement;
  '#nameInput': HTMLInputElement;
  '#abilityInput': HTMLInputElement;
  '#pickFile': HTMLInputElement;
  '#roomCode': HTMLInputElement;
  '#recoveryCode': HTMLInputElement;
  '#liveRows': HTMLTableSectionElement;
  '#chatForm button': HTMLButtonElement;
  '#keepCard': HTMLButtonElement;
  '#storySupply': HTMLButtonElement;
  '#readyButton': HTMLButtonElement;
  '#suggestName': HTMLButtonElement;
  '#forgotPass': HTMLButtonElement;
  '#revealPass': HTMLButtonElement;
  '#adminMore': HTMLButtonElement;
  '#moreRecords': HTMLButtonElement;
  '#copyCode': HTMLButtonElement;
  '#backToPlayers': HTMLButtonElement;
  '#caseUse': HTMLButtonElement;
  '#newCode': HTMLButtonElement;
};
function $<S extends string>(s: S): S extends keyof Elements ? Elements[S] : HTMLElement;
function $(s: string) {
  return document.querySelector<HTMLElement>(s)!;
}
const icon = (id: string) => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';
const modal = $('#modal'),
  canvas = $('#field');
let selected = 0,
  difficulty = +pref('level', 1),
  sound = pref('sound', '1') === '1',
  audio: AudioContext | undefined;
let stopSettings: (() => void) | undefined;
function disposeSettings() {
  stopSettings?.();
  stopSettings = undefined;
}
function openSettings(tab: SettingsTab = 'settings', initialPower?: number) {
  state = match ? 'paused' : 'help';
  let content: string;
  if (tab === 'advanced') content = serverSettings;
  else if (tab === 'handbook' || tab === 'accountSettings') content = '';
  else if (tab === 'help') content = basics(keyLabel,keyGroup);
  else if(tab==='modeHelp')content=modeGuide(keyLabel,match?.mode??format);
  else if(tab==='faq')content=faq;
  else if (tab === 'bindings') {
    if (touchDevice) {
      show('摇杆布局',touchSettings());
      stopSettings=bindPads(()=>openSettings());
      return;
    }
    content = keySettings;
  } else {
    content = presenceSettings + '<div class="settingRow">游戏音效<button data-action="sound" aria-label="游戏音效"></button></div>' +
      (match ? '' : button('full', '切换全屏', 'secondary') + button('tutorialPracticeStart', '新手教程')) + themeSettings();
  }
  show(isHelp(tab)?'帮助':'设置', settingsView(tab, content));
  if (tab === 'handbook') bindHandbook($('#settingsPanel section'), moves, initialPower);
  if (tab === 'bindings') {
    stopSettings = bindKeyboard(saved=>{
      if(saved) choose(selected,difficulty);
      openSettings();
    });
  }
  if (tab === 'accountSettings')
    stopSettings = gameProfiles.bindSettings($('#settingsPanel section'), !!match, () => openSettings('accountSettings'));
  if (tab === 'advanced') stopSettings = bindServerSettings(!!match);
  if (tab === 'settings') { showSound(); bindTheme(); bindPresence(); }
}
const savedMap = Number(pref('map', -1));
let chosenMap = Number.isInteger(savedMap) && arenas[savedMap] ? savedMap : -1;
const mapLabel = () => format==='gift' ? '雪夜钟城' : supportsMap(format, chosenMap) ? arenas[chosenMap].name : '随机地图';
const mapChoices = () => arenas.map((_, id) => id).filter((id) => supportsMap(format, id));
function resolveMap() {
  if (supportsMap(format, chosenMap)) return chosenMap;
  const choices = mapChoices();
  return choices[Math.floor(Math.random() * choices.length)];
}
let format = preferences.mode,
  size = preferences.size;
function setClock(value: number) {
  clock = value;
}
function setState(value: string) {
  state = value;
}
function clearMatch() {
  renderer?.release();
  gameProfiles.reportGame(null);
  match = null;
}
watch(
  preferences,
  () => {
    format = preferences.mode;
    size = preferences.size;
    selectFormat();
    beep('pick');
  },
  { flush: 'sync' },
);
function showStats() {
  $('#selectedStats').innerHTML = rosterStats(selected, format);
}
function selectFormat() {
  $('#mapPick').textContent = mapLabel() + ' ▾';
  showStats();
  save('format', format);
  if (format === 'freight') save('firstSide', preferences.firstSide);
  else if (format !== 'duel' && format!=='gift') save(format === 'spy' ? 'spySize' : 'size', size);
}
selectFormat();
let state = 'lobby',
  match: Battle | null = null,
  renderer: View;
function beep(kind: string) {
  if (!sound || display.black) return;
  try {
    playTone(kind);
  } catch {
    // 有些内置浏览器禁止创建音频上下文，音效失败不能阻断菜单点击。
    sound = false;
    showSound();
  }
}
function playTone(kind: string) {
  if (!audio) audio = new AudioContext();
  if (audio.state === 'suspended') audio.resume().catch(() => {});
  const sounds: Record<string, [number, number, number, OscillatorType?]> = {
    pick: [520, 890, 0.085],
    start: [230, 930, 0.27],
    shot: [420, 92, 0.086, 'triangle'],
    skill: [200, 52, 0.26, 'sawtooth'],
    hit: [126, 33, 0.12, 'square'],
    kill: [580, 1450, 0.32],
    item: [620, 1260, 0.23],
    win: [330, 1320, 0.75],
    lose: [230, 55, 0.6, 'triangle'],
  };
  const [start, end, duration, type] = sounds[kind] || [390, 670, 0.08];
  let osc = audio.createOscillator(),
    gain = audio.createGain(),
    now = audio.currentTime;
  osc.type = type || 'sine';
  osc.frequency.value = start;
  osc.frequency.exponentialRampToValueAtTime(end, now + duration);
  gain.gain.setValueAtTime(kind === 'shot' || type === 'square' || type === 'sawtooth' ? 0.027 : 0.07, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(audio.destination);
  osc.start();
  osc.stop(now + duration);
}
function showSound() {
  document.querySelectorAll<HTMLElement>('[data-action=sound]').forEach((b) => {
    b.innerHTML = b.closest('.settingRow') ? (sound ? '开启' : '关闭') : icon(sound ? 'sound' : 'mute');
    b.title = sound ? '关闭音效' : '开启音效';
    b.setAttribute('aria-pressed', String(sound));
  });
}
function cardFor(p: number) {
  return players.find((a) => a.p === p);
}
function selection() {
  const saved = Number(pref('card', 0));
  return cardFor(saved) ? saved : 0;
}
function roster() {
  $('#lobby').classList.add('characterMode');
  const grid = $('#powers');
  const change = $('#changePage');
  change.hidden = !gameProfiles.canEdit();
  change.dataset.action = change.hidden ? '' : 'edit';
  change.textContent = '编辑角色';
  grid.replaceChildren();
  for (const card of players) {
    const btn = document.createElement('button');
    btn.dataset.power = String(card.p);
    btn.className = 'power portrait';
    btn.style.setProperty('--tint', card.color);
    btn.title = [card.alias, card.ability, card.role].filter(Boolean).join(' · ');
    const img = document.createElement('canvas');
    img.width = 360;
    img.height = 315;
    fillCanvas(img, skinCard(card,equipped(card.p).skin), true);
    const caption = document.createElement('span');
    btn.setAttribute('aria-label', card.alias + ' · ' + card.ability);
    caption.textContent = card.alias === '选手' + (card.index + 1) ? card.ability : card.alias;
    btn.append(img, caption);
    grid.append(btn);
  }
}
function choose(p: number, l: number, refresh = false) {
  selected = cardFor(p) ? p : 0;
  selectedPower.value=selected;
  const base = cardFor(selected);
  const hero = base && skinCard(base,equipped(selected).skin);
  difficulty = LEVELS[l] ? l : 1;
  save('card', selected);
  save('level', difficulty);
  const power = POWERS[selected];
  document.documentElement.style.setProperty('--accent', hero?.color || power.color);
  if (refresh || !document.querySelector('[data-power="' + selected + '"]')) roster();
  document
    .querySelectorAll<HTMLElement>('[data-power]')
    .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.power) === selected)));
  document
    .querySelectorAll<HTMLElement>('[data-level]')
    .forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.level) === difficulty)));
  {
    const splash = document.createElement('canvas');
    splash.width = splash.height = 900;
    fillCanvas(splash, hero || players[selected % players.length]);
    $('#splash').textContent = '';
    $('#splash').append(splash);
    const avatar = document.querySelector<HTMLCanvasElement>('#accountBtn .medallion canvas');
    if (avatar && hero) fillCanvas(avatar, hero, true);
  }
  if (hero) {
    $('#profileIndex').textContent = 'NO. ' + String(hero.index + 1).padStart(2, '0') + '    /    ' + hero.role;
    $('#callSign').textContent = hero.alias;
    $('#callSign').classList.toggle('long', hero.alias.length > 4);
    $('#signature').textContent = hero.ability;
  }
  $('#skillType').textContent = power.type;
  $('#detail .skills').innerHTML = power.skills
    .map(([name], i) => `<span><kbd>${keyLabel('qer'[i])}</kbd>${name}</span>`)
    .join('');
  showStats();
}
selected = selection();
const levelOrder = [4, 0, 1, 2, 3];
$('#levels').innerHTML = levelOrder
  .map(
    (id, i) =>
      '<button data-level="' +
      id +
      '" title="' +
      LEVELS[id].desc +
      '"><span class="signal">' +
      levelOrder
        .map((_, j) => '<i style="height:' + (24 + 19 * j) + '%;opacity:' + (i >= j ? 1 : 0.18) + '"></i>')
        .join('') +
      '</span>' +
      LEVELS[id].name +
      '</button>',
  )
  .join('');
choose(selected, difficulty);
showSound();

const held = new Set<string>();
let attackSight = new AttackSight();
let casts: Input['casts'] = {},
  previewKey = '';
let queue: string[] = [],
  mouse: Point | null = null,
  shooting = false,
  clickPending = false,
  clock = 0,
  lastTick = 0;
function clearInput() {
  resetSpeed();
  $('#liveBoard').hidden = true;
  held.clear();
  attackSight = new AttackSight();
  previewKey = '';
  casts = {};
  queue = [];
  clickPending = shooting = false;
  touch.reset();
}
const button = (action: string, txt: string, css = 'primary') =>
  '<button class="' + css + '" data-action="' + action + '">' + txt + '</button>';
function groupInvite(betaGroup = bulletins().find(a => a.action === 'group')?.group) {
  if (!betaGroup) return '';
  return (
    '<div class="groupInvite"><div><span>内测 QQ 群</span><strong>' +
    betaGroup +
    '</strong></div><button type="button" data-action="copyGroup" aria-live="polite">复制群号</button></div>'
  );
}
function showBulletin(request?: number | 'welcome') {
  const auto = request === 'welcome';
  const pages = bulletins().filter(a => !auto || !a.priority);
  if (!pages.length && auto) return back();
  state = 'help';
  if (!pages.length) return show('公告', '<p>暂无公告</p>' + button('back', '返回'));
  const last = pages.length - 1;
  const group = pages.findIndex(a => a.action === 'group');
  const welcome = auto && group >= 0 && group !== last;
  const page = welcome ? group : Math.max(0, Math.min(last, typeof request === 'number' ? request : last));
  const { title, body, action, priority } = pages[page];
  let links = '';
  if (action === 'presence') links = button('presence', '在线人数', 'secondary');
  if (action === 'changelog') links = button('changelog', '查看更新日志', 'secondary');
  if (action === 'account' && !gameProfiles.loggedIn())
    links = button('register', '注册账号', 'betaRegister') + button('signIn', '已有账号，登录');
  const kind = priority === 'T0' ? '紧急公告' : priority ? '重要公告' : '公告';
  const notice = '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　' + kind + ' ' +
    (page + 1) + ' / ' + pages.length + '</div><div class="betaTitle">' + noticeText(title) + '</div></div>' +
    (action === 'group' ? groupInvite(pages[page].group) : '') + noticeBody(body) +
    (links ? '<div class="betaActions">' + links + '</div>' : '') + '</div>';
  const prev = !auto && page > 0 ? button('bulletin' + (page - 1), '上一则', 'secondary') : '';
  const next =
    welcome ? button('notice', '查看最新公告' + icon('arrow')) :
    page < last ? button('bulletin' + (page + 1), '下一则公告 →') : button('back', '进入游戏' + icon('arrow'));
  show(
    '灵犀宇宙公告 · ' + (page + 1) + '/' + pages.length,
    '<div class="betaPages" data-page="' + page + '"' + (auto ? ' data-startup' : '') + (welcome ? ' data-welcome' : '') + '>' +
      notice +
      '<div class="betaActions">' +
      prev +
      next +
      '</div></div>' +
      button('back', icon('cross') + '<span class="sr">关闭公告</span>', 'close'),
  );
}
async function copyGroup(btn: HTMLElement) {
  try {
    await navigator.clipboard.writeText(btn.closest('.groupInvite')!.querySelector('strong')!.textContent!);
    btn.textContent = '已复制';
  } catch {
    const range = document.createRange();
    range.selectNodeContents(btn.closest('.groupInvite')!.querySelector('strong')!);
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.addRange(range);
    btn.textContent = '请手动复制';
  }
  setTimeout(() => {
    btn.textContent = '复制群号';
  }, 2200);
}
function show(title: string, html: string) {
  disposeSettings();
  clearInput();
  modal.innerHTML = '<h2 id="menuTitle">' + title + '</h2>' + html;
  modal.classList.toggle('bulletin', !!modal.querySelector('.betaNotice'));
  modal.classList.toggle('records', !!modal.querySelector('#matchHistory, .resultActions'));
  modal.classList.toggle('picker', !!modal.querySelector('.roomPanel'));
  modal.scrollTop = 0;
  if (modal.hasAttribute('open')) return;
  // 部分旧浏览器和内置网页不支持原生对话框，仍可在页面内打开菜单。
  if (typeof modal.showModal === 'function' && typeof modal.close === 'function') {
    try {
      modal.showModal();
      if (modal.hasAttribute('open')) return;
    } catch {}
  }
  document.body.classList.add('menuOpen');
  modal.setAttribute('open', '');
  modal.focus();
}
function closeMenu() {
  disposeSettings();
  if (!modal.hasAttribute('open')) return;
  if (!document.body.classList.contains('menuOpen')) return modal.close();
  document.body.classList.remove('menuOpen');
  modal.removeAttribute('open');
  modal.dispatchEvent(new Event('close'));
}
function displayName(p: number) {
  const v = cardFor(p),
    span = document.createElement('span');
  span.textContent = v ? [v.alias, v.ability].filter(Boolean).join(' · ') : POWERS[p].title;
  return span.innerHTML;
}

function moves(p: number) {
  const type = POWERS[p].type;
  return (
    '<p><strong>' +
    type +
    '</strong>　' +
    (p === UDON
      ? '★★★★☆　「你怎么确定，刚才打中的那个是我？」<br>青色◇标记友方分身。留在草丛里，让分身先引开追兵，再瞄准它换位。'
      : p === CHARLOTTE
        ? '★★★★☆　万兽亲和 · 普通野怪不会攻击你。击败它们有一半机会驯服 15 秒，最多两只。增益野怪除外。先标记猎物，再放狼王。'
        : schoolGuide[type as keyof typeof schoolGuide]) +
    '</p>' +
    POWERS[p].skills
      .map(
        ([n, , cost, cd], i) =>
          '<article class="moveNote"><kbd>' +
          keyLabel('qer'[i]) +
          '</kbd> <strong>' +
          n +
          '</strong><small>' +
          cost +
          ' 体力 · 冷却 ' +
          cd +
          ' 秒</small><p>' +
          skillNotes[p][i] +
          '</p></article>',
      )
      .join('')
  );
}
function suggestionMenu() {
  const close = match ? 'resume' : 'back';
  const dismiss = button(close, icon('cross') + '<span class="sr">关闭建议栏</span>', 'close');
  if (match) {
    toggleChat(false);
    showShop(false);
    state = 'paused';
  } else state = 'help';
  if (!gameProfiles.loggedIn()) {
    show(
      '玩家建议',
      dismiss + (match
        ? '<p>请在对局结束后返回主页面，登录游戏账号再提交建议。</p>' + button('resume', '继续对战')
        : '<p>登录游戏账号后就可以提交建议。</p>' + button('signIn', '登录 / 注册账号') +
          button('back', '稍后再说', 'secondary')),
    );
    return;
  }
  const context = match ? { mode: match.mode, arena: match.map } : { mode: 'lobby', arena: -1 } as const;
  show(
    '玩家建议',
    dismiss + '<p>建议会连同你的昵称发给管理员，不会公开。请勿填写密码或找回码。</p>' +
      '<form id="suggestionForm" class="suggestionForm">' +
      '<label for="suggestionCategory">建议类型</label><select id="suggestionCategory" required>' +
      suggestionCategories.map((category) => '<option>' + category + '</option>').join('') + '</select>' +
      '<label for="suggestionTitle">标题（2–60 字）</label><input id="suggestionTitle" maxlength="60" minlength="2" required placeholder="用一句话概括你的建议">' +
      '<label for="suggestionContent">详细说明（至少 5 字）<span id="suggestionCount">0 / 1200</span></label>' +
      '<textarea id="suggestionContent" maxlength="1200" minlength="5" required rows="5" placeholder="遇到了什么问题？你希望怎样改进？"></textarea>' +
      (match ? '<p class="suggestionContext">随建议附上 ' + modeNames[match.mode] + ' · ' +
        arenas[match.map].name + (match.online ? '。联机对战仍在进行。' : '') + '</p>' : '') +
      '<p id="suggestionStatus" role="status"></p><button class="primary" type="submit">提交建议</button></form>',
  );
  const form = $('#suggestionForm') as HTMLFormElement;
  const status = $('#suggestionStatus');
  const category = $('#suggestionCategory') as HTMLSelectElement;
  const title = $('#suggestionTitle') as HTMLInputElement;
  const content = $('#suggestionContent') as HTMLTextAreaElement;
  const count = $('#suggestionCount');
  const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const updateCount = () => { count.textContent = content.value.length + ' / ' + content.maxLength; };
  form.oninput = () => {
    updateCount();
    status.textContent = '';
  };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const suggestion = { category: category.value, title: title.value.trim(), content: content.value.trim(), ...context };
    if (suggestion.title.length < title.minLength || suggestion.content.length < content.minLength) {
      status.textContent = '去掉首尾空白后，标题至少 2 个字，详细说明至少 5 个字。';
      return;
    }
    submit.disabled = category.disabled = title.readOnly = content.readOnly = true;
    status.textContent = '正在提交…';
    try {
      const result = await gameProfiles.submitSuggestion(suggestion);
      if (!form.isConnected) return;
      status.textContent = '提交成功！建议编号 #' + result.id + '，感谢你的反馈。';
      form.reset();
      updateCount();
    } catch (error) {
      if (form.isConnected) status.textContent = error instanceof Error ? error.message : '提交失败，请稍后重试。';
    } finally {
      submit.disabled = category.disabled = title.readOnly = content.readOnly = false;
    }
  };
}
function mapMenu() {
  state = 'help';
  const rule = {
    gift:'4v4 · 靠近自动拾取，送回己方基地得分。最后 30 秒双倍，平分加时。',
    freight: '亡命快递 · 双线取件，北线和南线各有独立签收站，黑市与撤离点在中部。',
    spy: '绝密快递 · 金色取件，中央验货，青色签收',
    duel: '1v1 单挑 · 双方各一条命，开战 ' + duel.delay + ' 秒后开始缩圈',
    solo: '8 人乱斗 · 躲开风暴，争夺中心补给',
    bomb: '抢 8 · 7 比 7 后加赛，领先 2 局获胜',
    tower: '上中下三路 · 打穿任一路的两座塔，摧毁核心',
  };
  const available = mapChoices().map((id) => ({ ...arenas[id], id }));
  const cards = [{ name: '随机地图', detail: '每场随机抽取', id: -1 }, ...available].map(
    (a) =>
      '<button data-action="pickMap" data-map="' +
      a.id +
      '" aria-pressed="' +
      (chosenMap === a.id) +
      '">' +
      (a.id >= 0 ? '<canvas width="212" height="212"></canvas>' : '<span aria-hidden="true">?</span>') +
      '<b>' +
      a.name +
      '</b><small>' +
      a.detail +
      '</small></button>',
  );
  show(
    '选择地图',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<p>' +
      rule[format] +
      '</p><div class="mapGrid">' +
      cards.join('') +
      '</div><p>联机跟随房主。每人有三项地图剧情任务，完成自动获得经验、金币和生命；青色菱形是联络站。另有共享支线，沿小地图信封取件，再送达签收站，回复 60 生命和全部体力，团战另得 200 金。</p>',
  );
  const note = modal.querySelector('.mapGrid + p')!;
  if (format === 'duel') note.textContent = '双方从擂台两侧出发，掩体对称。没有补给、剧情任务或进化。安全区完全收缩后，全场持续扣血。';
  if (format === 'spy')
    note.textContent = '每张地图都有六处收发点。中央监控区可验货或召开会议，卧底可调包、伪造线索或切断电力。';
  if (format === 'freight') note.textContent = '快递员送件，盗贼从持件人身上偷货后销赃，灰色超市通过交易或采样启动撤离。椎罗地宫为亡命快递专属特殊地图，拥有多环回廊、密室、断墙与多条绕行路线。';
  const guide = note.textContent;
  for (const btn of modal.querySelectorAll<HTMLButtonElement>('[data-map]')) {
    const map = arenas[Number(btn.dataset.map)];
    btn.onmouseenter = btn.onfocus = () => {
      note.textContent = map && format !== 'duel' ? map.story + ' ' + guide : guide;
    };
  }
  modal.querySelectorAll<HTMLCanvasElement>('.mapGrid canvas').forEach((tile) => {
    const id = Number(tile.closest<HTMLButtonElement>('[data-map]')?.dataset.map);
    if (arenas[id]) mapPreview(tile, id, format);
  });
}
let shop: ReturnType<typeof buildShop> | undefined;
function showShop(open: boolean) {
  if (open && (!match?.teamGame || match.gifts || state !== 'battle')) return;
  const lesson = tutorialPractice;
  if (open && lesson && lesson.step < Lesson.Shop) return;
  if (lesson?.step === Lesson.Shop && !lesson.complete) {
    if (open) lesson.moved.add('opened');
    else if (lesson.moved.has('opened')) {
      lesson.complete = true;
      renderTutorialPractice();
    }
  }
  if (!open) shop?.reset();
  $('#store').hidden = !open;
  (open ? $('#store') : $('#gearHud')).append($('#readyButton'));
  $('#shopToggle').setAttribute('aria-expanded', String(open));
  if (open) {
    clearInput();
    toggleChat(false);
  }
}
let shoppingRound = 0;
function setupShop() {
  if (!match) return;
  shop = undefined;
  shoppingRound = 0;
  $('#readyButton').hidden = true;
  showShop(false);
  $('#gearHud').hidden = !match.teamGame || !!match.gifts;
  if (!match.teamGame || match.gifts) return;
  const bomb = match.mode === 'bomb';
  $('#belt').hidden = !bomb;
  $('#currencyName').textContent = bomb ? '赏金' : '金币';
  shop = buildShop(match, renderer.touch, keyLabel, i => {
    if (state === 'battle' && !$('#store').hidden) queue.push('buy' + i);
  });
  $('#storeInfo').textContent = bomb
    ? (renderer.touch ? '按住左上角投掷物拖动，松手投掷。' : '按住 ' + keyGroup('123') + ' 瞄准，松手投掷。') +
      '每种最多 2 枚。'
    : '常规装备可升 5 阶，每次进阶追加初始效果的 35%。';
  refreshShop();
}
function refreshShop() {
  if (!match) return;
  if (!match.teamGame || match.gifts || room?.spectator) return;
  const m = match.me;
  const put = (node: HTMLElement, s: string) => {
    if (node.textContent !== s) node.textContent = s;
  };
  const readyButton = $('#readyButton');
  readyButton.hidden = !clock;
  if (clock > 0) {
    const { ready, total } = match.shoppingStatus();
    readyButton.disabled = match.readySeats.includes(m.id);
    const title = readyButton.disabled ? '已确认' : '确认开战';
    put(readyButton, title + ' · ' + ready + '/' + total + ' 人 · ' + Math.ceil(clock) + 's');
    if (shoppingRound !== match.round) {
      shoppingRound = match.round;
      if (state === 'battle') showShop(true);
    }
  } else if (shoppingRound) {
    shoppingRound = 0;
    showShop(false);
  }
  put($('#wallet'), keyLabel('b') + ' 商店 · ' + m.gold);
  $('#xpTrack').style.width = (m.level >= levelCap ? 100 : Math.floor(m.xp)) + '%';
  if (match.mode === 'bomb') {
    for (const k of utilityKeys) {
      const i = utilityIndex(k),
        btn = $('#belt [data-input="' + k + '"]') as HTMLButtonElement;
      put(btn, keyLabel(k) + ' ' + ['烟', '闪', '火'][i - 4] + '×' + m.gear[i]);
      btn.disabled = m.dead;
      btn.classList.toggle('empty', !m.gear[i]);
      const usage = m.gear[i] ? '按住瞄准，松手投掷' : '点击打开商店';
      const title = equipment[i].name + ' · ' + usage;
      if ((btn.dataset.wireTitle ?? btn.title) !== title) btn.title = title;
    }
    $('#dropPack').hidden = match.bomb.owner !== m.id || m.dead;
    put($('#dropPack'), keyLabel('g') + ' 丢包');
  }
  if ($('#store').hidden) return;
  put($('#balance'), String(m.gold));
  put(
    $('#rankLine'),
    'Lv.' + m.level + ' · ' + (m.level >= levelCap ? '已满级' : Math.floor(m.xp) + ' / 100 经验'),
  );
  shop?.refresh();
}
function storySummary(b: Battle) {
  if (b.storyEnabled === false) return '当前模式未启用剧情任务';
  const tasks = b.storyMissions().filter((_, i) => b.me.story.done & (1 << i));
  return (
    '剧情任务 ' +
    tasks.length +
    '/3 · +' +
    tasks.reduce((n, q) => n + q.xp, 0) +
    ' 经验 · +' +
    tasks.reduce((n, q) => n + q.gold, 0) +
    ' 金币'
  );
}
function refreshStory(reset = false) {
  if (!match) return;
  if (match.caseFile || match.gifts || match.freight || match.mode === 'duel') return;
  const b = match,
    f = b.me,
    hud = $('#storyHud'),
    list = $('#storyList');
  if (reset) {
    hud.open = !display.wire && innerWidth >= 950 && innerHeight >= 620;
    list.textContent = '';
    for (const q of b.storyMissions()) {
      const row = document.createElement('section');
      row.innerHTML = '<b></b><small></small><progress></progress><span></span>';
      row.querySelector('b')!.textContent = q.title;
      row.querySelector('small')!.textContent = q.text;
      list.append(row);
    }
  }
  const enabled = b.storyEnabled !== false;
  list.hidden = !enabled;
  const progress = b.storyProgress(f);
  const quests = b.storyMissions();
  const count = quests.filter((_, i) => f.story.done & (1 << i)).length;
  const heading = enabled
    ? '剧情任务 ' + count + '/3' + (!b.teamGame ? ' · ' + f.gold + ' 金' : '')
    : '当前模式未启用剧情任务';
  if ($('#storyTitle').textContent !== heading) $('#storyTitle').textContent = heading;
  quests.forEach((q, i) => {
    const row = list.children[i],
      done = !!(f.story.done & (1 << i));
    const current = done ? q.target : Math.min(q.target, Math.floor(progress[i]));
    row.classList.toggle('complete', done);
    const bar = row.querySelector('progress')!;
    if (bar.max !== q.target) bar.max = q.target;
    if (bar.value !== current) bar.value = current;
    const message =
      (done ? '已领取' : current + '/' + q.target) +
      ' · +' +
      q.xp +
      '经验 · +' +
      q.hp +
      '生命 · +' +
      q.gold +
      '金';
    const line = row.querySelector('span')!;
    if (line.textContent !== message) line.textContent = message;
  });
  const supply = $('#storySupply');
  supply.hidden = b.teamGame || !enabled;
  supply.disabled = !!clock || f.dead || f.gold < 100 || (f.hp >= f.max && f.energy >= 100);
}
function start(config: (Config & { openingCarrier?: number }) | null = null, practice?: Mode, checkpoint?: number) {
  if (config) clearInterval(room!.countdown);
  closeMenu();
  // 关闭对话框会把焦点还给主页面按钮，避免回车再次打开匹配。
  (document.activeElement as HTMLElement)?.blur();
  clearInput();
  mouse = null;
  state = 'battle';
  document.querySelectorAll<HTMLDialogElement>("dialog.costumeDialog[open]").forEach(d=>d.close());
  lastTick = performance.now();
  $('#lobby').hidden = true;
  $('#game').hidden = false;
  window.scrollTo(0, 0);
  if (!renderer) renderer = new View(canvas, () => {
    // Live battles repaint in frame(). A paused local game has no active drawing loop.
    if (match && !$('#game').hidden && state !== 'battle' && !(state === 'paused' && match.online))
      renderer.draw(match, aimPoint(), clock);
  });
  const opts = config ? { ...config, client: true }
    : trial ? { mode: trial, size: trial === 'duel' ? 2 : trial === 'spy' ? 6 : 3, map: trial === 'freight' ? 8 : 0, firstSide: 0 }
    : practice ? { mode: practice, size: practice==='spy'?6:3, map: practice==='freight'?8:0,firstSide:0,openingCarrier:0 }
    : { mode: format, size, map: resolveMap(), firstSide: preferences.firstSide, loadout:equipped(selected) };
  const hosted = room?.direct?.host?.game;
  match = hosted ?? new Battle(
    config ? config.seats[0]!.p! : practice || trial ? 0 : selected,
    config ? config.level : practice || trial ? 0 : difficulty,
    beep,
    !practice && !trial ? players : null,
    opts,
  );
  // Keep DOM images out of the host simulation and its checkpoints.
  if (hosted) hosted.play = beep;
  if (config) match.me = match.fighters[room!.slot];
  gameProfiles.reportGame(playing(match.mode, match.me.p, config ? room : null));
  dress(match, config ?? undefined);
  if (trial) $('#game').dataset.trial = trial;
  if (checkpoint !== undefined) guide = new Scenario(match, checkpoint);
  renderer.guest = !!room?.spectator;
  $('#game').classList.toggle('spectating', renderer.guest);
  $('#spectatorHud').hidden = true;
  startBattleChat(!!config);
  resetLineup();
  if (!practice && (!config || hosted)) updateLineup(match,config || undefined);
  clock = practice ? 0 : match.teamGame && !match.gifts ? shoppingSeconds : 3;
  setupShop();
  setupCase();
  setupFreight(match);
  if (match.gifts || match.mode === 'duel') $('#storyHud').hidden = true;
  refreshStory(true);
  resetMetrics();
  $('#interact').hidden = opts.mode !== 'bomb';
  renderer.draw(match, null, clock);
  beep('start');
}
function pause() {
  if (!match) return;
  if (display.black || state !== 'battle') return;
  toggleChat(false);
  showShop(false);
  state = 'paused';
  pauseMenu();
}
function pauseMenu() {
  if (!match) return;
  show(
    match.online ? '联机对战仍在进行' : '对战暂停',
    '<div id="pauseMenu">' +
      button('resume', '继续对战') +
      button('full', '切换全屏', 'secondary') +
      button('settings', '设置', 'secondary') +
      button('help', icon('help')+' 帮助','secondary') +
      (trial || tutorialPractice || guide ? button('courseTree', '返回教程章节', 'secondary') : '') +
      (room?.direct?.host && !room.direct.automatic ? button('rtcInvite', '邀请掉线好友返房', 'secondary') : '') +
      button('home', match.online ? '离开对局' : '返回主页面', 'secondary') + '</div>',
  );
}
function resume() {
  clearInput();
  state = 'battle';
  document.querySelectorAll<HTMLDialogElement>("dialog.costumeDialog[open]").forEach(d=>d.close());
  closeMenu();
  lastTick = performance.now();
  resetMetrics();
}
let previousRoute: 'single' | 'queue' | 'server' | 'direct' = 'single';
function returnToMode() {
  if (!match) return;
  const { mode, size: count, me } = match;
  back();
  preferences.mode = mode;
  if (mode === 'spy') preferences.spy = count;
  if (mode === 'tower' || mode === 'bomb') preferences.team = count;
  navigation.multi = previousRoute !== 'single';
  navigation.intent = previousRoute === 'queue' ? 'quick' : 'host';
  if (previousRoute === 'direct') navigation.hosting = 'direct';
  else if (previousRoute === 'server' && navigation.hosting === 'direct') navigation.hosting = 'private';
  navigation.step = 'ready';
  choose(me.p, difficulty);
}
function hasRematchGroup() {
  // A reserved fighter without a player is AI until the owner actually joins.
  const config = room?.config;
  return !!config && !config.casual && config.seats.filter(s => s && (!s.away || s.name)).length > 1;
}
function resultActions() {
  const group = match?.online && hasRematchGroup();
  const again = button('rematch', '再来一局') +
    (group && room?.quick ? button('requeue','重新匹配','secondary') : '') +
    (group && match?.teamGame ? button('rotate','交换阵营再战','secondary') : '');
  const leave = trial ? button('courseTree', '返回教程章节', 'secondary') :
    button('returnMode', '返回' + modeNames[match!.mode] + '准备页', 'secondary') +
    button('home', '返回主页面', 'secondary');
  return '<footer class="resultActions">' + again + leave + '</footer>';
}
function finish() {
  if (tutorialPractice) return course?.menu();
  if (!match || match.rank == null) return;
  gameProfiles.reportGame(null);
  resetSpeed();
  if (room?.spectator) {
    state = 'end';
    closeRoom();
    return show('旁观结束',button('home','返回主页面'));
  }
  const finished = match;
  const seats = room?.config?.seats;
  const takeover = room && seats?.[room.slot]?.takeover;
  const resultName = (player: Fighter) => {
    const name = outfit(finished, player.id)?.name || player.name;
    return seats?.[player.id]?.takeover ? 'AI → ' + name : name;
  };
  state = 'end';
  let f = match.me,
    won = match.rank === 1;
  if (trial) {
    guidePanel?.close();
    guidePanel = null;
    course?.played(trial);
  }
  else if (!match.caseFile && (!match.online || room?.direct)) recordLocal(match, !!room?.direct);
  const directId = room?.config?.directId;
  if (!trial && !match.caseFile && room?.direct && directId) {
    const draw = match.mode === 'duel' && match.winner === -1;
    const ranks = finished.fighters.map(p => draw ? 0 : finished.teamGame ? (finished.winner === p.team ? 1 : 2) : p.rank);
    gameProfiles.uploadDirect({
      uuid: directId, auto: room.direct.automatic && !room.continued, played: Date.now(), slot: room.slot, ranks,
      mode: match.mode, arena: match.map, power: f.p, rank: ranks[room.slot],
      kills: f.kills, deaths: f.deaths, assists: f.assists, damage: Math.round(f.total),
      siege: Math.round(f.siegeDamage), towers: f.towerTakes,
      mvp: +(!draw && (match.mvpId ?? match.bestPlayer()?.id) === f.id),
      silver: +(!draw && (match.silverId ?? match.bestPlayer(false,true)?.id) === f.id),
    });
  }
  previousRoute = room?.direct ? 'direct' : room?.quick ? 'queue' : room ? 'server' : 'single';
  if (previousRoute === 'queue') {
    navigation.casual = !!room?.config?.casual;
    if (!hasRematchGroup()) closeRoom();
  }
  if (match.caseFile) {
    finishCase(won, resultActions());
    if (won) celebrate(modal);
    return;
  }
  const gold = match.fighters[match.mvpId ?? -1] || match.bestPlayer();
  const silver = match.fighters[match.silverId ?? -1] || match.bestPlayer(false, true);
  const draw = match.mode === 'duel' && match.winner === -1;
  const awards = '<div id="medal"></div>';
  const medal = match.gifts
    ? '<p class="storyResult">本局个人　' + giftSummary(match, match.me) + '</p>' + awards
    : match.mode === 'duel' ? awards
    : awards + '<p class="storyResult">' + (match.freight ? freightStats(match) : storySummary(match)) + '</p>';
  function showMedal() {
    if (won && !draw) celebrate(modal);
    const recent = finished.news.filter(n => finished.time - n.time < 2.15);
    const last = recent.find(n => n.title || n.reversal);
    const shutdown = recent.find(n => n.shutdown);
    if (!finished.gifts && (last || shutdown)) {
      const recap = document.createElement('div');
      recap.className = 'finalCall';
      recap.textContent = [last && last.by + ' · ' + headline(last), shutdown?.shutdown].filter(Boolean).join('　');
      $('#medal').append(recap);
    }
    for (const star of [gold, silver]) {
      if (!star) continue;
      const first = star === gold;
      const card = document.createElement('section');
      card.className = first ? 'gold' : 'silver';
      card.innerHTML = '<b>MVP</b><span></span><small></small>';
      const portrait = players.find(p => p.p === star.p);
      if (portrait) {
        const art = document.createElement('canvas');
        art.width = 330;
        art.height = 300;
        art.setAttribute('aria-hidden', 'true');
        fillCanvas(art, skinCard(portrait,star.skin), true);
        card.prepend(art);
        card.style.setProperty('--hero', portrait.color);
      }
      const costume=outfit(finished,star.id);
      applyInk(card.querySelector('span')!,costume?.look);
      if(first&&costume?.look?.frame===6)card.classList.add('mythMvp');
      card.querySelector('span')!.textContent =
        (finished.teamGame ? (first ? '胜方' : '败方') : first ? '冠军' : '银牌') +
        ' · ' +
        resultName(star) +
        (star === f ? ' · 你' : '');
      card.querySelector('small')!.textContent = finished.gifts ? giftSummary(finished, star) :
        star.kills +
        ' 击败 · ' +
        star.assists +
        ' 助攻 · ' +
        Math.round(star.total) +
        ' 伤害' +
        (finished.mode === 'tower'
          ? ' · 攻城 ' + Math.round(star.siegeDamage) + ' · 参与拆塔 ' + star.towerTakes
          : '') +
        (star.objectives ? ' · 目标分 ' + star.objectives : '');
      $('#medal').append(card);
    }
  }
  if (!draw) beep(won ? 'win' : 'lose');
  if (match.mode === 'duel' || match.teamGame || match.online || trial) {
    const m = match;
    const result = m.mode === 'duel' ? (draw ? '单挑平局' : won ? '单挑胜利' : '单挑失利') : m.teamGame ? (won ? '团队胜利' : '团队失利') : won ? '对战胜利' : '本局第 ' + m.rank + ' 名';
    const summary = m.gifts ? '雪夜钟城 · '+m.reason : m.mode === 'duel' ? (draw ? '同时出局 · 不计正式战绩' : '1v1 单挑 · ' + arenas[m.map].name) : m.freight ? m.reason + '　' + freightSummary(m) :
      m.mode === 'bomb'
        ? m.score[0] + ' ∶ ' + m.score[1] + '　' + m.reason
        : m.mode === 'tower'
          ? '敌我核心攻防 · ' + m.reason
          : '个人乱斗';
    const order = m.fighters
      .slice()
      .sort((a, b) => (m.teamGame ? a.team - b.team || m.performance(b) - m.performance(a) || (m.gifts ? (b.delivered ?? 0) - (a.delivered ?? 0) : 0) : a.rank - b.rank));
    const rows = order
      .map(
        (v) =>
          '<div class="scoreRow"><b style="color:' +
          (v === f ? LIME : m.teamGame ? TEAM_COLORS[v.team] : WHITE) +
          '"></b><span>' +
          (m.gifts ? giftCounts(m, v) : [v.kills, v.deaths, v.assists].join(' / ')) +
          '</span><span>' +
          (m.gifts ? v.objectives : Math.round(v.total)) +
          (m.mode === 'tower' ? ' / ' + Math.round(v.siegeDamage) : '') +
          '</span></div>',
      )
      .join('');
    const online = m.online;
    show(
      result,
      medal + (online ? '<div id="earned" role="status"></div>' : '') +
        '<p><strong id="summary"></strong>　' +
        timeText(m.time) +
        '</p><div class="scoreRow"><span>选手</span><span>' +
        (m.gifts ? '拾取 / 送回 / 掉落' : '击败 / 阵亡 / 助攻') + '</span><span>' +
        (m.gifts ? '送达分' : m.mode === 'tower' ? '英雄 / 攻城' : '伤害') +
        '</span></div>' +
        rows +
        resultActions(),
    );
    showMedal();
    if(m.gifts) {
      const train=document.createElement('div');train.className='victoryExpress';
      for(const winner of order.filter(v=>v.team===m.winner)) {
        const image=document.createElement('canvas');image.width=image.height=110;
        const profile=players.find(v=>v.p===winner.p);
        if(profile)fillCanvas(image,profile,true);
        image.title=winner.name;train.append(image);
      }
      $('#medal').after(train);
    }
    if (online) {

      const conf = room?.config;
      if (m.mode === 'duel' && conf?.duelScore && !seats?.some((seat) => seat?.takeover)) $('#medal').prepend(series(conf,f.id,m.winner));
      if (takeover) $('#earned').textContent = '中途接管 AI，数据为席位全局累计，本局不计个人战绩。';
      else if (!draw && !room?.direct && !conf?.casual && conf?.resultId)
        void gameProfiles.rewards(conf.resultId, f.p, $('#earned'));
    }
    $('#summary').textContent =
      summary +
      (m.mode === 'bomb' && m.fighters[m.roundMvp ?? -1]
        ? ' · 末局金牌 ' +
          m.fighters[m.roundMvp ?? -1].name +
          (m.fighters[m.roundSilver ?? -1] ? ' · 银牌 ' + m.fighters[m.roundSilver ?? -1].name : '')
        : '');
    document.querySelectorAll<HTMLElement>('.scoreRow b').forEach((el,i)=>applyInk(el,outfit(m,order[i].id)?.look));
    document
      .querySelectorAll('.scoreRow b')
      .forEach((el, i) => (el.textContent = (order[i] === f ? '你 · ' : '') + (m.freight ? factions[order[i].team] + ' · ' : '') + resultName(order[i])));
    return;
  }
  const k = 'bestCast' + difficulty,
    best = Math.min(+pref(k, 9), match.rank);
  save(k, best);
  show(
    won ? '对战胜利！' : '本局第 ' + match.rank + ' 名',
    medal +
      '<p>' +
      LEVELS[difficulty].name +
      '难度　·　' +
      displayName(f.p) +
      '　·　最佳排名 <strong>#' +
      best +
      '</strong></p>' +
      '<section class="stats"><div><b>' +
      timeText(match.me.eliminatedAt ?? match.time) +
      '</b>存活时间</div><div><b>' +
      f.kills +
      '</b>击败</div><div><b>' +
      Math.round(f.total) +
      '</b>伤害</div></section>' +
      resultActions(),
  );
  showMedal();
}
watch(() => directory.status, (status) => {
  if (status !== 'offline' || !directory.browsing || room) return;
  if (modal.open && modal.querySelector('[data-action=match], #roomCode')) back();
});
function back() {
  trial = null;
  delete $('#game').dataset.trial;
  stopTutorialPractice();
  closeRoom();
  if (match) void syncCards();
  $('#returnGame').hidden = !readReturn() && !heldRoom;
  closeMenu();
  state = 'lobby';
  clearMatch();
  $('#game').hidden = true;
  $('#lobby').hidden = false;
  clearInput();
}
document.addEventListener('click', async (e) => {
  const el = (e.target as HTMLElement).closest('button');
  if (!el) return;
  const { action = '', power, level } = el.dataset;
  if (/^bulletin\d+$/.test(action)) return showBulletin(Number(action.slice(8)));
  if (action !== 'sound' && action !== 'start') beep('pick');
  if(el.id==='draftWardrobe'){openLook.value?.(Number(power??selected),undefined,true);return;}
  if(el.id==='dailySign'){openDaily.value?.();return;}
  if (power !== undefined || level !== undefined) choose(+(power ?? selected), +(level ?? difficulty));
  if (['accounts', 'accountSettings', 'bindings', 'signIn', 'register', 'advanced', 'quick', 'online', 'presence', 'suggestions'].includes(action)) {
    const before = state;
    await configReady;
    if (['suggestions','accountSettings','bindings','accounts'].includes(action) && !gameProfiles.loggedIn()) await restoring;
    if (state !== before) return;
  }
  switch (action) {
    case 'tutorialPracticeStart':
      await openCourse();
      break;
    case 'courseTree':
      course?.menu();
      break;
    case 'courseSkip':
      course?.skip();
      break;
    case 'hideTips':
      guidePanel?.close();
      guidePanel = null;
      break;
    case 'courseRetry':
      if (guide) course?.retry();
      break;
    case 'tutorialPracticeNext':
      nextTutorialPractice();
      break;
    case 'tutorialPracticeExit':
      course?.menu();
      break;
    case 'tutorialPracticeScore':
      if (tutorialPractice?.step === Lesson.Board) {
        refreshBoard();
        $('#liveBoard').hidden = !$('#liveBoard').hidden;
        tutorialPractice.complete = true;
        renderTutorialPractice();
      }
      break;
    case 'moves':
      openSettings('handbook', selected);
      break;
    case 'notice': {
      if (modal.open && modal.querySelector('.betaPages[data-welcome]')) return showBulletin();
      setState('help');
      show('公告', '<p id="loadingNotice">正在读取公告…</p>'+button('back','返回'));
      const pending = $('#loadingNotice');
      await configReady;
      await refreshAlerts(false);
      if (pending.isConnected && modal.open) showBulletin();
      break;
    }
    case 'changelog': {
      setState('help');
      show('更新日志', button('back', icon('cross') + '<span class="sr">关闭更新日志</span>', 'close') +
        '<div class="releaseLog"></div>');
      const log = $('.releaseLog');
      log.textContent = '正在读取更新日志…';
      await configReady;
      await loadPublications('release');
      if (log.isConnected && modal.open) renderChangelog(log);
      break;
    }
    case 'copyGroup':
      copyGroup(el);
      break;
    case 'signIn':
      gameProfiles.menu(false);
      break;
    case 'localHistory':
      setState('help');
      show('本机战绩', button('back', icon('cross') + '<span class="sr">返回</span>', 'close') +
        '<div class="recordNav"><h3>单人游戏与好友直连</h3>' +
        (gameProfiles.loggedIn() ? button('accounts','个人战绩','secondary') : endpoints.profile ? button('accounts','注册 / 登录','secondary') : '') +
        '</div><div id="matchHistory"></div>');
      localHistory($('#matchHistory'));
      break;
    case 'accounts':
    case 'register':
      gameProfiles.menu(action === 'register' ? true : undefined);
      break;
    case 'logout':
      gameProfiles.logout();
      break;
    case 'festival':
      await restoring;
      if(state==='lobby') gameProfiles.station(selected,enterTown);
      break;
    case 'suggestions':
      suggestionMenu();
      break;
    case 'maps':
      mapMenu();
      break;
    case 'pickMap':
      chosenMap = Number(el.dataset.map);
      save('map', chosenMap);
      selectFormat();
      back();
      break;
    case 'presence':
      openSettings();
      break;
    case 'quick':
      quickMenu();
      break;
    case 'match':
      connectRoom('', true);
      break;
    case 'chat':
      toggleChat($('#chat').hidden);
      break;
    case 'settings':
    case 'accountSettings':
    case 'advanced':
    case 'bindings':
    case 'modeHelp':
    case 'faq':
    case 'handbook':
    case 'help':
      openSettings(action);
      break;
    case 'closeSettings':
      if (match) pauseMenu();
      else back();
      break;
    case 'ready':
      if (state === 'battle' && match?.teamGame && clock > 0) queue.push('ready');
      break;
    case 'shop':
      showShop($('#store').hidden);
      break;
    case 'storySupply':
      if (state === 'battle' && !clock) queue.push('storySupply');
      break;
    case 'drop':
      if (state === 'battle' && !clock) queue.push('g');
      break;
    case 'returnGame':
      resumeGame();
      break;
    case 'publicJoin':
      if (el.dataset.code) connectRoom(el.dataset.code, false, null, undefined, el.dataset.rtc === 'true' && navigation.joinRTC);
      break;
    case 'manualRoutes':
      back();
      navigation.multi = true;
      navigation.step = 'manual';
      break;
    case 'prepareDirect':
      directMenu('', true);
      break;
    case 'direct':
      directMenu();
      break;
    case 'rtcHost':
      connectRoom('', false, null, 'host');
      break;
    case 'rtcJoin':
      connectRoom('', false, null, 'guest');
      break;
    case 'rtcInvite':
      inviteFriend();
      break;
    case 'online':
      onlineMenu(el.dataset.invite);
      break;
    case 'create':
      connectRoom();
      break;
    case 'netDebug':
      if (!diagnostics) return;
      $('#netDebug').hidden = !$('#netDebug').hidden;
      el.setAttribute('aria-expanded', String(!$('#netDebug').hidden));
      if (room?.active) $('#netDebug').textContent = room.server.debug();
      el.blur();
      break;
    case 'join':
      joinRoom();
      break;
    case 'lockRole':
      lockRole();
      break;
    case 'copy':
      copyRoom();
      break;
    case 'switchTeam':
      switchTeam();
      break;
    case 'edit': {
      const v = cardFor(selected);
      if (v) editor(v);
      break;
    }
    case 'requeue':
      if (state === 'end') { returnToMode(); repeatQueue(); }
      break;
    case 'rotate':
      if (state === 'end') room?.server.send({type:'rematch',ready:true,swap:true});
      break;
    case 'rematch':
      if (state !== 'end') break;
      if (previousRoute === 'single') start();
      else if (previousRoute === 'queue' && !room) {
        returnToMode();
        repeatQueue();
      } else room?.server.send({ type: 'rematch', ready: el.dataset.ready !== 'true' });
      break;
    case 'returnMode':
      returnToMode();
      break;
    case 'home':
      navigation.select('competitive');
      back();
      break;
    case 'back':
      back();
      break;
    case 'start':
      start();
      break;
    case 'pause':
      pause();
      break;
    case 'resume':
      resume();
      break;
    case 'sound':
      sound = !sound;
      save('sound', +sound);
      showSound();
      beep('pick');
      break;
    case 'full':
      await toggleScreen();
      break;
  }
});
document.addEventListener('keydown', (event) => {
  if (document.querySelector('dialog.costumeDialog[open], #receiptBook[open]')) return;
  if (event.key === 'Escape' && !event.repeat && state === 'lobby' && !modal.open) navigation.back();
});
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  if(modal.querySelector('#padEditor[inert],#settingsPanel[inert]')) return;
  if(modal.querySelector('#padEditor'))return openSettings();
  const gallery = modal.querySelector<HTMLButtonElement>('#galleryBack');
  if (gallery) return gallery.click();
  if (state === 'paused') {
    if (modal.querySelector('#settingsPanel')) pauseMenu();
    else resume();
  }
  else if ((state === 'end' && trial) || modal.querySelector('#courseDone')) course?.menu();
  else if (state === 'end' && $('#game').classList.contains('spectating')) back();
  else if (state === 'end') returnToMode();
  else if (['help', 'room'].includes(state)) back();
});
function aimPoint() {
  if (!match) return null;
  const fingerAim = touch.aim;
  if (fingerAim) {
    const { x, y } = fingerAim;
    if (Math.hypot(x, y) < 6) return previewKey === '1' ? { x: match.me.x, y: match.me.y } : null;
    // A thumb starting next to a screen edge must still be able to reach the maximum range.
    const { startX, startY } = fingerAim;
    const reachX = x < 0 ? startX : innerWidth - startX;
    const reachY = y < 0 ? startY : innerHeight - startY;
    const fraction = Math.max(Math.hypot(x, y) / 66,
      Math.abs(x) / Math.max(18, reachX - 10), Math.abs(y) / Math.max(18, reachY - 10));
    return offset(match.me, Math.atan2(y, x), 730 * Math.min(1, fraction));
  }
  return mouse ? renderer.position(mouse.x, mouse.y) : null;
}
function prepareThrow(key: string, fromBelt = false) {
  if (!match) return false;
  if (match.mode !== 'bomb') {
    match.hint('投掷物仅在爆破模式可用');
    return false;
  }
  if (match.me.dead || match.pauseRound) return false;
  const i = utilityIndex(key);
  const item = equipment[i];
  if (!match.me.gear[i]) {
    match.hint('没有' + item.name + ' · 按 ' + keyLabel('b') + ' 购买（' + item.price + '）', 1.8);
    if (fromBelt) {
      showShop(true);
      const product = $('#goods [data-buy="' + i + '"]');
      product.scrollIntoView({ block: 'nearest' });
      product.focus({ preventScroll: true });
    }
    return false;
  }
  if (!$('#store').hidden) showShop(false);
  match.noticeTime = 0;
  return true;
}
function releaseSkill(key: string) {
  if (!match) return;
  if (!key || previewKey !== key) return;
  if (state === 'battle' && !match.me.dead && !match.pauseRound) {
    const f = match.me;
    if (clock) match.hint('倒计时结束后才能投掷');
    else if (utilityKeys.includes(key) && f.toss) match.hint('投掷冷却中 · ' + f.toss.toFixed(1) + ' 秒');
    else if (utilityKeys.includes(key) && (f.stun || f.windup))
      match.hint(f.stun ? '眩晕中，暂时无法投掷' : '正在施法，暂时无法投掷');
    else {
      const aim = aimPoint();
      if (aim) casts[key] = aim;
      queue.push(key);
    }
  }
  previewKey = '';
  touch.resetCast();
}
const gameKey = (e: KeyboardEvent) => {
  // Period and Shift+Period share a physical key, including when Shift is released first.
  if (e.code === 'Period' || e.key === '>' || e.key === '.') return 'arrowright';
  const k = physicalKey(e);
  if (state !== 'battle' || !allowedBinding(k)) return k;
  return keyOrder.find((a) => keyboard.keys[a] === k) || '';
};
function refreshBoard() {
  if (!match) return;
  const b = match,
    tower = b.mode === 'tower',
    bomb = b.mode === 'bomb';
  const kills = (team: number) => b.fighters.reduce((sum, f) => sum + (f.team === team ? f.kills : 0), 0);
  $('#liveScore').textContent = b.gifts ? '送达　蓝 '+b.score.join(' ∶ ')+' 红' : b.freight ? freightSummary(b) : b.teamGame
    ? (bomb ? '局分 ' : '击败 ') +
      '蓝 ' +
      (bomb ? b.score[0] : kills(0)) +
      ' ∶ ' +
      (bomb ? b.score[1] : kills(1)) +
      ' 红'
    : b.caseFile
      ? '真件 ' + b.score[0] + ' / 假件 ' + b.score[1]
      : '存活 ' + b.fighters.filter((f) => !f.dead).length + ' / ' + b.fighters.length;
  $('#liveStats').textContent = b.gifts ? '拾取 / 送回 / 掉落' : '击败 / 阵亡 / 助攻';
  $('#liveAmount').textContent = b.gifts ? '携带' : '伤害';
  $('#liveExtra').textContent = b.gifts ? '送达分' : tower ? '攻城伤害' : bomb || b.freight ? '目标分' : '状态';
  const rows = $('#liveRows');
  rows.replaceChildren();
  const order = b.fighters.slice();
  if (b.teamGame) order.sort((a, z) => a.team - z.team);
  else if (!b.caseFile) order.sort((a, z) => z.kills - a.kills || z.total - a.total);
  for (const f of order) {
    const row = rows.insertRow();
    const mine = f === b.me && !room?.spectator;
    if (mine) row.className = 'mine';
    row.classList.toggle('out', !!f.dead);
    if (b.teamGame) row.dataset.team = String(f.team);
    const nickname = room ? room.config?.seats[f.id]?.name : outfit(b, f.id)?.name;
    const name = b.caseFile
      ? 'P' + (f.id + 1) + (nickname ? ' · ' + nickname : '')
      : nickname || (f.name === '你' ? POWERS[f.p].name : f.name);
    row.insertCell().textContent = (mine ? '你 · ' : '') + (b.freight ? factions[f.team] + ' · ' : '') + name;
    if (b.gifts) {
      const masked = !b.rank && f.team !== b.me.team && !room?.spectator;
      row.insertCell().textContent = masked ? '—' : giftCounts(b, f);
      row.insertCell().textContent = masked ? '—' : String(b.gifts.counts[f.id]);
      row.insertCell().textContent = masked ? '—' : String(f.objectives);
      continue;
    }
    row.insertCell().textContent = [f.kills, f.deaths, f.assists].join(' / ');
    row.insertCell().textContent = String(Math.round(f.total));
    row.insertCell().textContent = tower
      ? String(Math.round(f.siegeDamage))
      : bomb || b.freight
        ? String(f.objectives)
        : b.caseFile?.down[f.id]
          ? '倒地'
          : f.dead
            ? '出局'
            : '存活';
  }
}
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog.costumeDialog[open], #receiptBook[open]')) return;
  const key = gameKey(e);
  if (e.target === $('#chatInput')) {
    if (key === 'escape' && !e.isComposing) {
      e.preventDefault();
      if (state === 'battle') toggleChat(false);
      else (e.target as HTMLElement).blur();
    }
    return;
  }
  if (key === 'escape' && (modal.querySelector('#galleryBack') || document.body.classList.contains('menuOpen'))) {
    e.preventDefault();
    modal.dispatchEvent(new Event('cancel', { cancelable: true }));
    return;
  }
  if (state === 'battle') {
    if (
      (!tutorialPractice || tutorialPractice.step >= Lesson.Board) &&
      e.key === 'Tab' &&
      !e.altKey &&
      !e.ctrlKey &&
      !e.metaKey &&
      !(e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')
    ) {
      e.preventDefault();
      if (!e.repeat) {
        refreshBoard();
        $('#liveBoard').hidden = false;
        if (tutorialPractice?.step === Lesson.Board && !tutorialPractice.complete) {
          tutorialPractice.complete = true;
          renderTutorialPractice();
        }
      }
      return;
    }
    if (!tutorialPractice && key === 'enter' && !e.repeat && !(e.target as HTMLElement).closest('#game button')) {
      e.preventDefault();
      toggleChat(true);
      return;
    }
    if (key === 'escape' && !$('#chat').hidden) {
      e.preventDefault();
      toggleChat(false);
      return;
    }
  }
  if (state === 'lobby' && navigation.step === 'ready' && !navigation.multi && key === 'enter' && e.target === document.body) {
    start();
    return;
  }
  if (state !== 'battle') return;
  if (key === 'escape') {
    e.preventDefault();
    if (!$('#store').hidden) {
      showShop(false);
      return;
    }
    if (previewKey) {
      previewKey = '';
      touch.resetCast();
    } else pause();
    return;
  }
  if (room?.spectator || !canPractice(key)) return;
  if (!keyOrder.includes(key) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (key === 'b') {
    e.preventDefault();
    if (!e.repeat && match?.teamGame) {
      showShop($('#store').hidden);
    }
    return;
  }
  e.preventDefault();
  if (key === 'arrowright' && e.repeat) return;
  held.add(key);
  if (utilityKeys.includes(key) && match?.freight) {
    if (!e.repeat && !clock) queue.push(key);
  } else if (utilityKeys.includes(key)) {
    if (!e.repeat && prepareThrow(key)) previewKey = key;
  } else if (!clock && !e.repeat) {
    if (['q', 'e', 'r'].includes(key)) {
      if (match && !match.me.dead && !match.pauseRound) previewKey = key;
    } else if (['t', ' ', 'g'].includes(key)) queue.push(key);
  }
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Tab') $('#liveBoard').hidden = true;
  if (e.target === $('#chatInput')) return;
  const key = gameKey(e);
  held.delete(key);
  releaseSkill(key);
});
function lostFocus(){
  if(alertActive())return;
  if(!match?.online)return pause();
  clearInput();
  if(room&&!room.spectator&&!room.rejoining&&state==='battle')
    room.server.input(stop, performance.now());
}
window.addEventListener('blur',lostFocus);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    lostFocus();
  } // Reliable ordered playback detects gaps and requests recovery when necessary.
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.button === 0 && state === 'battle' && match?.teamGame && match.me.dead && !room?.spectator) {
    renderer.viewer = spectatorFocus(match, renderer.viewer, true);
    return;
  }
  if (room?.spectator || e.pointerType === 'touch' || e.button !== 0) return;
  mouse = { x: e.clientX, y: e.clientY };
  clickPending = shooting = true;
});
canvas.oncontextmenu = (e) => e.preventDefault();
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) shooting = false;
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch' && e.button === 0) shooting = false;
});
initPads();
const touch = bindTouch({
  activate: () => { mouse = null; },
  playing: () => !!match && state === 'battle',
  blocked: () => !!(match?.me.dead || match?.pauseRound || room?.spectator),
  prepare(key) {
    if (!match || previewKey) return false;
    if (utilityKeys.includes(key) ? !prepareThrow(key, true) : clock || match.me.dead || match.pauseRound) return false;
    previewKey = key;
    return true;
  },
  release: releaseSkill,
  cancel: () => { previewKey = ''; },
  press: key => { if (!clock) queue.push(key); },
});
const diagnostics = new URLSearchParams(location.search).get('debug') === '1';
const fpsNode = $('#fps'),
  pingNode = $('#ping');
let sampleStart = 0,
  frameCount = 0;
function resetMetrics() {
  if (!match) return;
  sampleStart = performance.now();
  frameCount = 0;
  $('#metrics').classList.toggle('online', match.online);
  $('#debugButton').hidden = !diagnostics || !match.online;
  $('#debugButton').setAttribute('aria-expanded', 'false');
  $('#netDebug').hidden = true;
  fpsNode.textContent = 'FPS —';
  pingNode.textContent = match.online ? 'Ping —' : 'Ping 本地';
  fpsNode.classList.remove('slow');
  pingNode.classList.remove('slow');
}
function updateMetrics(now: number) {
  // 帧率只统计实际绘制的画面。
  const elapsed = now - sampleStart;
  frameCount++;
  if (elapsed < 500) return;
  if (match && !tutorialPractice && !guide && (!room || room.direct?.host || room.motionAt != null)) updateLineup(match,room?.config);
  if (!$('#liveBoard').hidden) refreshBoard();
  const fps = Math.round((frameCount * 1000) / elapsed);
  fpsNode.textContent = 'FPS ' + fps;
  fpsNode.classList.toggle('slow', fps < 30);
  frameCount = 0;
  sampleStart = now;
  if (!room?.active) return;
  const at = performance.now(),
    ms = room.server.ping(at);
  if (!$('#netDebug').hidden) $('#netDebug').textContent = room.server.debug();
  const prefix = 'Ping ';
  pingNode.textContent = prefix + (ms == null ? '—' : ms + ' ms');
  pingNode.classList.toggle('slow', ms != null && ms >= 150);
}
let guide:Scenario|null=null;
let guidePanel:GuidePanel|null=null;
let tutorialPractice: Training | null = null;
function renderTutorialPractice() {
  tutorialPractice?.render(renderer.touch);
}
function practiceField() {
  start(null, 'tower');
  if (!match) return;
  for (const bot of match.fighters) {
    if (bot === match.me) continue;
    bot.stun = 3600;
    bot.hp = bot.max = 1000000;
    bot.shooting = false;
    bot.mx = bot.my = 0;
  }
}
let course: Course | null = null;
let trial: Mode | null = null;
let restoring = Promise.resolve(false);
function enterTown(){
  back();
  navigation.select(gameProfiles.loggedIn() && directory.status !== 'offline' ? 'competitive' : 'single');
  preferences.mode='gift';
  navigation.step='ready';
}
let celebrated = false;
window.setInterval(()=>{
  const now=Date.now(),el=document.getElementById('festTime');
  if(el) el.textContent=remaining(now);
  if (!celebrated && now>=midnight && now<closing && state==='lobby' && !modal.open && navigation.step==='home') {
    celebrated=true;
    if(pref('midnight2027','')==='seen') return;
    save('midnight2027','seen');
    gameProfiles.station(selected,enterTown,true);
  }
},1000);
async function openCourse() {
  if (room || match) return;
  await configReady;
  if (room || match) return;
  if (!gameProfiles.loggedIn()) {
    state = 'help';
    show('新手教程', '<p id="courseLoading">正在读取进度…</p>' +
      '<button id="guestTraining" class="secondary">先以游客身份练习</button>' + button('back', '返回', 'secondary'));
    const pending = $('#courseLoading');
    $('#guestTraining').onclick = () => startCourse(true);
    await restoring;
    if (!pending.isConnected || !modal.open) return;
  }
  startCourse(false);
}
function startCourse(guest: boolean) {
  course = new Course(guest ? null : gameProfiles.trainingAccount(), {
    show(title, content) {
      if (match) back();
      state = 'help';
      show(title, content);
    },
    practice(step) {
      const fresh = !tutorialPractice;
      const coach = tutorialPractice ??= new Training(keyLabel);
      clearInput();
      coach.step = step;
      coach.complete = step < Lesson.Move;
      coach.moved.clear();
      if (fresh) practiceField();
      if (!match) return;
      match.me.energy = match.me.charge = 100;
      match.me.cd.fill(0);
      match.me.dash = match.me.awake = match.me.over = 0;
      renderTutorialPractice();
    },
    guide(mode, step) {
      if (match) back();
      start(null, mode, step);
      guidePanel = new GuidePanel(keyLabel, true);
    },
    trial(mode) {
      guidePanel = new GuidePanel(keyLabel, false);
      trial = mode;
      start();
    },
  });
}
function stopTutorialPractice() {
  guidePanel?.close();
  guidePanel = null;
  guide = null;
  tutorialPractice?.close();
  tutorialPractice = null;
}
function nextTutorialPractice() {
  if (tutorialPractice?.complete && match) course?.next();
}
function frame(now: number) {
  requestAnimationFrame(frame);
  if (!match) return;
  if ((display.black || alertActive()) && !room) return;
  if (state !== 'battle' && !(state === 'paused' && match?.online)) return;
  updateMetrics(now);
  const elapsed = Math.max(0, (now - lastTick) / 1000);
  let dt = Math.min(0.1, elapsed);
  lastTick = now;
  const players = room ? eligiblePlayers(match) : 0;
  const enabled = state === 'battle' && !display.black && !alertActive() && !tutorialPractice && !guide && !trial &&
    (!room || (!!players && !room.spectator && !room.rejoining && !clock && match.me.human));
  if (!enabled) held.delete('arrowright');
  const { fast, speed } = readSpeed(now, enabled, held.has('arrowright'), room ? match.speedRate : undefined);
  if (!room) dt *= speed;
  touch.sync();
  const aim = aimPoint();
  if (tutorialPractice) {
    if (tutorialPractice.step < Lesson.Move) {
      renderer.draw(match, null, 0);
      tutorialPractice.spotlight(renderer, match);
      return;
    }
    match.me.hp = match.me.max;
  }
  const practiceBefore = tutorialPractice ? { x: match.me.x, y: match.me.y, attack: match.me.attack || 0, cd: match.me.cd.slice(), dash: match.me.dash || 0 } : null;
  const practiceKeys = tutorialPractice ? [...queue] : [];
  if (clock > 0 || room) match.noticeTime -= dt;
  const gesture = touch.attack.read(now);
  const synchronized = !room || !!room.direct?.host || room.motionAt != null;
  const shot = resolveAttack(match, gesture, mouse && !touch.aim ? aim : null, shooting || clickPending || held.has('j'), synchronized);
  const single = shot.tap || (clickPending && !shooting);
  clickPending = false;
  const firing = canPractice('attack') && shot.fire;
  if (firing && single && shot.angle != null) {
    queue.push('strike');
    casts.strike = strikeVector(shot.angle);
  }
  const input: Input = {
    mx: +held.has('d') - +held.has('a') + touch.move.x,
    my: +held.has('s') - +held.has('w') + touch.move.y,
    sprint: canPractice('shift') && (held.has('shift') || touch.move.sprint),
    keys: queue,
    casts,
    interact: held.has('f') || touch.interacting,
    attack: firing && !single,
    heading: firing && !single ? shot.angle : undefined,
    aim: firing ? null : aim,
  };
  if (room?.rejoining) {
    match.hint('网络中断 · 自动重连中');
    queue = [];
    casts = {};
  } else if (room) {
    if (!room.spectator) room.server.input(alertActive() ? stop : fast ? { ...stop, fast: true } : input, now, match.me.p===CHARLOTTE && match.beasts.some(v=>v.owner===match!.me.id));
    queue = [];
    casts = {};
    if (room.direct?.host) clock = room.direct.host.clock;
    else smoothGuests(now, input);
  } else if (clock > 0) {
    const prev = Math.ceil(clock);
    clock = match.teamGame && !match.gifts ? match.shoppingStep(clock, elapsed * speed, input, {}) : Math.max(0, clock - dt);
    queue = [];
    casts = {};
    if (Math.ceil(clock) < prev && clock <= 3) beep(clock ? 'pick' : 'start');
  } else {
    const round = match.round;
    while (dt > 0) {
      const step = Math.min(1 / 60, dt);
      // Local time is controlled by the player. Network simulation owns its spectator policy.
      match.tick(step, input, {});
      if (guide) {
        const event = guide.update();
        if (event === 'advance') course?.checkpoint(guide.stage);
        if (event === 'won') {
          course?.next();
          return;
        }
        if (event === 'retry') {
          clearInput();
          showShop(false);
          toggleChat(false);
          state = 'paused';
          guidePanel?.failed(match);
          return;
        }
      }
      dt -= step;
      input.keys = queue = [];
      input.casts = casts = {};
      if (match.rank) break;
      if (match.mode === 'bomb' && round !== match.round) {
        clock = guide ? 0 : shoppingSeconds;
        clearInput();
        break;
      }
    }
  }
  if (!clock) dismissLineup();
  if (practiceBefore) tutorialPractice?.track(match, input, practiceBefore, practiceKeys, renderer.touch);
  touch.sync();
  if (match.mode === 'bomb') {
    const task = match.bombAction(match.me);
    $('#interact').hidden = !task;
    if (task)
      $('#interact').textContent = task.name + '\n' + (task.duration - match.me.action).toFixed(1) + 's';
  }
  refreshShop();
  refreshStory();
  if (match.caseFile) refreshCase();
  if (match.freight) refreshFreight(match);
  const sight = !room?.spectator && !match.me.dead && canPractice('attack') && synchronized
    ? attackSight.update(now, match.me.attack, shot.angle, shot.manual, gesture.held || held.has('c'))
    : undefined;
  renderer.draw(match, aim, clock, !match.me.dead && previewKey ? 'qer123'.indexOf(previewKey) : -1, sight);
  updateSpectator(match, renderer.viewer, !!room?.spectator, enabled, players, keyLabel('arrowright'));
  tutorialPractice?.spotlight(renderer, match);
  guidePanel?.draw(match, renderer, guide, clock);
  if (match.rank) finish();
}
function boot() {
  bindCollection(()=>gameProfiles.accountName(),command=>gameProfiles.collection(command));
  installRewards(()=>gameProfiles.accountName(),(action,data)=>gameProfiles.mail(action,data),()=>!!match, (power,tier)=>openLook.value?.(power,tier),()=>void refreshCollection());
  window.addEventListener('loadout-change',refreshDraft);
  window.addEventListener('loadout-change',()=>{if(!match)choose(selected,difficulty,true)});
  window.addEventListener("wear-power",event=>choose((event as CustomEvent<number>).detail,difficulty,true));
  const refresh = () => choose(selected, difficulty, true);
  window.addEventListener('card-access', refresh);
  window.addEventListener('cards-updated', refresh);
  const syncLobby = () => { if (!match && !room) void syncCards(); };
  document.addEventListener('visibilitychange', syncLobby);
  window.addEventListener('online', syncLobby);
  window.setInterval(syncLobby, 120000);

  gameProfiles.update();
  const startNotices = installBulletinGate({
    menu: modal,
    reader: () => gameProfiles.noticeReader(),
    idle: () => state === 'lobby' && !room && !modal.open && !navigation.connected,
    interrupt() {
      clearInput();
      mouse = null;
      if (!room) lastTick = performance.now();
      else if (state === 'battle' && !room.spectator && !room.rejoining) room.server.input(stop, performance.now());
    },
    battleHint: () => !match || state === 'end' ? '' : room ? '联机对局仍在进行' : '对局已暂停',
    refreshMenu() {
      const page = modal.querySelector<HTMLElement>('.betaPages');
      if (modal.open && page) showBulletin(page.hasAttribute('data-startup') ? 'welcome' : Number(page.dataset.page));
    },
  });

  bindChat();
  initPresence();
  $('#bootStatus')?.remove();
  $('#lobby').hidden = false;
  installTheme(() => {
    if (match && !$('#game').hidden) {
      renderer.draw(match, aimPoint(), clock, previewKey ? 'qer123'.indexOf(previewKey) : -1);
    }
  }, (hidden) => {
    clearInput();
    mouse = null;
    lastTick = performance.now();
    resetMetrics();
    if (hidden && audio) {
      void audio.close().catch(() => {});
      audio = undefined;
    }
  });
  requestAnimationFrame(frame);
  const lobby = $('#lobby');
  lobby.setAttribute('aria-busy', 'true');
  const direct = location.hash.startsWith('#rtc=');
  if (direct) {
    const offer = location.hash;
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch {}
    directMenu(offer);
  }
  // 配置或登录恢复较慢时，玩家可能已经操作过首页。
  let untouched = true;
  lobby.addEventListener('click', () => { untouched = false; }, { once: true });
  void configReady.then(async () => {
    if (direct || state !== 'lobby') return startNotices(restoring);
    syncLobby();
    restoring = gameProfiles.restore().catch(() => false);
    const notices = startNotices(restoring);
    if (location.hash === '#register' || location.hash === '#login') {
      gameProfiles.menu(location.hash === '#register');
      try {
        history.replaceState(null, '', location.pathname + location.search);
      } catch {}
      return notices;
    }
    await restoring;
    if (!untouched || state !== 'lobby' || modal.open || offerReturn()) return notices;
    if (/^#room=[A-Z0-9]{8}$/.test(location.hash)) onlineMenu(location.hash.slice(6));
    await notices;
    if (untouched && state === 'lobby' && !modal.open && navigation.step === 'home' && dailyBulletin()) showBulletin('welcome');
  }).finally(() => lobby.setAttribute('aria-busy', 'false'));
  window.addEventListener('pagehide', () => room?.server.close(false));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
}

boot();
export function challengePlayer(name?: string, code?: string) {
  connectRoom(code, false, null, undefined, false, name);
}

export {
  $,
  button,
  icon,
  show,
  state,
  setState,
  groupInvite,
  match,
  back,
  held,
  clock,
  queue,
  casts,
  aimPoint,
  clearInput,
  keyLabel,
  beep,
  keyGroup,
  format,
  size,
  selected,
  showShop,
  mapLabel,
  clearMatch,
  difficulty,
  resolveMap,
  start,
  modal,
  setClock,
};
