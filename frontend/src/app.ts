import { arenas } from '../../shared/maps.ts';
import { UDON } from '../../shared/doubles.ts';
import { POWERS, LEVELS, skillNotes, schoolGuide, UPGRADES } from '../../shared/powers.ts';
import { baseHealth, Battle, shoppingSeconds, offset } from '../../shared/battle.ts';
import { editor } from './card-editor.ts';
import { players, fillCanvas, syncCards } from './portraits.ts';
import { mapPreview, View, timeText, LIME, TEAM_COLORS, WHITE } from './draw.ts';
import {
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
  launchRoom,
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
  canBuy,
  gearLimit,
  gearPrice,
} from '../../shared/tactics.ts';
import { setupFreight, refreshFreight, freightSummary, freightStats } from './freight-ui.ts';
import { factions } from '../../shared/freight.ts';
import { setupCase, finishCase, refreshCase } from './case-ui.ts';
import { gameProfiles } from './accounts.ts';
import { presenceMenu, enablePresence, disablePresence } from './presence-ui.ts';
import { preferences } from './lobby.ts';
import { watch } from 'vue';
import { readReturn } from './network.ts';
import type { Point } from '../../shared/battle.ts';
import type { Config, Input } from '../../shared/protocol.ts';
type Elements = {
  '#storyHud': HTMLDetailsElement;
  '[data-action=launch]': HTMLButtonElement;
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
  '#minimum': HTMLSelectElement;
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
const pref = <T extends string | number>(k: string, d: T): string | T => {
  try {
    return localStorage.getItem('lx.' + k) ?? d;
  } catch {
    return d;
  }
};
const save = (k: string, v: string | number | boolean) => {
  try {
    localStorage.setItem('lx.' + k, String(v));
  } catch {}
};
let selected = +pref('power', 0) || 0,
  difficulty = +pref('level', 1),
  sound = pref('sound', '1') === '1',
  audio: AudioContext | undefined;
const keyActions: Record<string, string> = {
  w: '向上',
  a: '向左',
  s: '向下',
  d: '向右',
  j: '普攻',
  shift: '冲刺',
  ' ': '闪避',
  q: '技能一',
  e: '技能二',
  r: '大招',
  t: '觉醒',
  f: '互动 / 安放 / 拆除',
  g: '交接 / 揽客 / 丢包',
  b: '装备商店',
  1: '阵营技 / 烟雾弹',
  2: '扫描 / 闪光弹',
  3: '交易 / 燃烧弹',
};
const keyOrder = ['w', 'a', 's', 'd', 'j', 'shift', ' ', 'q', 'e', 'r', 't', 'f', 'g', 'b', '1', '2', '3'];
const defaultBindings = () => Object.fromEntries(keyOrder.map((k) => [k, k]));
const keySymbols: Record<string, string> = {
  ' ': '空格',
  shift: 'Shift',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
};
const allowedBinding = (k: string) =>
  typeof k === 'string' && (/^[a-z0-9]$/.test(k) || Object.prototype.hasOwnProperty.call(keySymbols, k));
let bindings = defaultBindings(),
  recording: string | null = null;
try {
  const saved = JSON.parse(pref('bindings', 'null'));
  const keys = keyOrder.map((k) => saved?.[k]);
  if (keys.every(allowedBinding) && new Set(keys).size === keyOrder.length)
    bindings = Object.fromEntries(keyOrder.map((k) => [k, saved[k]]));
} catch {}
const keyLabel = (k: string) => keySymbols[bindings[k]] || bindings[k].toUpperCase();
const keyGroup = (keys: string) => Array.from(keys, keyLabel).join(' ');
function bindingsMenu() {
  state = 'bindings';
  recording = null;
  show(
    '自定义键位',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<p>点击动作后按新键。重复的键会交换，鼠标左键始终可以普攻。</p><div class="bindingGrid">' +
      keyOrder.map((k, i) => '<button data-bind="' + i + '">' + keyActions[k] + '<kbd></kbd></button>').join('') +
      '</div><p role="status" id="keyNote"></p><div class="keyOptions">' +
      button('resetKeys', '恢复默认', 'secondary') +
      button('back', '完成') +
      '</div>',
  );
  renderBindings();
}
function renderBindings(message = '更改自动保存在本机') {
  modal.querySelectorAll<HTMLButtonElement>('[data-bind]').forEach((b) => {
    const k = keyOrder[Number(b.dataset.bind)];
    b.setAttribute('aria-pressed', String(recording === k));
    b.querySelector('kbd')!.textContent = recording === k ? '按键…' : keyLabel(k);
  });
  $('#keyNote').textContent = message;
}
function applyKeys() {
  save('bindings', JSON.stringify(bindings));
  recording = null;
  choose(selected, difficulty);
  renderBindings();
}
function recordKey(e: KeyboardEvent) {
  if (recording === null) return;
  e.preventDefault();
  if (e.repeat) return;
  if (e.key === 'Escape') {
    recording = null;
    renderBindings();
    return;
  }
  const next = physicalKey(e);
  if (!allowedBinding(next) || e.altKey || e.ctrlKey || e.metaKey)
    return renderBindings('请选择字母、数字、方向键、空格或 Shift');
  const other = keyOrder.find((k) => bindings[k] === next);
  if (other) bindings[other] = bindings[recording];
  bindings[recording] = next;
  applyKeys();
}

const savedMap = Number(pref('map', -1));
let chosenMap = Number.isInteger(savedMap) && arenas[savedMap] ? savedMap : -1;
const mapLabel = () =>
  chosenMap < 0 || (format !== 'freight' && arenas[chosenMap]?.freightOnly)
    ? '随机地图'
    : arenas[chosenMap]?.name || '随机地图';
const resolveMap = () => {
  const choices = arenas.map((_, i) => i).filter((i) => format === 'freight' || !arenas[i].freightOnly);
  return chosenMap < 0 || !choices.includes(chosenMap)
    ? choices[Math.floor(Math.random() * choices.length)]
    : chosenMap;
};
let format = preferences.mode,
  size = preferences.size;
function setClock(value: number) {
  clock = value;
}
function setState(value: string) {
  state = value;
}
function clearMatch() {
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
function showHealth() {
  const info = $('#detail h3 small');
  if (info) info.textContent = POWERS[selected].type + ' · ' + baseHealth(selected, format) + ' HP';
}
function selectFormat() {
  $('#mapPick').textContent = mapLabel() + ' ▾';
  showHealth();
  save('format', format);
  if (format === 'freight') save('firstSide', preferences.firstSide);
  else save(format === 'spy' ? 'spySize' : 'size', size);
}
selectFormat();
let state = 'lobby',
  match: Battle | null = null,
  renderer: View,
  touchDevice = false;
function beep(kind: string) {
  if (!sound) return;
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
let monochrome = pref('monochrome', '0') === '1';
function ensureMonoWorkspace() {
  const lobby = $('#lobby'), game = $('#game'), body = document.body;
  if (!lobby || !game) return;
  let shell = $('#monoShell');
  if (!shell) {
    shell = document.createElement('div');
    shell.id = 'monoShell';
    shell.innerHTML =
      '<header id="monoTopbar"><strong>灵犀宇宙 / 工作台主题</strong><span id="monoMode">大厅</span><span class="monoTag">GAME WORKSPACE</span></header>' +
      '<aside id="monoLeft"><div class="monoPanelTitle">工作区</div><div class="monoSection"><small>当前项目</small><b>灵犀竞技场</b><span>实时对局工作区</span></div><div class="monoSection"><small>当前模式</small><b id="monoModeSide">大厅</b></div><div class="monoSection"><small>当前地图</small><b id="monoMap">随机地图</b></div><div class="monoSection"><small>当前角色</small><b id="monoRole">未选择</b></div><div class="monoNote">当前窗口展示灵犀竞技场的真实游戏界面。</div></aside>' +
      '<section id="monoEditor"><div id="monoEditorTabs"><span class="active">battle.view</span><span>map.layout</span><span>runtime.log</span><b>● LIVE</b></div><div id="monoEditorBody"><aside id="monoGutter">001<br>002<br>003<br>004<br>005<br>006<br>007<br>008<br>009<br>010<br>011<br>012<br>013<br>014<br>015<br>016</aside><div id="monoCanvasSlot"></div></div><div id="monoEditorStatus"><span>VIEWPORT</span><span>原生游戏界面 · 灰阶显示</span><span>实时</span></div></section>' +
      '<aside id="monoRight"><div class="monoPanelTitle">运行状态</div><div class="monoStat"><small>生命值</small><b id="monoHp">—</b></div><div class="monoStat"><small>能量</small><b id="monoEnergy">—</b></div><div class="monoStat"><small>击败</small><b id="monoKills">—</b></div><div class="monoStat"><small>存活时间</small><b id="monoTime">—</b></div><div class="monoNote">数据来自当前对局；大厅中显示待开始状态。</div></aside>' +
      '<footer id="monoFooter"><span>灵犀工作台</span><span id="monoStatus">本地界面主题 · 就绪</span><span>ESC / 暂停菜单</span></footer>';
    body.insertBefore(shell, lobby);
    const editorSlot = shell.querySelector<HTMLElement>('#monoCanvasSlot')!;
    editorSlot.append(lobby, game);
  } else {
    const editorSlot = shell.querySelector<HTMLElement>('#monoCanvasSlot');
    if (editorSlot && lobby.parentElement !== editorSlot) editorSlot.append(lobby, game);
  }
}
function refreshMonoWorkspace() {
  if (!monochrome) return;
  ensureMonoWorkspace();
  const modeNames: Record<string, string> = { solo: '个人乱斗', tower: '推塔', bomb: '爆破', spy: '卧底', freight: '亡命快递' };
  const mode = match?.mode || format;
  const modeText = modeNames[mode] || '大厅';
  const mapText = match ? arenas[match.map]?.name || '未知地图' : chosenMap >= 0 ? arenas[chosenMap]?.name || '随机地图' : '随机地图';
  const roleText = match ? abilityLabel(match.me.p) : displayName(selected);
  const set = (id: string, value: string) => { const el = document.getElementById(id); if (el && el.textContent !== value) el.textContent = value; };
  set('monoMode', modeText);
  set('monoModeSide', modeText);
  set('monoMap', mapText);
  set('monoRole', roleText);
  set('monoHp', match ? Math.max(0, Math.ceil(match.me.hp)) + ' / ' + match.me.max : '—');
  set('monoEnergy', match ? Math.round(match.me.energy) + ' / 100' : '—');
  set('monoKills', match ? String(match.me.kills) : '—');
  set('monoTime', match ? timeText(match.me.eliminatedAt ?? match.time) : '—');
  set('monoStatus', match ? (state === 'paused' ? '对局已暂停' : match.me.dead ? '已淘汰' : '对局运行中') : '本地界面主题 · 就绪');
}
function applyMonochrome() {
  document.documentElement.classList.toggle('monochrome', monochrome);
  document.querySelectorAll<HTMLElement>('[data-action=monochrome]').forEach((button) => {
    button.textContent = monochrome ? '工作台：开' : '工作台主题';
    button.title = monochrome ? '关闭工作台主题' : '开启工作台主题';
    button.setAttribute('aria-pressed', String(monochrome));
  });
  if (monochrome) {
    ensureMonoWorkspace();
    requestAnimationFrame(() => refreshMonoWorkspace());
  } else {
    const shell = $('#monoShell'), lobby = $('#lobby'), game = $('#game'), modal = $('#modal');
    if (shell && lobby && game) {
      const canvasSlot = $('#monoCanvasSlot');
      if (canvasSlot) canvasSlot.append();
      document.body.insertBefore(lobby, shell);
      document.body.insertBefore(game, modal || null);
      shell.remove();
    }
  }
}

if (monochrome) requestAnimationFrame(() => applyMonochrome());
function showSound() {
  document.querySelectorAll<HTMLElement>('[data-action=sound]').forEach((b) => {
    b.innerHTML = icon(sound ? 'sound' : 'mute');
    b.title = sound ? '关闭音效' : '开启音效';
    b.setAttribute('aria-pressed', String(sound));
  });
}
let storyMode = pref('roster', 'cards') === 'cards';
function cardFor(p: number) {
  return storyMode ? players.find((a) => a.p === p) : null;
}
function selection() {
  const saved = Number(pref(storyMode ? 'card' : 'power', 0));
  return (storyMode ? cardFor(saved) : saved >= 0 && saved < 18) ? saved : 0;
}
function roster(extra: boolean) {
  const grid = $('#powers');
  grid.classList.toggle('extra', !storyMode && extra);
  $('#lobby').classList.toggle('characterMode', storyMode);
  $('#modeBtn').textContent = storyMode ? '自由模式' : '角色模式';
  $('#pickTitle').textContent = storyMode ? '选择出战角色' : '选择超能力';
  const change = $('#changePage');
  change.hidden = storyMode && !gameProfiles.canEdit();
  change.dataset.action = storyMode && gameProfiles.canEdit() ? 'edit' : 'roster';
  change.innerHTML = storyMode ? (gameProfiles.canEdit() ? '编辑角色' : '') : (extra ? '返回第一页' : '更多能力') + icon('arrow');
  grid.textContent = '';
  if (storyMode) {
    for (const card of players) {
      const btn = document.createElement('button');
      btn.dataset.power = String(card.p);
      btn.className = 'power portrait';
      btn.style.setProperty('--tint', card.color);
      btn.title = [card.alias, card.ability, card.role].filter(Boolean).join(' · ');
      const img = document.createElement('canvas');
      img.width = 360;
      img.height = 315;
      fillCanvas(img, card, true);
      const caption = document.createElement('span');
      caption.textContent = card.alias || card.ability;
      btn.append(img, caption);
      grid.append(btn);
    }
  } else {
    grid.innerHTML = POWERS.slice(0, 18)
      .map((p, i) =>
        i >= 8 === extra
          ? '<button class="power" data-power="' +
            i +
            '" style="--tint:' +
            p.color +
            '">' +
            icon('p' + i) +
            p.name +
            '</button>'
          : '',
      )
      .join('');
  }
}
function choose(p: number, l: number, refresh = false) {
  selected = (storyMode ? cardFor(p) : p < 18 && POWERS[p]) ? p : 0;
  const hero = cardFor(selected);
  difficulty = LEVELS[l] ? l : 1;
  save(storyMode ? 'card' : 'power', selected);
  save('level', difficulty);
  const power = POWERS[selected];
  document.documentElement.style.setProperty('--accent', hero?.color || power.color);
  if (refresh || !document.querySelector('[data-power="' + selected + '"]')) roster(selected >= 8);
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
  }
  if (hero) {
    const label = hero.alias || hero.ability;
    $('#profileIndex').textContent =
      'NO. ' + String(hero.index + 1).padStart(2, '0') + '    /    ' + (hero.alias ? hero.role : '超能力');
    $('#callSign').textContent = label;
    $('#callSign').classList.toggle('long', label.length > 4);
    $('#signature').textContent = hero.alias ? hero.ability : hero.role;
  }
  $('#detail').innerHTML =
    '<h3><span></span><small></small><button id="guideBtn" data-action="moves">技能详解 ↗</button></h3><div class="skills">' +
    power.skills
      .map(
        ([name, desc, cost, cd], i) =>
          '<div title="' +
          skillNotes[selected][i] +
          ' 消耗 ' +
          cost +
          ' 体力，冷却 ' +
          cd +
          ' 秒"><kbd>' +
          keyLabel('qer'[i]) +
          '</kbd>' +
          name +
          '<small>' +
          desc +
          '</small></div>',
      )
      .join('') +
    '</div>';
  $('#detail h3 span').textContent = hero ? hero.ability : power.title;
  showHealth();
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
let casts: Input['casts'] = {},
  previewKey = '',
  fingerAim: (Point & { id: number; startX: number; startY: number }) | null = null;
let queue: string[] = [],
  mouse: Point | null = null,
  stick: Point & { id: number | null } = { x: 0, y: 0, id: null },
  shooting = false,
  clock = 0,
  lastTick = 0;
function clearInput() {
  $('#liveBoard').hidden = true;
  held.clear();
  previewKey = '';
  fingerAim = null;
  casts = {};
  queue = [];
  shooting = false;
  stick = { x: 0, y: 0, id: null };
  $('#stick i').style.transform = '';
}
const button = (action: string, txt: string, css = 'primary') =>
  '<button class="' + css + '" data-action="' + action + '">' + txt + '</button>';
const betaGroup = '1141011120';
function groupInvite() {
  return (
    '<div class="groupInvite"><div><span>内测 QQ 群</span><strong>' +
    betaGroup +
    '</strong></div><button type="button" data-action="copyGroup" aria-live="polite">复制群号</button></div>'
  );
}
function showBulletin(page?: number) {
  state = 'help';
  const pages = [
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 1</div><div class="betaTitle">欢迎加入<br>内测群！</div></div>' +
      groupInvite() +
      '<p>点击「注册账号」即可自行注册。<br>使用联网版本时可查看个人战绩。</p>' +
      '<div class="betaActions">' +
      button('register', '注册账号', 'betaRegister') +
      button('tutorial0', '新手教程', 'secondary') +
      button('back', '进入游戏' + icon('arrow'), 'primary') +
      '</div></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 2</div><div class="betaTitle">联机对战<br>断线可重连</div></div>' +
      '<p>房主负责选图和开战。开战后即使房主离开，其他人也能继续对战。</p>' +
      '<p>临时断网时请保留页面，游戏会尝试重连。掉线席位保留 3 分钟，期间由 AI 暂时接管。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 3</div><div class="betaTitle">查看<br>在线人数</div></div>' +
      '<p><strong>在大厅点「在线人数」可开启或关闭在线状态。</strong></p>' +
      '<p>开启后可以看到有多少玩家也开启了在线状态。其他玩家看不到你的昵称。</p>' +
      '<p>邀请好友不需要开启在线状态。创建联机房间后，点「复制邀请」把链接发给好友即可。</p>' +
      '<p>祝大家游戏愉快，记得和朋友一起开黑！</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 4</div><div class="betaTitle">主线任务<br>探索八张地图</div></div>' +
      '<p><strong>个人乱斗、爆破、推塔都新增了主线任务！</strong></p>' +
      '<p>八张地图各有一段故事，每局你都有三项个人任务。打开「剧情任务」查看目标，先去地图上标着青色菱形的联络站吧。</p>' +
      '<p>每完成一项任务，就会自动获得经验、金币和生命回复。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 5</div><div class="betaTitle">卧底模式<br>绝密快递</div></div>' +
      '<p><strong>八张地图，5–10 人。你身边的护送者，也可能刚刚调换了包裹。</strong></p>' +
      '<p>送件匿名。快递员要在 12 分钟内送够真件或淘汰全部卧底。卧底靠送够假件、人数追平或拖到超时获胜。目标分数见场上计分牌。</p>' +
      '<p>在大厅选择「卧底」，可单人练习或邀请好友。按住 ' +
      keyLabel('f') +
      ' 取件、验货和救援，到中央站开会投票。别忘了，倒地后只有 15 秒可以获救！</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　公告 6</div><div class="betaTitle">亡命快递<br>双线争夺</div></div>' +
      '<p><strong>4 名快递员、4 名盗贼、2 名灰色超市店员。大厅选择「亡命快递」即可挑选阵营练习。</strong></p>' +
      '<p>快递员沿箭头送货，盗贼从背后贴近，停火并长按 ' + keyLabel('f') + ' 偷盗。谁先送达或销赃 5 件，谁就赢。</p>' +
      '<p>店员靠交易或采样集齐 3 份货样，守住运输车 30 秒就能撤离。想抄近路？先看看超市还差几份货样。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　12 月 20 日公告</div><div class="betaTitle">联机服务<br>正在调试</div></div>' +
      '<p>联机服务暂不稳定，匹配或加入房间可能失败。预计今晚修复，感谢大家的耐心等待！</p>' +
      '<p><strong>联机对战现已要求注册并登录游戏账号。</strong>游客目前仍可单机练习，后续也将限制其他功能的使用，请务必尽快注册并保存好找回码。</p>' +
      (gameProfiles.loggedIn() ? '' : '<div class="betaActions">' + button('register', '注册账号', 'betaRegister') + button('signIn', '已有账号，登录') + '</div>') +
      '</div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　网络方案说明</div><div class="betaTitle">服务器与<br>直连切换</div></div>' +
      '<p>我们正在准备的联机方案将依赖一台服务器来协调玩家连接。若服务器关机或暂时不可用，游戏会自动尝试切换为玩家直连模式。</p>' +
      '<p>切换期间或直连游玩时，可能出现连接不稳定、匹配失败、同步延迟或部分玩法体验下降等情况。给大家带来的不便，敬请谅解。</p>' +
      '<p>我们会在后续持续改善切换机制与联机稳定性，尽量减少服务器异常对游戏的影响。</p></div>',
  ];
  const last = pages.length - 1;
  page = Math.max(0, Math.min(last, page ?? last));
  const prev = page > 0 ? button('bulletin' + (page - 1), '上一则', 'secondary') : '<span></span>';
  const next =
    page < last ? button('bulletin' + (page + 1), '下一则公告 →') : button('back', '进入游戏' + icon('arrow'));
  show(
    '灵犀宇宙公告 · ' + (page + 1) + '/' + pages.length,
    '<div class="betaPages">' +
      pages[page] +
      '<div class="betaActions">' +
      prev +
      next +
      '</div></div>' +
      button('back', icon('cross') + '<span class="sr">关闭公告</span>', 'close'),
  );
}
function showTutorial(page = 0) {
  state = 'help';
  const maps = arenas.map((a, i) =>
    '<article class="tutorialMapCard"><canvas data-tutorial-map="' + i + '" width="180" height="180"></canvas><strong>' +
    a.name + '</strong><small>' + a.detail + '</small></article>',
  ).join('');
  const pages = [
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　新手训练营 01</div><div class="betaTitle">先认识<br>你的战场</div></div>' +
      '<p>教学直接使用游戏内置地图、角色和操作配置。建议第一次先选择「个人乱斗」，难度选「入门」或「新手」，再点击「开始对战」。单人练习不需要注册，也不必等待其他玩家。</p>' +
      '<div class="tutorialPreview"><canvas id="tutorialHero" width="220" height="220"></canvas><canvas data-tutorial-map="' + (chosenMap < 0 ? 0 : chosenMap) + '" width="320" height="320"></canvas></div>' +
      '<p>左侧是你当前选择的角色，右侧是游戏中的真实地图预览。进入实战后，中央是战场，右上角小地图帮助你判断自己、敌人和安全区的位置。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　新手训练营 02</div><div class="betaTitle">移动、瞄准<br>与普通攻击</div></div>' +
      '<p><strong>移动：</strong> ' + keyLabel('w') + ' 向上，' + keyLabel('a') + ' 向左，' + keyLabel('s') + ' 向下，' + keyLabel('d') + ' 向右。可以同时按两个方向键斜向移动。</p>' +
      '<p><strong>瞄准：</strong>移动鼠标改变瞄准方向；手机玩家使用右侧瞄准区域。</p>' +
      '<p><strong>普通攻击：</strong>按住鼠标左键或 ' + keyLabel('j') + ' 连续攻击。练习时先移动，再对准目标持续攻击，熟悉边走边打。</p>' +
      '<div class="tutorialKeyRow"><kbd>' + keyGroup('wasd') + '</kbd><span>移动</span><kbd>鼠标</kbd><span>瞄准</span><kbd>' + keyLabel('j') + '</kbd><span>普攻</span></div></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　新手训练营 03</div><div class="betaTitle">技能要领<br>按住瞄准，松开施放</div></div>' +
      '<p><strong>' + keyLabel('q') + ' · 技能一：</strong>按住查看技能范围，移动鼠标调整落点，松开施放。</p>' +
      '<p><strong>' + keyLabel('e') + ' · 技能二：</strong>同样按住瞄准，松开施放。注意技能的范围、体力消耗和冷却。</p>' +
      '<p><strong>' + keyLabel('r') + ' · 大招：</strong>按住查看范围并瞄准，松开施放。大招需要蓄力，受到强控制可能被打断。</p>' +
      '<p><strong>记住：</strong>' + keyGroup('qer') + ' 不是点一下就结束，而是「按住预览 → 调整方向 → 松开释放」。每个角色的技能效果不同，可以点击大厅技能栏旁的「技能详解」查看当前角色说明。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　新手训练营 04</div><div class="betaTitle">生存、闪避<br>与战场资源</div></div>' +
      '<p><strong>' + keyLabel('shift') + ' · 冲刺：</strong>移动时按住冲刺，加快移动速度，但会消耗体力。</p>' +
      '<p><strong>' + keyLabel(' ') + ' · 闪避：</strong>快速改变位置，躲避敌方攻击。原地闪避时朝瞄准方向移动。</p>' +
      '<p><strong>' + keyLabel('t') + ' · 觉醒：</strong>能量充满后使用，重置技能冷却并获得短暂强化。</p>' +
      '<p><strong>补给：</strong>打破箱子获取补给；绿色十字恢复生命，蓝色闪电补充体力和觉醒能量。留意安全区提示，及时回到圈内。</p>' +
      '<p>练习目标：冲刺接近目标、闪避离开危险区域，收集补给，再等待能量充满使用觉醒。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　新手训练营 05</div><div class="betaTitle">其他常用键<br>与模式交互</div></div>' +
      '<p><strong>' + keyLabel('f') + ' · 互动：</strong>根据模式执行安放/拆除装置、取件、验货、救援、送货、偷盗等操作；需要靠近对应目标，部分交互必须按住。</p>' +
      '<p><strong>' + keyLabel('g') + ' · 辅助交互：</strong>根据模式用于丢下炸药包、交接或开摊等操作。</p>' +
      '<p><strong>' + keyLabel('b') + ' · 装备商店：</strong>在团队玩法中打开或关闭装备商店。</p>' +
      '<p><strong>' + keyGroup('123') + '：</strong>爆破模式使用投掷道具；个人乱斗进化时用于选择升级。<strong>Tab：</strong>按住查看本局战绩。<strong>Esc：</strong>取消瞄准或打开菜单。</p>' +
      '<p>不同模式的交互规则不同，屏幕上的提示和操作说明会告诉你当前可以做什么。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　新手训练营 06</div><div class="betaTitle">认识你的<br>八张地图</div></div>' +
      '<p>下面全部来自游戏内置地图数据，由游戏自己的地图绘制程序生成，不是外部示意图。选择地图时可以查看地图名称与介绍。</p>' +
      '<div class="tutorialMapGrid">' + maps + '</div>' +
      '<p>个人乱斗：活到最后。爆破：进攻方安放装置，防守方拆除。推塔：配合兵线摧毁防御塔和水晶。卧底：辨别真假包裹并完成目标。亡命快递：不同阵营争夺货物与撤离。</p></div>',
    '<div class="betaNotice"><div class="betaHero"><div class="betaTag">灵犀宇宙　/　新手训练营 07</div><div class="betaTitle">准备好<br>和朋友开黑了吗？</div></div>' +
      '<p><strong>联机：</strong>注册并登录游戏账号后，点击「联机房间」创建房间，把房间码或邀请链接发给朋友；也可以使用「快速匹配」。</p>' +
      '<p><strong>断线：</strong>临时断网时先保留游戏页面，游戏会尝试重连；席位保留期间 AI 会暂时接管。</p>' +
      '<p><strong>手机：</strong>建议横屏。左侧摇杆移动，右侧按键攻击、闪避、觉醒和施法。轻点技能键自动选敌，按住并拖动瞄准，松手施放。</p>' +
      '<p>电脑玩家可以在大厅「键位」中自定义按键。本教程会跟随当前键位设置更新。随时可以回到大厅重新打开新手教程或顶部的「操作说明」。祝你玩得开心！</p>' +
      button('tutorialPracticeStart', '进入实地操作训练', 'primary') + '</div>',
  ];
  page = Math.max(0, Math.min(pages.length - 1, page));
  const prev = page > 0 ? button('tutorial' + (page - 1), '上一课', 'secondary') : '<span></span>';
  const next = page < pages.length - 1 ? button('tutorial' + (page + 1), '下一课') : button('back', '完成教程');
  show(
    '新手教程 · ' + (page + 1) + '/' + pages.length,
    '<div class="betaPages">' + pages[page] + '<div class="betaActions">' + prev + next + '</div></div>' +
      button('back', icon('cross') + '<span class="sr">关闭教程</span>', 'close'),
  );
  const hero = modal.querySelector<HTMLCanvasElement>('#tutorialHero');
  if (hero) fillCanvas(hero, cardFor(selected) || players[selected % players.length]);
  modal.querySelectorAll<HTMLCanvasElement>('[data-tutorial-map]').forEach((tile) => {
    const id = Number(tile.dataset.tutorialMap);
    if (arenas[id]) mapPreview(tile, id, format);
  });
}
async function copyGroup(btn: HTMLElement) {
  try {
    await navigator.clipboard.writeText(betaGroup);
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
  clearInput();
  modal.innerHTML = '<h2 id="menuTitle">' + title + '</h2>' + html;
  modal.classList.toggle('bulletin', !!modal.querySelector('.betaNotice'));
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
function moveGuide() {
  state = 'help';
  show(
    '技能详解',
    button('back', icon('cross'), 'close') +
      '<p>' +
      displayName(selected) +
      ' · ' +
      (cardFor(selected)?.role || POWERS[selected].type) +
      ' · ' +
      baseHealth(selected, format) +
      ' HP</p>' +
      moves(selected) +
      '<p>以上为基础数值。大招蓄力 0.55 秒，强控可以打断。装备和状态会改变实际效果。</p>' +
      button('back', '返回选人', 'secondary'),
  );
}
function suggestionMenu() {
  state = 'help';
  if (!gameProfiles.loggedIn()) {
    show(
      '玩家建议',
      button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
        '<p>提交建议需要先登录游戏账号，以便我们减少重复和恶意提交。</p>' +
        button('signIn', '登录 / 注册账号') +
        button('back', '稍后再说', 'secondary'),
    );
    return;
  }
  const modeNames: Record<string, string> = {
    solo: '个人乱斗', tower: '推塔', bomb: '爆破', spy: '卧底', freight: '亡命快递',
  };
  const mode = match?.mode || format;
  const map = match ? arenas[match.map] : arenas[resolveMap()];
  const context = modeNames[mode] + ' · ' + map.name + (match?.online ? ' · 联机' : '');
  show(
    '玩家建议',
    button('back', icon('cross') + '<span class="sr">关闭</span>', 'close') +
      '<p>告诉我们你希望灵犀竞技场如何改进。提交后会进入开发者建议箱。</p>' +
      '<form id="suggestionForm" class="suggestionForm">' +
      '<label for="suggestionCategory">建议类型</label><select id="suggestionCategory" required>' +
      '<option>玩法建议</option><option>平衡性</option><option>Bug 反馈</option><option>其他</option></select>' +
      '<label for="suggestionTitle">标题</label><input id="suggestionTitle" maxlength="60" minlength="2" required placeholder="用一句话概括你的建议">' +
      '<label for="suggestionContent">详细说明</label><textarea id="suggestionContent" maxlength="1200" minlength="5" required rows="6" placeholder="尽量描述具体场景、复现步骤或你期待的改动。请勿填写密码等隐私信息。"></textarea>' +
      '<p class="suggestionContext">自动附带当前环境：' + context + '</p>' +
      '<p id="suggestionStatus" role="status"></p><button class="primary" type="submit">提交建议</button></form>',
  );
  const form = $('#suggestionForm') as HTMLFormElement;
  const status = $('#suggestionStatus');
  form.onsubmit = async (event) => {
    event.preventDefault();
    const submit = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
    if (submit.disabled) return;
    const category = ($('#suggestionCategory') as HTMLSelectElement).value;
    const title = ($('#suggestionTitle') as HTMLInputElement).value.trim();
    const content = ($('#suggestionContent') as HTMLTextAreaElement).value.trim();
    if (title.length < 2 || content.length < 5) {
      status.textContent = '请填写标题和至少 5 个字的详细说明。';
      return;
    }
    submit.disabled = true;
    status.textContent = '正在提交…';
    try {
      const result = await gameProfiles.submitSuggestion({ category, title, content, mode, arena: match?.map ?? arenas.indexOf(map) });
      if (!form.isConnected) return;
      status.textContent = '提交成功！建议编号 #' + result.id + '，感谢你的反馈。';
      ($('#suggestionTitle') as HTMLInputElement).value = '';
      ($('#suggestionContent') as HTMLTextAreaElement).value = '';
    } catch (error) {
      if (form.isConnected) status.textContent = error instanceof Error ? error.message : '提交失败，请稍后重试。';
    } finally {
      if (form.isConnected) submit.disabled = false;
    }
  };
}
function mapMenu() {
  state = 'help';
  const rule = {
    freight: '亡命快递 · 双线取件，北线和南线各有独立签收站，黑市与撤离点在中部。',
    spy: '绝密快递 · 金色取件，中央验货，青色签收',
    solo: '8 人乱斗 · 躲开风暴，争夺中心补给',
    bomb: '抢 8 · 7 比 7 后加赛，领先 2 局获胜',
    tower: '上中下三路 · 打穿任一路的两座塔，摧毁核心',
  };
  const available = arenas.map((a, id) => ({ ...a, id })).filter((a) => format === 'freight' || !a.freightOnly);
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
  if (format === 'spy')
    note.textContent = '每张地图都有六处收发点。中央监控区可验货或召开会议，卧底可调包、伪造线索或切断电力。';
  if (format === 'freight') note.textContent = '快递员送件，盗贼从持件人身上偷货后销赃，灰色超市通过交易或采样启动撤离。椎罗地宫为亡命快递专属特殊地图，拥有多环回廊、密室、断墙与多条绕行路线。';
  const guide = note.textContent;
  for (const btn of modal.querySelectorAll<HTMLButtonElement>('[data-map]')) {
    const map = arenas[Number(btn.dataset.map)];
    btn.onmouseenter = btn.onfocus = () => {
      note.textContent = map ? map.story + ' ' + guide : guide;
    };
  }
  modal.querySelectorAll<HTMLCanvasElement>('.mapGrid canvas').forEach((tile) => {
    const id = Number(tile.closest<HTMLButtonElement>('[data-map]')?.dataset.map);
    if (arenas[id]) mapPreview(tile, id, format);
  });
}
function help() {
  state = 'help';
  show(
    '操作说明',
    button('back', icon('cross'), 'close') +
      '<p><strong>亡命快递</strong>　长按 ' + keyLabel('f') + ' 取件、送达、偷盗、销赃或采样。快递员和盗贼先得 5 分获胜。盗贼普攻不能击杀，背后偷盗读条缩短 25%。靠近店员可用货样换服务。超市集齐 3 份货样后守车 30 秒获胜，车被毁则丢失 1 份。' +
      keyGroup('12') + ' 使用阵营技能，' + keyLabel('g') + ' 交接或开摊。阵亡后 12 秒复活。</p>' +
      '<p><strong>卧底</strong>　12 分钟内真件达标或淘汰全部卧底，快递员获胜。假件达标、人数追平或超时，卧底获胜。真件和假件均匿名，目标分数见计分牌。单人卧底攻防增强，多人卧底共用调包冷却。按住 ' +
      keyLabel('f') +
      ' 取件、验货、交付、救援或开会。所有人都能互相攻击，倒地 15 秒内可以获救。票数相同无人出局。</p>' +
      '<p><strong>个人乱斗</strong>　躲开风暴，生存到最后。</p><p><strong>爆破</strong>　首局随机决定攻守，之后每局换边。每局从攻方随机选一人持包。先赢 8 局获胜，若打到 7 比 7，则加赛至一方领先 2 局。进攻方在 85 秒内到 A 或 B 点，站定按住 ' +
      keyLabel('f') +
      ' 或触屏按钮 3 秒安放。守方须在引爆前的 30 秒内长按 3 秒拆除。移动或松手会中断。</p><p><strong>推塔</strong>　开战 30 秒后三路出兵，之后每 45 秒一波。摧毁任一路的外塔和内塔，再击破水晶。外塔全队每人 +300 金币、100 经验，内塔 +450 金币、150 经验。拆塔前 12 秒内伤害过该塔再得 150 金币、50 经验。水晶减伤 25%，多人集火最高 55%。获得经验、攻击小兵或野怪都能回血。己方塔后有血包，靠近核心也能回血。</p>' +
      '<div class="help-grid">' +
      [
        [keyGroup('wasd'), '移动'],
        ['左键 / ' + keyLabel('j'), '持续普攻'],
        [keyGroup('qer'), '松开施放'],
        [keyLabel('f'), '安放 / 拆除'],
        [keyLabel('g'), '丢下炸药包'],
        [keyLabel('b'), '装备商店'],
        [keyGroup('123'), '烟 / 闪 / 火'],
        [keyLabel('shift'), '冲刺'],
        [keyLabel(' '), '闪避'],
        [keyLabel('t'), '满能量觉醒'],
        ['Tab', '按住查看本局战绩'],
        ['Esc', '取消 / 菜单'],
      ]
        .map(([a, b]) => '<span><kbd>' + a + '</kbd>' + b + '</span>')
        .join('') +
      '</div>' +
      '<p>按住 ' +
      keyGroup('qer') +
      ' 查看范围，移动鼠标瞄准，松开施放。按 Esc 取消瞄准。手机拖动技能键瞄准，轻点自动选敌。</p>' +
      '<p>大招蓄力 0.55 秒，眩晕和强制位移可打断蓄力、连斩、锁定和拆装。草丛能隐藏行踪，近身或开火会暴露。红蓝守卫提供 35 秒增益，击败后 180 秒刷新。普通野怪 120 秒刷新。</p><p>打破箱子拾取补给。体力不足时强行施法会过载 2.4 秒。乱斗可进化两次，觉醒会重置技能冷却并强化攻击 8 秒。</p>' +
      '<p><strong>' +
      LEVELS[difficulty].name +
      '模式</strong>　' +
      LEVELS[difficulty].desc +
      '</p>' +
      button('back', '知道了'),
  );
}
function showShop(open: boolean) {
  if (open && (!match?.teamGame || state !== 'battle')) return;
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
  shoppingRound = 0;
  $('#readyButton').hidden = true;
  showShop(false);
  $('#gearHud').hidden = !match.teamGame;
  if (!match.teamGame) return;
  const bomb = match.mode === 'bomb';
  $('#belt').hidden = !bomb;
  $('#currencyName').textContent = bomb ? '赏金' : '金币';
  $('#goods').innerHTML = equipment
    .map((o, i) => {
      if (o.mode && o.mode !== match?.mode) return '';
      return (
        '<button data-buy="' +
        i +
        '"><span>' +
        icon(o.icon) +
        '</span><span><b>' +
        o.name +
        (o.r ? ' · ' + keyLabel(String(i - 3)) : '') +
        '</b><small>' +
        o.desc +
        '</small></span><em></em></button>'
      );
    })
    .join('');
  $('#storeInfo').textContent = bomb
    ? (renderer.touch ? '按住左上角投掷物拖动，松手投掷。' : '按住 ' + keyGroup('123') + ' 瞄准，松手投掷。') +
      '每种最多 2 枚。'
    : '常规装备可升 5 阶，每次进阶追加初始效果的 35%。';
  refreshShop();
}
function refreshShop() {
  if (!match) return;
  if (!match.teamGame) return;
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
      if (btn.title !== title) btn.title = title;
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
  for (const btn of $('#goods').querySelectorAll('button')) {
    const i = Number(btn.dataset.buy),
      o = equipment[i];
    btn.disabled = !!match.pauseRound || !canBuy(match.mode, m, i);
    const owned = m.gear[i] >= gearLimit(i);
    btn.classList.toggle('owned', owned);
    put(btn.querySelector('em')!, owned ? (o.r || gearLimit(i) > 1 ? '已满' : '已装备') : String(gearPrice(m, i)));
    if (gearLimit(i) > 2) put(btn.querySelector('b')!, o.name + ' · ' + m.gear[i] + '/5');
    if (o.r)
      put(btn.querySelector('b')!, o.name + ' · ' + keyLabel(String(i - 3)) + (m.gear[i] ? ' ×' + m.gear[i] : ''));
  }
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
  if (match.caseFile || match.freight) return;
  const b = match,
    f = b.me,
    hud = $('#storyHud'),
    list = $('#storyList');
  if (reset) {
    hud.open = innerWidth >= 950 && innerHeight >= 620;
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
function start(config: (Config & { openingCarrier?: number }) | null = null) {
  if (config) clearInterval(room!.countdown);
  closeMenu();
  // 关闭对话框会把焦点还给大厅按钮，避免回车再次打开匹配。
  (document.activeElement as HTMLElement)?.blur();
  clearInput();
  mouse = null;
  state = 'battle';
  lastTick = performance.now();
  $('#lobby').hidden = true;
  $('#game').hidden = false;
  window.scrollTo(0, 0);
  if (!renderer) renderer = new View(canvas);
  touchDevice = renderer.touch;
  const opts = config ? { ...config, client: true } : { mode: format, size, map: resolveMap(), firstSide: preferences.firstSide };
  match = new Battle(
    config ? config.seats[0]!.p! : selected,
    config ? config.level : difficulty,
    beep,
    config || storyMode ? players : null,
    opts,
  );
  if (config) match.me = match.fighters[room!.slot];
  startBattleChat(!!config);
  clock = match.teamGame ? shoppingSeconds : 3;
  setupShop();
  setupCase();
  setupFreight(match);
  refreshStory(true);
  resetMetrics();
  $('#interact').hidden = opts.mode !== 'bomb';
  renderer.draw(match, null, clock);
  beep('start');
}
function pause() {
  if (!match) return;
  if (state !== 'battle') return;
  toggleChat(false);
  showShop(false);
  state = 'paused';
  show(
    match.online ? '联机对战仍在进行' : '对战暂停',
    '<p><strong>' +
      arenas[match.map].name +
      ' · ' +
      LEVELS[match.level].name +
      ' · ' +
      (match.online ? abilityLabel(match.me.p) : displayName(selected)) +
      '</strong>　生存 ' +
      timeText(match.me.eliminatedAt ?? match.time) +
      '　击败 ' +
      match.me.kills +
      '</p>' +
      moves(match.me.p) +
      '<p>按住左键攻击。按住 ' +
      keyGroup('qer') +
      ' 瞄准，松开施放。' +
      keyLabel('shift') +
      ' 冲刺，' +
      keyLabel(' ') +
      ' 闪避，' +
      keyLabel('t') +
      ' 觉醒。</p>' +
      button('resume', '继续对战') +
      button('home', match.online ? '离开对局' : '返回大厅', 'secondary'),
  );
}
function resume() {
  clearInput();
  state = 'battle';
  closeMenu();
  lastTick = performance.now();
  resetMetrics();
}
function evolve() {
  state = 'evolve';
  beep('item');
  show(
    '超能力进化',
    '<p>对战已暂停，选择本局强化效果。</p>' +
      UPGRADES.map(
        (u, i) =>
          '<button class="choice" data-evolve="' +
          i +
          '"><b><kbd>' +
          (i + 1) +
          '</kbd>　' +
          u.name +
          '</b><small>' +
          u.text +
          '</small></button>',
      ).join(''),
  );
}
function pickUpgrade(i: number) {
  if (!match) return;
  match.evolve(match.me, i);
  resume();
  beep('start');
}
function finish() {
  if (!match || match.rank == null) return;
  const finished = match;
  state = 'end';
  let f = match.me,
    won = match.rank === 1;
  if (match.caseFile) return finishCase(won);
  const gold = match.fighters[match.mvpId ?? -1] || match.bestPlayer();
  const silver = match.fighters[match.silverId ?? -1] || match.bestPlayer(false, true);
  gameProfiles.record(won, gold === f, silver === f);
  const medal = '<div id="medal"></div><p class="storyResult">' + (match.freight ? freightStats(match) : storySummary(match)) + '</p>';
  function showMedal() {
    for (const star of [gold, silver]) {
      if (!star) continue;
      const first = star === gold;
      const card = document.createElement('section');
      card.className = first ? 'gold' : 'silver';
      card.innerHTML = '<b>MVP</b><span></span><small></small>';
      card.querySelector('span')!.textContent =
        (finished.teamGame ? (first ? '胜方' : '败方') : first ? '冠军' : '银牌') +
        ' · ' +
        star.name +
        (star === f ? ' · 你' : '');
      card.querySelector('small')!.textContent =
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
  beep(won ? 'win' : 'lose');
  if (match.teamGame || match.online) {
    const m = match;
    const result = m.teamGame ? (won ? '团队胜利' : '团队失利') : won ? '对战胜利' : '本局第 ' + m.rank + ' 名';
    const summary = m.freight ? m.reason + '　' + freightSummary(m) :
      m.mode === 'bomb'
        ? m.score[0] + ' ∶ ' + m.score[1] + '　' + m.reason
        : m.mode === 'tower'
          ? '敌我核心攻防 · ' + m.reason
          : m.fastForward
            ? '个人乱斗 · AI 残局已快进'
            : '个人乱斗';
    const order = m.fighters
      .slice()
      .sort((a, b) => (m.teamGame ? a.team - b.team || m.performance(b) - m.performance(a) : a.rank - b.rank));
    const rows = order
      .map(
        (v) =>
          '<div class="scoreRow"><b style="color:' +
          (v === f ? LIME : m.teamGame ? TEAM_COLORS[v.team] : WHITE) +
          '"></b><span>' +
          v.kills +
          ' / ' +
          v.deaths +
          ' / ' +
          v.assists +
          '</span><span>' +
          Math.round(v.total) +
          (m.mode === 'tower' ? ' / ' + Math.round(v.siegeDamage) : '') +
          '</span></div>',
      )
      .join('');
    const online = m.online;
    if (online) closeRoom();
    show(
      result,
      medal +
        '<p><strong id="summary"></strong>　' +
        timeText(m.time) +
        '</p><div class="scoreRow"><span>选手</span><span>击败 / 阵亡 / 助攻</span><span>' +
        (m.mode === 'tower' ? '英雄 / 攻城' : '伤害') +
        '</span></div>' +
        rows +
        (online ? '' : button('start', '再来一局')) +
        button('home', '返回大厅', online ? 'primary' : 'secondary'),
    );
    showMedal();
    $('#summary').textContent =
      summary +
      (m.mode === 'bomb' && m.fighters[m.roundMvp ?? -1]
        ? ' · 末局金牌 ' +
          m.fighters[m.roundMvp ?? -1].name +
          (m.fighters[m.roundSilver ?? -1] ? ' · 银牌 ' + m.fighters[m.roundSilver ?? -1].name : '')
        : '');
    document
      .querySelectorAll('.scoreRow b')
      .forEach((el, i) => (el.textContent = (order[i] === f ? '你 · ' : '') + (m.freight ? factions[order[i].team] + ' · ' : '') + order[i].name));
    return;
  }
  const k = (storyMode ? 'bestCast' : 'best') + difficulty,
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
      button('start', '再来一局') +
      button('home', match.online ? '离开对局' : '返回大厅', 'secondary'),
  );
  showMedal();
}
function back() {
  stopTutorialPractice();
  closeRoom();
  if (match) void syncCards();
  $('#returnGame').hidden = !readReturn();
  closeMenu();
  state = 'lobby';
  match = null;
  $('#game').hidden = true;
  $('#lobby').hidden = false;
  clearInput();
}
document.addEventListener('click', async (e) => {
  const el = (e.target as HTMLElement).closest('button');
  if (!el) return;
  const { action = '', power, level, evolve } = el.dataset;
  if (/^bulletin\d+$/.test(action)) return showBulletin(Number(action.slice(8)));
  if (/^tutorial\d+$/.test(action)) return showTutorial(Number(action.slice(8)));
  if (el.dataset.bind !== undefined) {
    recording = keyOrder[Number(el.dataset.bind)];
    renderBindings('按下新的按键，按 Esc 取消');
    return;
  }
  if (el.dataset.buy !== undefined && state === 'battle') {
    queue.push('buy' + el.dataset.buy);
    return;
  }
  if (action !== 'sound' && action !== 'start') beep('pick');
  if (power !== undefined || level !== undefined) choose(+(power ?? selected), +(level ?? difficulty));
  if (evolve !== undefined && state === 'evolve') pickUpgrade(+evolve);
  switch (action) {
    case 'tutorialPracticeStart':
      beginTutorialPractice();
      break;
    case 'tutorialPracticeNext':
      nextTutorialPractice();
      break;
    case 'tutorialPracticeExit':
      back();
      break;
    case 'tutorialPracticeDrop':
      if (tutorialPractice?.step === 8) queue.push('g');
      break;
    case 'tutorialPracticeScore':
      if (tutorialPractice?.step === 7) {
        refreshBoard();
        $('#liveBoard').hidden = false;
        tutorialPractice.complete = true;
        renderTutorialPractice();
      }
      break;
    case 'moves':
      moveGuide();
      break;
    case 'notice':
      showBulletin();
      break;
    case 'copyGroup':
      copyGroup(el);
      break;
    case 'signIn':
      gameProfiles.menu(false);
      break;
    case 'accounts':
    case 'register':
      gameProfiles.menu(action === 'register' ? true : undefined);
      break;
    case 'logout':
      gameProfiles.logout();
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
      presenceMenu();
      break;
    case 'presenceOn':
      enablePresence();
      back();
      break;
    case 'offline':
      disablePresence();
      back();
      break;
    case 'quick':
      quickMenu();
      break;
    case 'match':
      connectRoom('', Number($('#minimum').value));
      break;
    case 'chat':
      toggleChat($('#chat').hidden);
      break;
    case 'bindings':
      bindingsMenu();
      break;
    case 'resetKeys':
      bindings = defaultBindings();
      applyKeys();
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
    case 'launch':
      launchRoom();
      break;
    case 'copy':
      copyRoom();
      break;
    case 'switchTeam':
      switchTeam();
      break;
    case 'mode':
      storyMode = !storyMode;
      save('roster', storyMode ? 'cards' : 'free');
      choose(selection(), difficulty, true);
      break;
    case 'edit': {
      const v = cardFor(selected);
      if (v) editor(v);
      break;
    }
    case 'roster':
      choose(selected < 8 ? 8 : 0, difficulty);
      break;
    case 'help':
      help();
      break;
    case 'back':
    case 'home':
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
    case 'monochrome':
      monochrome = !monochrome;
      save('monochrome', +monochrome);
      applyMonochrome();
      break;
    case 'sound':
      sound = !sound;
      save('sound', +sound);
      showSound();
      beep('pick');
      break;
    case 'full':
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        state = 'help';
        show('全屏提示', '<p>此浏览器未允许全屏。可以尝试按 F11 或将设备横屏。</p>' + button('back', '知道了'));
      }
  }
});
document.addEventListener('click', () => {
  if (monochrome && !match) requestAnimationFrame(refreshMonoWorkspace);
});
modal.addEventListener('cancel', (e) => {
  e.preventDefault();
  if (state === 'paused') resume();
  else if (['help', 'end', 'room', 'bindings'].includes(state)) back();
});
function aimPoint() {
  if (!match) return null;
  if (fingerAim) {
    const { x, y } = fingerAim;
    if (Math.hypot(x, y) < 6) return previewKey === '1' ? { x: match.me.x, y: match.me.y } : null;
    const f = match.me;
    return offset(f, Math.atan2(y, x), Math.min(730, Math.hypot(x, y) * 5));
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
  fingerAim = null;
}
const physicalKey = (e: KeyboardEvent) =>
  /^Key[A-Z]$/.test(e.code)
    ? e.code[3].toLowerCase()
    : /^Digit[0-9]$/.test(e.code)
      ? e.code[5]
      : e.key.toLowerCase();
const gameKey = (e: KeyboardEvent) => {
  const k = physicalKey(e);
  if (state !== 'battle' || !allowedBinding(k)) return k;
  return keyOrder.find((a) => bindings[a] === k) || '';
};
function refreshBoard() {
  if (!match) return;
  const b = match,
    tower = b.mode === 'tower',
    bomb = b.mode === 'bomb';
  const kills = (team: number) => b.fighters.reduce((sum, f) => sum + (f.team === team ? f.kills : 0), 0);
  $('#liveScore').textContent = b.freight ? freightSummary(b) : b.teamGame
    ? (bomb ? '局分 ' : '击败 ') +
      '蓝 ' +
      (bomb ? b.score[0] : kills(0)) +
      ' ∶ ' +
      (bomb ? b.score[1] : kills(1)) +
      ' 红'
    : b.caseFile
      ? '真件 ' + b.score[0] + ' / 假件 ' + b.score[1]
      : '存活 ' + b.fighters.filter((f) => !f.dead).length + ' / ' + b.fighters.length;
  $('#liveExtra').textContent = tower ? '攻城伤害' : bomb || b.freight ? '目标分' : '状态';
  const rows = $('#liveRows');
  rows.replaceChildren();
  const order = b.fighters.slice();
  if (b.teamGame) order.sort((a, z) => a.team - z.team);
  else if (!b.caseFile) order.sort((a, z) => z.kills - a.kills || z.total - a.total);
  for (const f of order) {
    const row = rows.insertRow();
    const mine = f === b.me;
    if (mine) row.className = 'mine';
    if (b.teamGame) row.dataset.team = String(f.team);
    const name = b.caseFile ? 'P' + (f.id + 1) : f.name === '你' ? POWERS[f.p].name : f.name;
    row.insertCell().textContent = (mine ? '你 · ' : '') + (b.freight ? factions[f.team] + ' · ' : '') + name;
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
  if (state === 'bindings' && recording) return recordKey(e);
  const key = gameKey(e);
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
        if (tutorialPractice?.step === 7 && !tutorialPractice.complete) {
          tutorialPractice.complete = true;
          renderTutorialPractice();
        }
      }
      return;
    }
    if (key === 'enter' && !e.repeat && !(e.target as HTMLElement).closest('#game button')) {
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
  if (state === 'evolve' && ['1', '2', '3'].includes(key)) pickUpgrade(+key - 1);
  if (state === 'lobby' && key === 'enter' && e.target === document.body) {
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
      fingerAim = null;
    } else pause();
    return;
  }
  if (!keyOrder.includes(key) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (key === 'b') {
    e.preventDefault();
    if (!e.repeat && match?.teamGame) {
      const opening = $('#store').hidden;
      showShop(opening);
      if (tutorialPractice?.step === 6) {
        if (opening) tutorialPractice.moved.add('opened');
        else if (tutorialPractice.moved.has('opened')) {
          tutorialPractice.complete = true;
          renderTutorialPractice();
        }
      }
    }
    return;
  }
  e.preventDefault();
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
window.addEventListener('blur', () => (match?.online ? clearInput() : pause()));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    match?.online ? clearInput() : pause();
  } else room?.server.send({ type: 'resync' });
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch') mouse = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch' || e.button !== 0) return;
  mouse = { x: e.clientX, y: e.clientY };
  shooting = true;
});
canvas.oncontextmenu = (e) => e.preventDefault();
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) shooting = false;
});
window.addEventListener('pointerup', (e) => {
  if (e.pointerType !== 'touch' && e.button === 0) shooting = false;
});
function setStick(e: PointerEvent) {
  const box = $('#stick').getBoundingClientRect();
  let x = e.clientX - box.left - box.width / 2,
    y = e.clientY - box.top - box.height / 2;
  const mag = Math.max(37, Math.hypot(x, y));
  stick.x = x / mag;
  stick.y = y / mag;
  $('#stick i').style.transform = 'translate(' + 37 * stick.x + 'px,' + 37 * stick.y + 'px)';
}
$('#stick').onpointerdown = (e) => {
  stick.id = e.pointerId;
  (e.currentTarget as HTMLElement).setPointerCapture(stick.id);
  setStick(e);
};
$('#stick').onpointermove = (e) => {
  if (e.pointerId === stick.id) setStick(e);
};
$('#stick').onlostpointercapture = () => {
  stick = { x: 0, y: 0, id: null };
  $('#stick i').style.transform = '';
};
for (const el of document.querySelectorAll<HTMLElement>('[data-input]')) {
  const key = el.dataset.input!;
  el.onpointerdown = (e) => {
    if (!match || state !== 'battle' || e.button !== 0) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    if (key === 'f') held.add('f');
    else if (['q', 'e', 'r'].includes(key) || utilityKeys.includes(key)) {
      if (utilityKeys.includes(key) ? prepareThrow(key, true) : !clock && !match.me.dead && !match.pauseRound) {
        previewKey = key;
        fingerAim = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: 0, y: 0 };
      }
    } else if (key === 'attack') shooting = true;
    else if (!clock) queue.push(key);
  };
  el.onpointermove = (e) => {
    if (fingerAim?.id === e.pointerId) {
      fingerAim.x = e.clientX - fingerAim.startX;
      fingerAim.y = e.clientY - fingerAim.startY;
    }
  };
  el.onpointerup = (e) => {
    if (fingerAim?.id === e.pointerId) releaseSkill(key);
  };
  el.onlostpointercapture = (e) => {
    if (fingerAim?.id === e.pointerId) {
      previewKey = '';
      fingerAim = null;
    }
    if (key === 'f') held.delete('f');
    if (key === 'attack') shooting = false;
  };
}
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
  // 只数实际绘制帧，10 倍速观战的模拟子步不计入帧率。
  const elapsed = now - sampleStart;
  frameCount++;
  if (elapsed < 500) return;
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
type TutorialPractice = {
  step: number;
  complete: boolean;
  moved: Set<string>;
  oldMode: typeof preferences.mode;
  oldDifficulty: number;
  oldSelected: number;
};
let tutorialPractice: TutorialPractice | null = null;
const tutorialPracticeSteps = [
  { title: '移动训练', task: '实际移动角色向上、向下、向左、向右。', detail: '依次按下 ' + keyGroup('wasd') + '，让角色在原地图上朝四个方向移动。' },
  { title: '普通攻击', task: '按住鼠标左键或 ' + keyLabel('j') + ' 发起攻击。', detail: '对准附近的敌人，持续攻击，直到游戏实际发出一次普攻。' },
  { title: '技能一：' + keyLabel('q'), task: '按住 ' + keyLabel('q') + ' 瞄准，再松开施放。', detail: '观察真实技能范围，移动鼠标调整落点，然后松开按键。' },
  { title: '技能二：' + keyLabel('e') + ' 与大招：' + keyLabel('r'), task: '分别成功施放技能二和大招。', detail: '每个技能都要完成按住瞄准、松开施放；大招可能需要蓄力。' },
  { title: '冲刺与闪避', task: '移动时按住 ' + keyLabel('shift') + ' 冲刺，再使用 ' + keyLabel(' ') + ' 闪避。', detail: '需要观察角色实际移动；闪避会消耗体力并产生短暂位移。' },
  { title: '觉醒训练', task: '按下 ' + keyLabel('t') + ' 触发觉醒。', detail: '训练场已准备好觉醒能量。请亲自按键，观察角色的觉醒效果。' },
  { title: '装备商店', task: '按 ' + keyLabel('b') + ' 打开装备商店，再按一次关闭。', detail: '训练场使用团队玩法，实际打开并关闭游戏内装备商店。' },
  { title: '战绩面板', task: '按住 Tab 打开本局战绩，再松开关闭。', detail: '观察真实战绩面板出现，并在松开 Tab 后自动收起。' },
  { title: 'G · 丢下炸药包', task: '按 ' + keyLabel('g') + ' 将手中的炸药包主动丢下。', detail: '在爆破训练场中亲自按键，确认炸药包从角色身上掉落。' },
  { title: 'F · 安放装置', task: '走到 A/B 点附近，按住 ' + keyLabel('f') + ' 完成安放。', detail: '保持站定并持续按住互动键，直到游戏提示安放成功。' },
];
function renderTutorialPractice() {
  if (!tutorialPractice) return;
  let panel = document.querySelector<HTMLElement>('#tutorialCoach');
  if (!panel) {
    panel = document.createElement('aside');
    panel.id = 'tutorialCoach';
    panel.setAttribute('aria-live', 'polite');
    $('#game').append(panel);
  }
  const step = tutorialPracticeSteps[tutorialPractice.step];
  const done = tutorialPractice.complete;
  const movement = tutorialPractice.step === 0
    ? '<p class="tutorialProgress">' + ['w','a','s','d'].map((k) => '<span class="' + (tutorialPractice!.moved.has(k) ? 'done' : '') + '">' + keyLabel(k) + (tutorialPractice!.moved.has(k) ? ' ✓' : '') + '</span>').join('') + '</p>'
    : '';
  panel.innerHTML =
    '<div class="tutorialCoachTop"><span>实地训练 · ' + (tutorialPractice.step + 1) + '/' + tutorialPracticeSteps.length + '</span>' +
    '<button data-action="tutorialPracticeExit" aria-label="退出训练">×</button></div>' +
    '<h3>' + (done ? '训练完成！' : step.title) + '</h3>' +
    '<p>' + (done ? '这项操作已在真实对局中完成。点击下一项继续。' : step.task) + '</p>' +
    '<small>' + (done ? '很好，继续保持。' : (tutorialPractice.step === 4 && touchDevice ? '手机上请使用右侧闪避按钮；当前触屏界面没有独立冲刺按钮。' : step.detail)) + '</small>' + movement +
    (tutorialPractice.step === 8 && renderer?.touch ? '<button data-action="tutorialPracticeDrop">触屏：丢下炸药包</button>' : '') +
    (tutorialPractice.step === 4 && renderer?.touch ? '<button id="tutorialSprintHold" type="button">按住冲刺练习</button>' : '') +
    '<div class="tutorialCoachActions">' +
    '<button data-action="tutorialPracticeNext" ' + (done ? '' : 'disabled') + '>' +
    (tutorialPractice.step === tutorialPracticeSteps.length - 1 ? '完成训练' : '下一项') + '</button>' +
    '<button data-action="tutorialPracticeExit" class="secondary">退出训练</button></div>';
  const sprint = panel.querySelector<HTMLButtonElement>('#tutorialSprintHold');
  sprint?.addEventListener('pointerdown', (e) => { e.preventDefault(); held.add('shift'); });
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) sprint?.addEventListener(event, () => held.delete('shift'));
}
function prepareBombPractice(plant = false) {
  if (preferences.mode !== 'bomb') preferences.mode = 'bomb';
  choose(0, 4);
  start();
  if (!match) return;
  clock = 0;
  for (const bot of match.fighters) {
    if (bot === match.me) continue;
    bot.stun = 3600;
    bot.hp = bot.max = 1000000;
    bot.shooting = false;
    bot.mx = bot.my = 0;
  }
  if (plant) {
    const site = match.sites[0];
    match.me.x = site.x;
    match.me.y = site.y;
    Object.assign(match.bomb, { site: -1, owner: 0, x: site.x, y: site.y });
  } else {
    Object.assign(match.bomb, { site: -1, owner: 0, x: match.me.x, y: match.me.y });
  }
  match.me.energy = 100;
  match.me.cd.fill(0);
  lastTick = performance.now();
}
function beginTutorialPractice() {
  if (room) return;
  const oldMode = preferences.mode, oldDifficulty = difficulty, oldSelected = selected;
  tutorialPractice = { step: 0, complete: false, moved: new Set(), oldMode, oldDifficulty, oldSelected };
  preferences.mode = 'tower';
  choose(0, 4);
  start();
  if (match) {
    match.me.energy = 100;
    match.me.charge = 100;
    match.me.cd.fill(0);
    clock = 0;
    shoppingRound = 0;
    showShop(false);
    for (const bot of match.fighters) {
      if (bot === match.me) continue;
      bot.stun = 3600;
      bot.hp = bot.max = 1000000;
      bot.shooting = false;
      bot.mx = bot.my = 0;
    }
  }
  renderTutorialPractice();
}
function stopTutorialPractice() {
  if (!tutorialPractice) return;
  const previous = tutorialPractice;
  tutorialPractice = null;
  document.querySelector('#tutorialCoach')?.remove();
  preferences.mode = previous.oldMode;
  choose(previous.oldSelected, previous.oldDifficulty);
}
function nextTutorialPractice() {
  if (!tutorialPractice?.complete) return;
  if (tutorialPractice.step === tutorialPracticeSteps.length - 1) {
    stopTutorialPractice();
    back();
    show('训练完成', '<p>恭喜完成实地训练！你已经在真实战场中练习了移动、攻击、技能、冲刺、闪避和觉醒。</p>' +
      button('tutorial0', '重新查看新手教程') + button('back', '返回大厅', 'secondary'));
    return;
  }
  tutorialPractice.step++;
  tutorialPractice.complete = false;
  tutorialPractice.moved.clear();
  if (tutorialPractice.step === 8) prepareBombPractice(false);
  else if (tutorialPractice.step === 9) prepareBombPractice(true);
  renderTutorialPractice();
}
function tickTutorialPractice(input: Input, before: { x: number; y: number; attack: number; cd: number[]; dash: number }, keys: string[]) {
  const p = tutorialPractice;
  if (!p || !match || room || state !== 'battle' || clock > 0 || p.complete) return;
  const f = match.me;
  const dx = f.x - before.x, dy = f.y - before.y;
  const step = p.step;
  const previousProgress = p.moved.size;
  if (step === 0) {
    if (input.my < -0.1 && dy < -0.1) p.moved.add('w');
    if (input.mx < -0.1 && dx < -0.1) p.moved.add('a');
    if (input.my > 0.1 && dy > 0.1) p.moved.add('s');
    if (input.mx > 0.1 && dx > 0.1) p.moved.add('d');
    if (p.moved.size === 4) p.complete = true;
  } else if (step === 1) {
    if (f.attack > before.attack + 0.01) p.complete = true;
  } else if (step === 2) {
    if (f.cd[0] > before.cd[0] + 0.1) p.complete = true;
  } else if (step === 3) {
    if (f.cd[1] > before.cd[1] + 0.1) p.moved.add('e');
    if (f.cd[2] > before.cd[2] + 0.1) p.moved.add('r');
    if (p.moved.has('e') && p.moved.has('r')) p.complete = true;
  } else if (step === 4) {
    if (renderer?.touch) p.moved.add('shift');
    if (input.sprint && f.sprint && Math.hypot(dx, dy) > 0.15) p.moved.add('shift');
    if (f.dash > before.dash + 0.1) p.moved.add('space');
    if (p.moved.has('shift') && p.moved.has('space')) p.complete = true;
  } else if (step === 5 && f.awake > 0 && keys.includes('t')) {
    p.complete = true;
  } else if (step === 8 && match.mode === 'bomb' && keys.includes('g') && match.bomb.owner == null) {
    p.complete = true;
  } else if (step === 9 && match.mode === 'bomb' && input.interact && match.bomb.site >= 0) {
    p.complete = true;
  }
  if (p.complete || p.moved.size !== previousProgress) renderTutorialPractice();
}
function frame(now: number) {
  requestAnimationFrame(frame);
  if (!match) return;
  if (state !== 'battle' && !(state === 'paused' && match?.online)) return;
  updateMetrics(now);
  if (monochrome) refreshMonoWorkspace();
  const elapsed = Math.max(0, (now - lastTick) / 1000);
  let dt = Math.min(0.1, elapsed);
  lastTick = now;
  const aim = aimPoint();
  const practiceBefore = tutorialPractice ? { x: match.me.x, y: match.me.y, attack: match.me.attack || 0, cd: match.me.cd.slice(), dash: match.me.dash || 0 } : null;
  const practiceKeys = tutorialPractice ? [...queue] : [];
  if (clock > 0 || room) match.noticeTime -= dt;
  const input = {
    mx: +held.has('d') - +held.has('a') + stick.x,
    my: +held.has('s') - +held.has('w') + stick.y,
    sprint: held.has('shift'),
    keys: queue,
    casts,
    interact: held.has('f'),
    attack: shooting || held.has('j'),
    aim,
  };
  if (room?.rejoining) {
    match.hint('网络中断 · 自动重连中');
    queue = [];
    casts = {};
  } else if (room) {
    room.server.input(input, now);
    queue = [];
    casts = {};
    smoothGuests(now, input);
  } else if (clock > 0) {
    const prev = Math.ceil(clock);
    clock = match.teamGame ? match.shoppingStep(clock, elapsed, input, {}) : Math.max(0, clock - dt);
    queue = [];
    casts = {};
    if (Math.ceil(clock) < prev && clock <= 3) beep(clock ? 'pick' : 'start');
  } else {
    const round = match.round;
    while (dt > 0) {
      const step = Math.min(1 / 60, dt);
      match.step(step, input, {});
      dt -= step;
      input.keys = queue = [];
      casts = {};
      if (match.mode === 'bomb' && round !== match.round) {
        clock = shoppingSeconds;
        clearInput();
        break;
      }
    }
  }
  if (practiceBefore && tutorialPractice) tickTutorialPractice(input, practiceBefore, practiceKeys);
  if (match.me.dead || match.pauseRound) {
    previewKey = '';
    fingerAim = null;
  }
  if (match.mode === 'bomb') {
    const task = match.bombAction(match.me);
    $('#interact').hidden = !task;
    if (task)
      $('#interact').textContent = task.name + ' · 长按 ' + (task.duration - match.me.action).toFixed(1) + ' 秒';
  }
  refreshShop();
  refreshStory();
  if (match.caseFile) refreshCase();
  if (match.freight) refreshFreight(match);
  renderer.draw(match, aim, clock, previewKey ? 'qer123'.indexOf(previewKey) : -1);
  if (match.rank) finish();
  else if (match.upgrade) evolve();
}
function boot() {
  const refresh = () => choose(selected, difficulty, true);
  window.addEventListener('card-access', refresh);
  window.addEventListener('cards-updated', refresh);
  const syncLobby = () => { if (!match && !room) void syncCards(); };
  document.addEventListener('visibilitychange', syncLobby);
  window.addEventListener('online', syncLobby);
  window.setInterval(syncLobby, 15000);
  syncLobby();
  gameProfiles.update();
  const restored = gameProfiles.restore().catch(() => false);
  bindChat();
  $('#bootStatus')?.remove();
  $('#lobby').hidden = false;
  requestAnimationFrame(frame);
  if (['#register', '#login', '#activate'].includes(location.hash)) {
    gameProfiles.menu(location.hash === '#activate' ? 'activate' : location.hash === '#register');
    try {
      history.replaceState(null, '', location.pathname + location.search);
    } catch {}
  } else if (readReturn() || /^#room=[A-Z0-9]{8}$/.test(location.hash)) {
    void restored.then(() => {
      if (state !== 'lobby' || offerReturn()) return;
      if (/^#room=[A-Z0-9]{8}$/.test(location.hash)) onlineMenu(location.hash.slice(6));
      else showBulletin();
    });
  } else showBulletin();
  window.addEventListener('pagehide', () => room?.server.close(false));
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload();
  });
}

boot();
export {
  $,
  button,
  icon,
  show,
  state,
  save,
  setState,
  pref,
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
