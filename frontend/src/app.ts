import { checkAtSettlement, updateBeforePlay, watchPage } from './page-update';
import { BlankProbe } from './render/blank-probe';
import { initDebug, debugging, debugPing, resetDebugFrame } from './debug';
import { cityScore } from '../../shared/city-score';
import { cityCounts, cityRecap } from './city-score';
import { updateCityHud } from './city-hud';
import { Dispatch, carried } from '../../shared/dispatch/match';
import { installPost, postKey, postInput, updatePost, resetPost } from './dispatch/panel';
import { refundable } from '../../shared/shop';
import { giftScore } from '../../shared/gift-score';
import {equipped,selectedPower,bindCollection,openLook,storeContext} from './loadout';
import { giftCounts, giftRecap } from './gift-score';
import { spectatorFocus } from './render/spectate';
import { eligiblePlayers } from '../../shared/simulation/pace';
import { updateSpectator } from './render/spectator-hud';
import { readSpeed, resetSpeed } from './fast-forward';
import {keyLabel,keyGroup,physicalKey,keySettings,bindKeyboard,boundAction} from './key-settings';
import {initPads} from './pad-layout';
import {keyboard, touchDevice} from './control-profile';
import { SkillPreview } from './skill-preview';
import { ClickMove } from './click-move';
import { keyboardMove } from './keyboard-move';
import {touchSettings,bindPads} from './touch-settings';
import { helpView, bindHelp } from './help';
import { strikeVector, stop } from '../../shared/input';
import './records.css';
import Settlement from './Settlement.vue';
import { playEnding } from './render/ending';
import { revealRows } from './render/victory';
import { medalCard } from './render/mvp';
import { showStandings } from './render/standings';
import { AttackSight, resolveAttack } from './attack';
import { dress } from './render/mastery';
import { series } from './render/honors';
import { DuelRound, paired } from './duel-series';
import { buildShop } from './shop';
import { dismissLineup, resetLineup, updateLineup } from './render/lineup';
import { bindInspect, closeInspect } from './hero-inspect';
import { rosterStats, schoolHint } from './handbook';
import type { PublishedArticle } from '../../shared/publications';
import { noticeCard } from './bulletins';
import { groupInvite, noticeExtra, renderNotifications } from './notifications';
import { renderFeedback } from './feedback';
import { installOrientationGuide } from './orientation-guide';
import { afterPriority, alertActive, nextPopup, installBulletinGate, refreshAlerts } from './bulletin-gate';
import { Course } from './course';
import { Scenario } from './scenarios';
import { GuidePanel } from './guide-panel';
import type { Mode } from '../../shared/protocol';
import { installTheme, themeSettings, bindTheme } from './render/theme';
import { display } from './render/display';
import { bindCameraPan } from './render/camera-pan';
import { groundDirection, groundScale, screenOffset, stickVector } from './render/projection';
import { use3D } from './render/actors/stage';
import { Training, Lesson, canPractice } from './training';
import { directory } from './directory';
import { configReady, endpoints } from './config';
import { recordLocal, localHistory } from './practice';
import { pref, save } from './preferences';
import {teamTactics} from '../../shared/objective-ai';
import { hasShop, modeNames, roundMode } from '../../shared/modes';
import { bindTouch, toggleScreen } from './mobile';
import { isHelp, settingsView, bindServerSettings, serverSettings, type SettingsTab } from './settings';
import { arenas, supportsMap, duel } from '../../shared/maps.ts';
import { CHARLOTTE, POWERS, LEVELS, skillNotes } from '../../shared/powers.ts';
import { Battle, type Fighter, shoppingSeconds, offset, angle } from '../../shared/battle.ts';
import { editor } from './card-editor.ts';
import { players, fillCanvas, syncCards, skinCard } from './portraits.ts';
import { headline } from './render/feedback';
import { mapPreview, View, timeText } from './draw.ts';
import {
  toggleChat,directMenu,inviteFriend,
  room,
  speakerMuted, speakerControl,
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
import Storefront from './Storefront.vue';
import { midnight, closing } from '../../shared/festival';
import { gameProfiles } from './accounts.ts';
import { playing } from './game-activity';
import { presenceSettings, bindPresence, initPresence } from './presence-ui.ts';
import { navigation, preferences, mapChoices, fixedMap } from './lobby.ts';
import { h, render, watch } from 'vue';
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
let stopPanel: (() => void) | undefined;
function disposePanel() {
  stopPanel?.();
  stopPanel = undefined;
}
function openSettings(tab: SettingsTab = 'settings', chapter?: Mode) {
  if (tab === 'handbook') {
    openLook.value?.(selected, undefined, match ? 'paused' : 'guide');
    return;
  }
  state = match ? 'paused' : 'help';
  let content: string;
  if (tab === 'advanced') content = serverSettings;
  else if (tab === 'accountSettings') content = '';
  else if (tab === 'help') content = helpView(keyLabel, keyGroup);
  else if (tab === 'bindings') {
    if (touchDevice) {
      show('摇杆布局',touchSettings());
      stopPanel=bindPads(()=>openSettings());
      return;
    }
    content = keySettings;
  } else {
    content = presenceSettings + '<div class="settingRow">游戏音效<button data-action="sound" aria-label="游戏音效"></button></div>' +
      (match ? '' : button('full', '切换全屏', 'secondary')) + themeSettings();
  }
  show(isHelp(tab)?'帮助':'设置', settingsView(tab, content));
  if (tab === 'help') bindHelp(chapter);
  if (tab === 'bindings') {
    stopPanel = bindKeyboard(saved=>{
      if(saved) choose(selected,difficulty);
      openSettings();
    });
  }
  if (tab === 'accountSettings')
    stopPanel = gameProfiles.bindSettings($('#settingsPanel section'), !!match, () => openSettings('accountSettings'));
  if (tab === 'advanced') stopPanel = bindServerSettings(!!match);
  if (tab === 'settings') { showSound(); bindTheme(); bindPresence(); }
}
const savedMap = Number(pref('map', -1));
let chosenMap = Number.isInteger(savedMap) && arenas[savedMap] ? savedMap : -1;
const postal = import.meta.env.MODE === 'dispatch';
const mapLabel = () => fixedMap.value ? arenas[mapChoices.value[0]].name
  : supportsMap(format, chosenMap) ? arenas[chosenMap].name : '随机地图';
function resolveMap() {
  if (supportsMap(format, chosenMap)) return chosenMap;
  const choices = mapChoices.value;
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
let currentDuel: DuelRound | undefined;
function clearMatch() {
  currentDuel = undefined;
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
  const note=document.getElementById('tacticsNote')
  if(note) {
    const tips=format==='city'?teamTactics[0]:format==='dispatch'?teamTactics[1]:format==='tower'?teamTactics[2]:null
    note.textContent=tips?tips[difficulty===4?0:difficulty+1]:''
  }
  $('#selectedStats').innerHTML = rosterStats(selected, format);
}
function selectFormat() {
  $('#mapPick').textContent = mapLabel() + (fixedMap.value ? '' : ' ▾');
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
    const symbol = b.querySelector('use');
    if (symbol) symbol.setAttribute('href', sound ? '#sound' : '#mute');
    else b.textContent = sound ? '开启' : '关闭';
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
    btn.dataset.inspect = String(card.p);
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
  $('#detail').dataset.inspect = String(selected);
  $('#identity').dataset.inspect = String(selected);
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
const sources = new Map<string, string>();
const clickMove = new ClickMove();
const preview = new SkillPreview();
window.addEventListener('controls-changed', clearInput);
let attackSight = new AttackSight();
let casts: Input['casts'] = {};
let queue: string[] = [],
  mouse: Point | null = null,
  clickPending = false,
  clock = 0,
  lastTick = 0;
function clearInput() {
  resetPost();
  cancelFieldGesture();
  clickMove.clear();
  if (renderer) renderer.destination = undefined;
  closeInspect();
  resetSpeed();
  $('#liveBoard').hidden = true;
  held.clear();
  sources.clear();
  attackSight = new AttackSight();
  preview.reset();
  casts = {};
  queue = [];
  clickPending = false;
  touch.reset();
}
const button = (action: string, txt: string, css = 'primary') =>
  '<button class="' + css + '" data-action="' + action + '">' + txt + '</button>';
const closeNotice = () => button('back', icon('cross') + '<span class="sr">关闭通知</span>', 'close');
function showPopupNotice() {
  const article = nextPopup();
  if (!article) return;
  setState('help');
  show(article.action === 'poll' ? '单选投票' : '全服通知', closeNotice() + '<div id="dailyNotice"></div>');
  const pane = $('#dailyNotice');
  pane.append(noticeCard(article, showNotifications));
  noticeExtra(pane, article, gameProfiles);
  modal.addEventListener('close', () => {
    afterPriority(() => {
      if (state === 'lobby' && navigation.atHome && !room && !modal.open) showPopupNotice();
    });
  }, { once:true });
}
function showNotifications(target?: PublishedArticle) {
  setState('help');
  show('通知', closeNotice() + '<div id="notificationPane" class="readerPane"></div>');
  const root = $('#notificationPane');
  if (target) renderNotifications(root, gameProfiles, suggestionMenu, target);
  else {
    root.textContent = '正在读取通知…';
    void configReady.then(() => Promise.all([restoring, refreshAlerts(false)])).then(() => {
      if (root.isConnected && modal.open) renderNotifications(root, gameProfiles, suggestionMenu);
    });
  }
}
async function copyGroup(btn: HTMLElement) {
  const label = btn.closest('.copyText') ? '复制文本' : '复制群号';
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
    btn.textContent = label;
  }, 2200);
}
function show(title: string, html: string) {
  disposePanel();
  clearInput();
  modal.innerHTML = '<h2 id="menuTitle">' + title + '</h2>' + html;
  modal.classList.toggle('wideReader', !!modal.querySelector('.readerPane'));
  modal.classList.toggle('bulletin', !!modal.querySelector('#notificationPane, #dailyNotice'));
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
  disposePanel();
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
    schoolHint(p) +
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
function suggestionMenu(selectedId?: number) {
  const close = match ? 'resume' : 'back';
  const dismiss = button(close, icon('cross') + '<span class="sr">关闭建议栏</span>', 'close');
  if (match) {
    toggleChat(false);
    showShop(false);
    state = 'paused';
  } else state = 'help';
  if (!gameProfiles.loggedIn()) {
    show(
      '建议反馈',
      dismiss + (match
        ? '<p>请在对局结束后返回主页面，登录游戏账号再提交建议。</p>' + button('resume', '继续对战')
        : '<p>登录游戏账号后就可以提交建议。</p>' + button('signIn', '登录 / 注册账号') +
          button('back', '稍后再说', 'secondary')),
    );
    return;
  }
  const context = match ? { mode: match.mode, arena: match.map } : { mode: 'lobby', arena: -1 } as const;
  show('建议反馈', dismiss + '<div class="readerPane" id="feedbackPane"></div>');
  renderFeedback($('#feedbackPane'), gameProfiles, context, !!match?.online, selectedId);
}
function mapMenu() {
  if (fixedMap.value) return;
  state = 'help';
  const rule: Partial<Record<Mode, string>> = {
    freight: '亡命快递 · 双线取件，北线和南线各有独立签收站，黑市与撤离点在中部。',
    spy: '绝密快递 · 金色取件，中央验货，青色签收',
    duel: '1v1 单挑 · 双方各一条命，开战 ' + duel.delay + ' 秒后开始缩圈',
    solo: '8 人乱斗 · 躲开风暴，争夺中心补给',
    bomb: '抢 8 · 7 比 7 后加赛，领先 2 局获胜',
    tower: '上中下三路 · 打穿任一路的两座塔，摧毁核心',
  };
  const available = mapChoices.value.map((id) => ({ ...arenas[id], id }));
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
      (rule[format] ?? '') +
      '</p><div class="mapGrid">' +
      cards.join('') +
      '</div><p>联机以房间地图为准。每人有三项地图剧情任务，完成自动获得经验、金币和生命；青色菱形是联络站。另有共享支线，沿小地图信封取件，再送达签收站，回复 60 生命和全部体力，团战另得 200 金。</p>',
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
  if (open && (!match || !hasShop(match.mode) || state !== 'battle')) return;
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
  $('#gearHud').hidden = !hasShop(match.mode);
  if (!hasShop(match.mode)) return;
  const bomb = roundMode(match.mode);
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
  if (!hasShop(match.mode) || room?.spectator) return;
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
      if (!(match instanceof Dispatch) && state === 'battle') showShop(true);
    }
  } else if (shoppingRound) {
    shoppingRound = 0;
    showShop(false);
  }
  put($('#wallet'), keyLabel('b') + ' 商店 · ' + m.gold);
  $('#xpTrack').style.width = (m.level >= levelCap ? 100 : Math.floor(m.xp)) + '%';
  if (roundMode(match.mode)) {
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
    $('#dropPack').hidden = (match instanceof Dispatch ? !carried(match, m) : match.bomb.owner !== m.id) || m.dead;
    put($('#dropPack'), keyLabel('g') + (match instanceof Dispatch ? ' 丢件' : ' 丢包'));
  }
  if ($('#store').hidden) return;
  put($('#balance'), String(m.gold));
  put(
    $('#rankLine'),
    'Lv.' + m.level + ' · ' + (m.level >= levelCap ? '已满级' : Math.floor(m.xp) + ' / 100 经验'),
  );
  shop?.refresh(pendingRefund());
}
function pendingRefund() {
  if (!match || state !== 'battle' || room?.spectator || room?.rejoining || $('#store').hidden) return;
  return refundable(match, match.me, clock);
}
function storySummary(b: Battle) {
  if (b.storyEnabled === false) return '';
  const tasks = b.storyMissions().filter((_, i) => b.me.story.done & (1 << i));
  return (
    '局内剧情任务 ' +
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
  if (match instanceof Dispatch || match.caseFile || match.gifts || match.city || match.freight || match.mode === 'duel') return;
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
  // At an edge spawn the camera is clamped, so an expanded journal can
  // cover the hero. Only adjust the initial state, never a player's choice.
  if (reset && hud.open && use3D()) {
    const box = hud.getBoundingClientRect();
    const offset = screenOffset(renderer, f);
    const x = renderer.w / 2 + offset.x, y = renderer.h / 2 + offset.y;
    if (x - 40 * renderer.s < box.right && x + 40 * renderer.s > box.left &&
        y - 90 * renderer.s < box.bottom && y > box.top) hud.open = false;
  }
}
function start(config: (Config & { openingCarrier?: number }) | null = null, practice?: Mode, checkpoint?: number) {
  if (!config && updateBeforePlay()) return;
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
    if (match && !match.rank && !$('#game').hidden && state !== 'battle' && !(state === 'paused' && match.online))
      renderer.draw(match, aimPoint(), clock);
  });
  const opts = config ? { ...config, client: true }
    : trial ? { mode: trial, size: trial === 'duel' ? 2 : trial === 'spy' ? 6 : 3, map: trial === 'freight' ? 8 : 0, firstSide: 0 }
    : practice ? { mode: practice, size: practice==='spy'?6:3, map: practice==='freight'?8:0,firstSide:0,openingCarrier:0 }
    : { mode: format, size, map: resolveMap(), firstSide: preferences.firstSide, loadout:postal ? undefined : equipped(selected) };
  const hosted = room?.direct?.host?.game;
  match = hosted ?? new (opts.mode==='dispatch' ? Dispatch : Battle)(
    config ? config.seats[0]!.p! : practice || trial ? 0 : selected,
    config ? config.level : practice || trial ? 0 : difficulty,
    beep,
    !practice && !trial ? players : null,
    opts,
  );
  // Keep DOM images out of the host simulation and its checkpoints.
  if (hosted) hosted.play = beep;
  if (config) match.me = match.fighters[room!.slot];
  if (config && room) {
    currentDuel = !room.spectator && paired(config) ? new DuelRound(config, room.slot, room.duel) : undefined;
    room.duel = currentDuel;
  } else {
    currentDuel = !practice && !trial && match.mode === 'duel'
      ? new DuelRound(undefined, match.me.id, currentDuel) : undefined;
  }
  gameProfiles.reportGame(playing(match.mode, match.me.p, config ? room : null));
  dress(match, config ?? undefined);
  if (trial) $('#game').dataset.trial = trial;
  if (checkpoint !== undefined) guide = new Scenario(match, checkpoint, stickVector(1, 0, use3D() ? groundScale : 1));
  renderer.guest = !!room?.spectator;
  $('#game').classList.toggle('spectating', renderer.guest);
  $('#spectatorHud').hidden = true;
  startBattleChat(!!config);
  resetLineup();
  if (!practice && (!config || hosted)) updateLineup(match,config || undefined,currentDuel);
  clock = practice ? 0 : hasShop(match.mode) ? shoppingSeconds : 3;
  setupShop();
  setupCase();
  setupFreight(match);
  if (match instanceof Dispatch || match.gifts || match.city || match.mode === 'duel') $('#storyHud').hidden = true;
  resetMetrics();
  $('#interact').hidden = !roundMode(opts.mode);
  updateCityHud(match, !!room?.spectator, clock, keyLabel('f'), enqueueCity);
  renderer.draw(match, null, clock);
  refreshStory(true);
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
  if (mode === 'tower' || roundMode(mode) || mode === 'city') preferences.team = count;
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
  return !!config && !room?.quick && config.seats.filter(s => s && (!s.away || s.name)).length > 1;
}
function resultActions() {
  const group = match?.online && hasRematchGroup();
  const again = button('rematch', '再来一局') +
    (group && match?.teamGame ? button('rotate','交换阵营再战','secondary') : '');
  const leave = trial ? button('courseTree', '返回教程章节', 'secondary') :
    button('returnMode', '返回' + modeNames[match!.mode] + '准备页', 'secondary') +
    button('home', '返回主页面', 'secondary');
  return '<footer class="resultActions">' + again + leave + '</footer>';
}
function finish() {
  if (tutorialPractice) return course?.menu();
  if (!match || match.rank == null) return;
  checkAtSettlement();
  gameProfiles.reportGame(null);
  resetSpeed();
  if (room?.spectator) {
    state = 'end';
    closeRoom();
    return show('旁观结束',button('home','返回主页面'));
  }
  const finished = match;
  const ending = renderer.ending(finished);
  // Queued matches release the seat before showing results. Keep only the
  // local result data needed for the settlement and the next duel.
  const config = room?.config;
  const resultId = room && !room.direct ? config?.resultId : undefined;
  const seats = config?.seats;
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
    const draw = (match.mode === 'duel' || match.mode === 'city') && match.winner === -1;
    const ranks = finished.fighters.map(p => draw ? 0 : finished.teamGame ? (finished.winner === p.team ? 1 : 2) : p.rank);
    gameProfiles.uploadDirect({
      uuid: directId, auto: room.direct.automatic && !room.continued, played: Date.now(), slot: room.slot, ranks,
      mode: match.mode, arena: match.map, power: f.p, rank: ranks[room.slot],
      kills: f.kills, deaths: f.deaths, assists: f.assists, damage: Math.round(f.total),
      siege: Math.round(f.siegeDamage), towers: f.towerTakes,
      city: match.city ? cityScore(match, f) : undefined,
      gift: match.gifts ? giftScore(match, f) : undefined,
      mvp: +(!draw && (match.mvpId ?? match.bestPlayer()?.id) === f.id),
      silver: +(!draw && (match.silverId ?? match.bestPlayer(false,true)?.id) === f.id),
    });
  }
  previousRoute = room?.direct ? 'direct' : room?.quick ? 'queue' : room ? 'server' : 'single';
  if (previousRoute === 'queue') {
    navigation.casual = !!config?.casual;
    closeRoom();
  }
  const draw = (finished.mode === 'duel' || finished.mode === 'city') && finished.winner === -1;
  const present = () => {
    const eligible = resultId && !takeover && (!draw && !finished.caseFile || previousRoute === 'queue');
    const note = takeover ? '中途接管 AI，数据为席位全局累计，本局不计个人战绩。'
      : draw && !eligible ? '本局平局，不计正式战绩。' : '';
    if (gameProfiles.accountName() || note) {
      const panel = document.createElement('section');
      panel.id = 'earned';
      panel.setAttribute('aria-label', '本局收益');
      $('#menuTitle').after(panel);
      const load = eligible && resultId ? () => gameProfiles.rewards(resultId, f.p, panel) : undefined;
      render(h(Settlement, { load, note }), panel);
      stopPanel = () => render(null, panel);
    }
    const disposeRewards = stopPanel;
    const stopEnding = playEnding(modal, ending, finished, won && !draw);
    stopPanel = () => {
      stopEnding?.();
      disposeRewards?.();
    };
  };
  if (match.caseFile) {
    finishCase(won, resultActions());
    revealRows(modal.querySelectorAll<HTMLElement>('#caseRoster > div'));
    present();
    return;
  }
  const gold = match.fighters[match.mvpId ?? -1] || match.bestPlayer();
  const silver = match.fighters[match.silverId ?? -1] || match.bestPlayer(false, true);
  const awards = '<div id="medal"></div>';
  const story = match.freight ? freightStats(match) : match.mode === 'duel' ? '' : storySummary(match);
  const medal = (match.gifts ? giftRecap(match) : match.city ? cityRecap(match) : '') + awards +
    (story && !match.city && !match.gifts ? '<p class="storyResult">' + story + '</p>' : '');
  function showMedal() {
    const recent = finished.news.filter(n => finished.time - n.time < 2.15);
    const last = recent.find(n => n.title || n.reversal);
    const shutdown = recent.find(n => n.shutdown);
    if (!finished.gifts && !finished.city && (last || shutdown)) {
      const recap = document.createElement('div');
      recap.className = 'finalCall';
      recap.textContent = [last && last.by + ' · ' + headline(last), shutdown?.shutdown].filter(Boolean).join('　');
      $('#medal').append(recap);
    }
    if (draw) return;
    for (const star of [gold, silver]) {
      if (!star) continue;
      $('#medal').append(medalCard(finished, star, star === gold, resultName(star)));
    }
  }
  if (!draw) beep(won ? 'win' : 'lose');
  if (match.mode === 'duel' || match.teamGame || match.online || trial) {
    const m = match;
    const result = m.mode === 'duel' ? (draw ? '单挑平局' : won ? '单挑胜利' : '单挑失利') : m.teamGame ? (draw ? '团队平局' : won ? '团队胜利' : '团队失利') : won ? '对战胜利' : '本局第 ' + m.rank + ' 名';
    const summary = m.city ? m.reason : m.gifts ? '雪夜钟城 · 按送达分排名，同分看送回枚数' : m.mode === 'duel' ? (draw ? '同时出局 · 不计正式战绩' : '1v1 单挑 · ' + arenas[m.map].name) : m.freight ? m.reason + '　' + freightSummary(m) :
      roundMode(m.mode)
        ? m.score[0] + ' ∶ ' + m.score[1] + '　' + m.reason
        : m.mode === 'tower'
          ? '敌我核心攻防 · ' + m.reason
          : '个人乱斗';
    show(
      result,
      '<p class="matchCaption"><strong id="summary"></strong>　' +
        timeText(m.time) +
        '</p>' + medal +
        resultActions(),
    );
    showMedal();
    showStandings(modal, m, resultName);
    if (currentDuel && m.mode === 'duel' && !seats?.some(s => s?.takeover)) {
      currentDuel.finish(m.winner);
      $('#medal').prepend(series(config, f.id, currentDuel));
    }
    $('#summary').textContent = summary;
    present();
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
  showStandings(modal, finished, resultName);
  present();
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
  if (action !== 'sound' && action !== 'start') beep('pick');
  if(el.id==='draftWardrobe'){openLook.value?.(Number(power??selected),undefined,'draft');return;}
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
      openLook.value?.(selected, undefined, 'pick');
      break;
    case 'notice':
      showNotifications();
      break;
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
      if (state === 'lobby' && !modal.open) openStore();
      break;
    case 'roleGrowth':
      openLook.value?.();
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
    case 'modeGuide':
      openSettings('help', format);
      break;
    case 'settings':
    case 'accountSettings':
    case 'advanced':
    case 'bindings':
    case 'handbook':
    case 'help':
      openSettings(action);
      break;
    case 'closeSettings':
      if (match) pauseMenu();
      else back();
      break;
    case 'refund':
      if (pendingRefund()) queue.push('refund');
      break;
    case 'ready':
      if (state === 'battle' && match && hasShop(match.mode) && clock > 0) queue.push('ready');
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
      if (!debugging) return;
      $('#netDebug').hidden = !$('#netDebug').hidden;
      el.setAttribute('aria-expanded', String(!$('#netDebug').hidden));
      $('#netDebug').textContent = room?.active ? room.server.debug() : '本地对局 · 正在记录渲染';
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
    case 'rotate':
      if (state === 'end' && updateBeforePlay()) break;
      if (state === 'end' && hasRematchGroup()) room?.server.send({type:'rematch',ready:true,swap:true});
      break;
    case 'rematch':
      if (state !== 'end' || updateBeforePlay()) break;
      if (previousRoute === 'single') start();
      else if (previousRoute === 'queue') {
        const previous = currentDuel;
        returnToMode();
        repeatQueue(previous);
      } else room?.server.send({ type: 'rematch', ready: el.dataset.ready !== 'true' });
      break;
    case 'returnMode':
      returnToMode();
      break;
    case 'home':
      if (postal) navigation.step = 'ready';
      else navigation.select('competitive');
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
  if (document.querySelector('dialog.costumeDialog[open], #heroInspect[open]')) return;
  if (!postal && event.key === 'Escape' && !event.repeat && state === 'lobby' && !modal.open) navigation.back();
});
modal.addEventListener('close', () => {
  if (!modal.open && modal.classList.contains('wideReader')) modal.replaceChildren();
});
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  const skip = modal.querySelector<HTMLButtonElement>('.skipCut');
  if (skip) return skip.click();
  const rising = modal.querySelector('.victorySeal');
  if (rising) return rising.classList.remove('victorySeal');
  if(modal.querySelector('#padEditor[inert],#settingsPanel[inert]')) return;
  if(modal.querySelector('#padEditor'))return openSettings();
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
    if (Math.hypot(x, y) < 6) return preview.key === '1' ? { x: match.me.x, y: match.me.y } : null;
    // A thumb starting next to a screen edge must still be able to reach the maximum range.
    const { startX, startY } = fingerAim;
    const reachX = x < 0 ? startX : innerWidth - startX;
    const reachY = y < 0 ? startY : innerHeight - startY;
    const fraction = Math.max(Math.hypot(x, y) / 66,
      Math.abs(x) / Math.max(18, reachX - 10), Math.abs(y) / Math.max(18, reachY - 10));
    return offset(match.me, groundDirection(x, y, renderer.groundY), 730 * Math.min(1, fraction));
  }
  return mouse ? renderer.position(mouse.x, mouse.y) : null;
}
function prepareThrow(key: string, fromBelt = false) {
  if (!match) return false;
  if (!roundMode(match.mode)) {
    match.hint('投掷物仅在爆破和死亡退件中可用');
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
function cancelPreview() {
  preview.cancel();
  touch.resetCast();
}
function releaseSkill(key: string) {
  if (!key || preview.key !== key) return;
  if (match && fieldActive()) {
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
  cancelPreview();
}
// Mouse and keyboard share the same logical actions. A second binding for
// an already held action neither repeats the press nor ends it on first release.
function pressBinding(key: string, source: string) {
  if (!key || !match || state !== 'battle' || room?.spectator || room?.rejoining ||
      alertActive() || display.black || !canPractice(key) || sources.has(source)) return;
  if (key === 'b') {
    if (hasShop(match.mode)) showShop($('#store').hidden);
    return;
  }
  if (key === 'move') {
    if (mouse && fieldActive()) {
      sources.set(source, key);
      if (!clickMove.pressed)
        clickMove.begin(match, renderer.position(mouse.x, mouse.y), mouse, performance.now());
    }
    return;
  }
  if (key === 'stop') return clickMove.clear();
  if (key === 'cancelCast') return cancelPreview();
  if (key === 'pan' || key === 'lens' || key === 'blackout') return;
  sources.set(source, key);
  if (held.has(key)) return;
  held.add(key);
  if (match instanceof Dispatch) postKey(key, true);
  if (['w', 'a', 's', 'd'].includes(key)) clickMove.clear();
  if (key === 'j') {
    if (preview.confirmAttack()) return releaseSkill(preview.key);
    clickPending = true;
  }
  if (utilityKeys.includes(key) && match.freight) {
    if (!clock) queue.push(key);
  } else if (utilityKeys.includes(key)) {
    if (prepareThrow(key)) preview.select(key);
  } else if (!clock) {
    if (['q', 'e', 'r'].includes(key)) {
      if (fieldActive() && !touch.aim) {
        preview.select(key, keyboard.castMode);
        if (preview.blocksAttack) clickPending = false;
      }
    } else if (['t', ' ', 'g'].includes(key)) queue.push(key);
    else if (key === 'f' && match.city && !match.me.dead) queue.push('cityUse');
  }
}
function releaseBinding(source: string) {
  const key = sources.get(source);
  if (!key) return;
  sources.delete(source);
  for (const other of sources.values()) if (other === key) return;
  if (key === 'move') return clickMove.release(performance.now());
  held.delete(key);
  if (match instanceof Dispatch) postKey(key, false);
  if (preview.release(key)) releaseSkill(key);
}
function refreshBoard() {
  if (!match) return;
  const b = match,
    tower = b.mode === 'tower',
    bomb = roundMode(b.mode);
  const kills = (team: number) => b.fighters.reduce((sum, f) => sum + (f.team === team ? f.kills : 0), 0);
  $('#liveScore').textContent = b.city ? '迁城　蓝 ' + b.score.join(' ∶ ') + ' 红' : b.gifts ? '送达　蓝 '+b.score.join(' ∶ ')+' 红' : b.freight ? freightSummary(b) : b.teamGame
    ? (bomb ? '局分 ' : '击败 ') +
      '蓝 ' +
      (bomb ? b.score[0] : kills(0)) +
      ' ∶ ' +
      (bomb ? b.score[1] : kills(1)) +
      ' 红'
    : b.caseFile
      ? '真件 ' + b.score[0] + ' / 假件 ' + b.score[1]
      : '存活 ' + b.fighters.filter((f) => !f.dead).length + ' / ' + b.fighters.length;
  $('#liveStats').textContent = b.city ? '部署 / 俘获 / 抢回' : b.gifts ? '拾取 / 送回 / 掉落' : '击败 / 阵亡 / 助攻';
  $('#liveAmount').textContent = b.gifts ? '携带' : '伤害';
  $('#liveExtra').textContent = b.gifts ? '送达分' : tower ? '攻城伤害' : bomb || b.freight || b.city ? '目标分' : '状态';
  const rows = $('#liveRows');
  const order = b.fighters.slice();
  while (rows.rows.length > order.length) rows.deleteRow(-1);
  if (b.teamGame) order.sort((a, z) => a.team - z.team);
  else if (!b.caseFile) order.sort((a, z) => z.kills - a.kills || z.total - a.total);
  for (const [index, f] of order.entries()) {
    const row = rows.rows[index] ?? rows.insertRow();
    if (row.dataset.slot !== String(f.id)) row.dataset.slot = String(f.id);
    if (!row.cells.length) for (let i = 0; i < 4; i++) row.insertCell();
    const cell = (i: number, text: string) => {
      if (row.cells[i].textContent !== text) row.cells[i].textContent = text;
    };
    const mine = f === b.me && !room?.spectator;
    row.classList.toggle('mine', mine);
    row.classList.toggle('silenced', speakerMuted(f.id));
    row.classList.toggle('out', !!f.dead);
    if (b.teamGame) {
      if (row.dataset.team !== String(f.team)) row.dataset.team = String(f.team);
    } else if (row.dataset.team) delete row.dataset.team;
    const nickname = room ? room.config?.seats[f.id]?.name : outfit(b, f.id)?.name;
    const name = b.caseFile
      ? 'P' + (f.id + 1) + (nickname ? ' · ' + nickname : '')
      : nickname || (f.name === '你' ? POWERS[f.p].name : f.name);
    cell(0, (mine ? '你 · ' : '') + (b.freight ? factions[f.team] + ' · ' : '') + name);
    if (b.gifts) {
      const masked = !b.rank && f.team !== b.me.team && !room?.spectator;
      cell(1, masked ? '—' : giftCounts(b, f));
      cell(2, masked ? '—' : String(b.gifts.counts[f.id]));
      cell(3, masked ? '—' : String(f.objectives));
      continue;
    }
    cell(1, b.city ? cityCounts(b, f) : [f.kills, f.deaths, f.assists].join(' / '));
    cell(2, String(Math.round(f.total)));
    cell(3, tower ? String(Math.round(f.siegeDamage))
      : bomb || b.freight || b.city ? String(f.objectives)
      : b.caseFile?.down[f.id] ? '倒地' : f.dead ? '出局' : '存活');
  }
}
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog.costumeDialog[open], #heroInspect[open]')) return;
  const key = e.key.toLowerCase();
  if (e.target === $('#chatInput')) {
    if (key === 'escape' && !e.isComposing) {
      e.preventDefault();
      if (state === 'battle') toggleChat(false);
      else (e.target as HTMLElement).blur();
    }
    return;
  }
  if (key === 'escape' && document.body.classList.contains('menuOpen')) {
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
    if (e.repeat) return;
    if (!$('#store').hidden) {
      showShop(false);
      return;
    }
    if (preview.key) cancelPreview();
    else pause();
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing ||
      (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]')) return;
  const action = boundAction(physicalKey(e));
  if (!action || action === 'lens' || action === 'blackout') return;
  e.preventDefault();
  if (!e.repeat) pressBinding(action, e.code || e.key);
});
window.addEventListener('keyup', (e) => {
  if (e.key === 'Tab') $('#liveBoard').hidden = true;
  releaseBinding(e.code || e.key);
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
function fieldActive() {
  return state === 'battle' && match && !display.black && !alertActive() && !match.me.dead &&
    !room?.spectator && !room?.rejoining && !match.pauseRound && !match.rank && $('#store').hidden;
}
const cancelFieldGesture = bindCameraPan(canvas, {
  camera: () => fieldActive() && use3D() && !tutorialPractice ? renderer.pan : undefined,
  isPan: button => boundAction('mouse' + button) === 'pan',
  startPan: () => { mouse = null; if (clickMove.pressed) clickMove.clear(); },
  tapPoint: (x, y) => fieldActive() && canPractice('move') ? renderer.position(x, y) : undefined,
  walk: point => {
    if (!fieldActive() || !match || !canPractice('move')) return;
    mouse = null;
    clickMove.set(match, point);
  },
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch' && !renderer?.pan.dragging) mouse = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.button === 0 && state === 'battle' && match?.teamGame && match.me.dead && !room?.spectator) {
    renderer.viewer = spectatorFocus(match, renderer.viewer, true);
  }
});
// Pointer events only fire down/up for the first/last mouse button. Use
// individual mouse events so firing and retargeting work in either order.
canvas.addEventListener('mousedown', (e) => {
  if (!fieldActive() || e.defaultPrevented) return;
  const source = 'mouse' + e.button;
  const action = boundAction(source);
  if (!action) return;
  e.preventDefault();
  mouse = { x: e.clientX, y: e.clientY };
  pressBinding(action, source);
});
window.addEventListener('mouseup', e => releaseBinding('mouse' + e.button));
canvas.addEventListener('pointercancel', e => {
  if (e.pointerType === 'mouse') clearInput();
});
initPads();
const enqueueCity = (key: string) => queue.push(key);
const touch = bindTouch({
  steer: () => clickMove.clear(),
  activate: () => { mouse = null; },
  playing: () => !!match && state === 'battle',
  blocked: () => !!(match?.me.dead || match?.pauseRound || room?.spectator),
  prepare(key) {
    if (!match || preview.key) return false;
    if (utilityKeys.includes(key) ? !prepareThrow(key, true) : clock || match.me.dead || match.pauseRound) return false;
    preview.select(key);
    return true;
  },
  release: releaseSkill,
  cancel: () => preview.cancel(),
  city: () => !!match?.city,
  press: key => { if (!clock) queue.push(key); },
});
const blank = new BlankProbe();
initDebug(() => {
  if (!match || state !== 'battle' || display.black || document.hidden) return blank.reset();
  blank.check(document.querySelector<HTMLCanvasElement>('#recoveryField') ?? canvas, performance.now());
});
const fpsNode = $('#fps'),
  pingNode = $('#ping');
let sampleStart = 0,
  frameCount = 0;
function resetMetrics() {
  resetDebugFrame();
  if (!match) return;
  sampleStart = performance.now();
  frameCount = 0;
  $('#metrics').classList.toggle('online', match.online);
  $('#debugButton').hidden = !debugging;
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
  if (match && !tutorialPractice && !guide && (!room || room.direct?.host || room.motionAt != null)) updateLineup(match,room?.config,currentDuel);
  if (!$('#liveBoard').hidden) refreshBoard();
  const fps = Math.round((frameCount * 1000) / elapsed);
  fpsNode.textContent = 'FPS ' + fps;
  fpsNode.classList.toggle('slow', fps < 30);
  frameCount = 0;
  sampleStart = now;
  if (!room?.active) return;
  const at = performance.now(),
    ms = room.server.ping(at);
  if (debugging) debugPing(ms ?? null);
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
function openStore(celebrate = false) {
  state = 'help';
  show('商店', button('back', icon('cross') + '<span class="sr">返回主页面</span>', 'close') +
    '<div id="festival"></div>');
  const host = $('#festival');
  render(h(Storefront, { ...storeContext(), power: selected, celebrate }), host);
  stopPanel = () => render(null, host);
}
let celebrated = false;
window.setInterval(()=>{
  const now=Date.now();
  if (!celebrated && now>=midnight && now<closing && state==='lobby' && !modal.open && navigation.step==='home') {
    celebrated=true;
    if(pref('midnight2027','')==='seen') return;
    save('midnight2027','seen');
    openStore(true);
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
  if (preview.key && !fieldActive()) cancelPreview();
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
  if (gesture.angle != null && renderer.groundY !== 1)
    gesture.angle = groundDirection(Math.cos(gesture.angle), Math.sin(gesture.angle), renderer.groundY);
  const synchronized = !room || !!room.direct?.host || room.motionAt != null;
  const shooting = held.has('j') && !preview.blocksAttack;
  const shot = resolveAttack(match, gesture, mouse && !touch.aim ? aim : null, shooting || clickPending, synchronized);
  const single = shot.tap || (clickPending && !shooting);
  clickPending = false;
  const firing = canPractice('attack') && shot.fire;
  if (firing && single && shot.angle != null) {
    queue.push('strike');
    casts.strike = strikeVector(shot.angle);
  }
  const dx = +held.has('d') - +held.has('a');
  const dy = +held.has('s') - +held.has('w');
  const manual = touch.move.x || touch.move.y
    ? stickVector(touch.move.x, touch.move.y, renderer.groundY)
    : keyboardMove(dx, dy, renderer.groundY, firing && (dx || dy)
      ? shot.angle ?? angle(match.me, match.autoAim(match.me)) : undefined);
  if (manual.x || manual.y || room?.rejoining) clickMove.clear();
  else if (clickMove.pressed) {
    if (mouse && fieldActive()) clickMove.follow(match, renderer.position(mouse.x, mouse.y), mouse, now);
    else clickMove.clear();
  }
  const stick = clickMove.target ? clickMove.direction(match, now) : manual;
  const input: Input = {
    mx: stick.x,
    my: stick.y,
    sprint: canPractice('shift') && (held.has('shift') || touch.move.sprint),
    keys: queue,
    casts,
    interact: held.has('f') || touch.interacting,
    attack: firing && !single,
    heading: firing && !single ? shot.angle : undefined,
    aim: firing ? null : aim,
  };
  if(match instanceof Dispatch && !clock && !match.pauseRound && !room?.spectator) postInput(input,match);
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
    clock = hasShop(match.mode) ? match.shoppingStep(clock, elapsed * speed, input, {}) : Math.max(0, clock - dt);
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
      if (roundMode(match.mode) && round !== match.round) {
        clock = guide ? 0 : shoppingSeconds;
        clearInput();
        break;
      }
    }
  }
  if (!clock) dismissLineup();
  if (practiceBefore) tutorialPractice?.track(match, input, practiceBefore, practiceKeys, renderer.touch, renderer.groundY);
  touch.sync();
  if (roundMode(match.mode)) {
    const task = match.bombAction(match.me);
    $('#interact').hidden = !task;
    if (task)
      $('#interact').textContent = task.name + '\n' + (task.duration - match.me.action).toFixed(1) + 's';
  }
  updateCityHud(match, !!room?.spectator, clock, keyLabel('f'), enqueueCity);
  refreshShop();
  if (match instanceof Dispatch) updatePost(match, clock);
  refreshStory();
  if (match.caseFile) refreshCase();
  if (match.freight) refreshFreight(match);
  const sight = !room?.spectator && !match.me.dead && canPractice('attack') && synchronized
    ? attackSight.update(now, match.me.attack, shot.angle, shot.manual, gesture.held || held.has('c'))
    : undefined;
  if (match.rank) return finish();
  renderer.destination = match.me.dead ? undefined : clickMove.target;
  renderer.firing = firing;
  renderer.draw(match, aim, clock, !match.me.dead && preview.key ? 'qer123'.indexOf(preview.key) : -1, sight);
  updateSpectator(match, renderer.viewer, !!room?.spectator, enabled, players, keyLabel('arrowright'));
  tutorialPractice?.spotlight(renderer, match);
  guidePanel?.draw(match, renderer, guide, clock);
}
function boot() {
  bindCollection(() => gameProfiles.accountName(), command => gameProfiles.collection(command),
    () => gameProfiles.storefront());
  window.addEventListener('loadout-change',refreshDraft);
  window.addEventListener('loadout-change',()=>{if(!match)choose(selected,difficulty,true)});
  window.addEventListener("wear-power",event=>choose((event as CustomEvent<number>).detail,difficulty,true));
  const refresh = () => choose(selected, difficulty, true);
  window.addEventListener('card-access', () => {
    refresh();
    if (!gameProfiles.loggedIn() && modal.open && modal.querySelector('#notificationPane, #dailyNotice, #feedbackPane, #festival')) {
      if (match) resume();
      else back();
    }
  });
  window.addEventListener('cards-updated', refresh);
  const syncLobby = () => { if (!match && !room) void syncCards(); };
  document.addEventListener('visibilitychange', syncLobby);
  window.addEventListener('online', syncLobby);
  window.setInterval(syncLobby, 120000);

  gameProfiles.update();
  const startNotices = installBulletinGate({
    menu: modal,
    reader: () => gameProfiles.noticeReader(),
    idle: () => state === 'lobby' && navigation.atHome && !room && !navigation.connected &&
      !document.querySelector('dialog[open]:not(#priorityNotice, #importantNotice)'),
    details: showNotifications,
    interrupt() {
      clearInput();
      mouse = null;
      if (!room) lastTick = performance.now();
      else if (state === 'battle' && !room.spectator && !room.rejoining) room.server.input(stop, performance.now());
    },
    battleHint: () => !match || state === 'end' ? '' : room ? '联机对局仍在进行' : '对局已暂停',
    refreshMenu() {
      if (modal.open) modal.querySelector('#notificationPane')?.dispatchEvent(new Event('publications'));
    },
  });

  bindInspect(moves, slot => {
    const fighter = match?.fighters[slot];
    if (!fighter || state !== 'battle') return;
    const name = $('#liveRows').querySelector('[data-slot="' + slot + '"] td')?.textContent;
    return { name: name || 'P' + (slot + 1), power: fighter.p, mute: speakerControl(slot) };
  });
  bindChat();
  initPresence();
  installOrientationGuide();
  $('#bootStatus')?.remove();
  $('#lobby').hidden = false;
  installTheme(() => {
    if (match && !match.rank && !$('#game').hidden) {
      renderer.draw(match, aimPoint(), clock, preview.key ? 'qer123'.indexOf(preview.key) : -1);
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
  installPost(() => match instanceof Dispatch && state === 'battle' && !room?.spectator && $('#store').hidden && !display.black);
  if (postal) {
    lobby.setAttribute('aria-busy', 'false');
    return;
  }
  lobby.setAttribute('aria-busy', 'true');
  watchPage(() => {
    if (display.black || alertActive() || document.querySelector('dialog[open]:not(#modal, #pageUpdate)')) return 'busy';
    if (state === 'end' && modal.open && !modal.querySelector('.finalCut, .victorySeal')) return 'result';
    return state === 'lobby' && !room && !modal.open && !navigation.connected && navigation.atHome &&
      lobby.getAttribute('aria-busy') !== 'true' ? 'home' : 'busy';
  });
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
    afterPriority(() => {
      if (untouched && state === 'lobby' && !modal.open && navigation.atHome) showPopupNotice();
    });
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
