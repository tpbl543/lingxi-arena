import { bridgeNames, onBridge } from '../../../shared/city/map';
import {
  available, awards, carried, dashCooldown, finished, goal, hz, maxTicks, scoreWait, waitFor,
  type Fighter, type Match, type Tower,
} from '../../../shared/city/match';

// All portraits come from the same skin index as the offline GLB, packed at build time.
declare const PORTRAITS: readonly { alias: string; src: string; color: string }[];
export const nameOf = (p: Fighter) => PORTRAITS[p.id].alias;
const el = (id: string) => document.getElementById(id)!;
const touchControls = matchMedia('(pointer: coarse), (max-width: 740px)');
const clock = (ticks: number) => Math.max(0, Math.ceil(ticks / hz));
const seconds = (ticks: number) => (Math.max(0, ticks) / hz).toFixed(1);
const timer = (secs: number) => [Math.floor(secs / 60), secs % 60].map(n => String(n).padStart(2, '0')).join(':');

export function label(id: string, value: string) {
  const node = el(id);
  if (node.textContent !== value) node.textContent = value;
}

export function showResults(s: Match) {
  const [blue, red] = s.scores;
  label('verdict', blue === red ? '平局' : blue > red ? '蓝方胜利' : '红方胜利');
  const reason = s.tick >= maxTicks ? '时间到' : '达到 ' + goal + ' 分';
  label('ending', reason + '　·　用时 ' + timer(clock(s.tick)));
  label('deployLabel', '部署　+' + awards.deployments + ' 分/次');
  label('captureLabel', '俘获　+' + awards.captures + ' 分/次');
  for (const [side, counts] of s.objectives.entries()) {
    label('total' + side, String(s.scores[side]));
    label('deploy' + side, counts.deployments + ' 次');
    label('capture' + side, counts.captures + ' 次');
  }
  (el('results') as HTMLDialogElement).showModal();
}

function meter(id: string, amount: number) {
  const fill = el(id);
  const transform = 'scaleX(' + Math.max(0, Math.min(1, amount)) + ')';
  if (fill.style.transform !== transform) fill.style.transform = transform;
}

function portrait(p: Fighter) {
  const card = document.createElement('div');
  card.className = p.id ? 'member' : 'member self';
  const img = new Image();
  img.alt = nameOf(p);
  img.src = PORTRAITS[p.id].src;
  img.draggable = false;
  const badge = document.createElement('i');
  card.append(img, badge);
  return { card, badge };
}

function towerItem(t: Tower) {
  const cell = document.createElement('span');
  const text = document.createElement('b');
  cell.append((t.team ? '红' : '蓝') + (t.id % 2 ? '下' : '上'), text);
  return { cell, text };
}

export function towerStatus(t: Tower) {
  if (t.back) return (t.stolen ? '扣留' : '返场') + clock(t.back);
  if (t.down) return (t.lock ? '保护' : '停机') + clock(t.down);
  if (t.scoreTime) return (t.stolen ? '俘获' : '部署') + clock(scoreWait(t) - t.scoreTime);
  return t.stolen ? '被夺' : t.carrier >= 0 ? '移动' : t.lock ? '保护' : '驻守';
}

let roster: ReturnType<typeof portrait>[] = [];
let towers: ReturnType<typeof towerItem>[] = [];
function showTeams(s: Match) {
  if (roster.length !== s.players.length) {
    roster = s.players.map(portrait);
    const squads = [0, 1].map(team => {
      const group = document.createElement('div');
      group.className = 'squad';
      group.setAttribute('aria-label', team ? '红方' : '蓝方');
      for (const p of s.players) if (p.team === team) group.append(roster[p.id].card);
      return group;
    });
    el('lineup').replaceChildren(...squads);
    towers = s.towers.map(towerItem);
    el('towers').replaceChildren(...towers.map(t => t.cell));
    el('hero').style.color = PORTRAITS[0].color;
    label('hero', nameOf(s.players[0]));
  }
  for (const p of s.players) {
    const { card, badge } = roster[p.id];
    const tower = carried(s, p);
    const value = p.dead ? String(clock(p.dead)) : tower ? '◆' : '';
    const title = nameOf(p) + (p.dead ? ' · ' + value + ' 秒后复活' : tower ? (tower.stolen ? ' · 夺塔' : ' · 搬塔') : '');
    if (card.title === title) continue;
    card.title = title;
    card.classList.toggle('down', !!p.dead);
    card.classList.toggle('carry', !!tower);
    badge.textContent = value;
  }
  for (const t of s.towers) {
    const { cell, text } = towers[t.id];
    const status = towerStatus(t);
    if (text.textContent !== status) text.textContent = status;
    cell.classList.toggle('scoring', !!t.scoreTime);
  }
}

function guidance(s: Match, use: string, tower?: Tower, target?: Tower) {
  const p = s.players[0];
  const touch = touchControls.matches;
  const hold = touch ? '按住「' + use + '」' : '按住 F ' + use;
  if (p.dead) return '阵亡 · ' + clock(p.dead) + ' 秒后复活';
  const active = tower ?? s.towers.find(t => t.scoreTime && (t.stolen ? t.team === 1 : t.team === 0));
  if (active?.scoreTime) return (active.stolen ? '俘获' : '部署') + '还需 ' +
    seconds(scoreWait(active) - active.scoreTime) + ' 秒 · 保护塔身';
  if (tower) return tower.stolen ? '回左岸金圈 · 守住 5 秒' : '进右岸部署圈 · 守住 8 秒';
  if (target) {
    const ticks = waitFor(p, target);
    if (ticks) return hold + ' · ' + seconds(ticks - p.hold) + ' 秒';
    if (target.scoreTime) return '保护塔身 · 不要把塔移出圈';
    if (target.stolen) return touch ? '点「接塔」送回左岸金圈' : '按 F 接塔 · 送回左岸金圈';
    return (touch ? '点「搬塔」' : '按 F 搬塔') + ' · 右岸部署 +2';
  }
  if (onBridge(p.x)) return s.mode === 2 ? '汇聚桥中央上下选出口' : '沿桥左右移动';
  return touch ? '击停红塔 · 长按「夺塔」带回左岸' : '击停红塔 · 长按 F 夺塔回家';
}

export function hud(s: Match, started: boolean, paused: boolean) {
  const p = s.players[0];
  const carry = carried(s, p);
  const target = carry ? undefined : available(s, p);
  const need = target ? waitFor(p, target) : 0;
  const secs = clock(maxTicks - s.tick);
  const remaining = clock(s.switchAt - s.tick);
  label('time', timer(secs));
  label('blue', String(s.scores[0]));
  label('red', String(s.scores[1]));
  const alive = (team: number) => s.players.filter(f => f.team === team && !f.dead).length;
  label('summary', (started ? '蓝方 · ' : '') + '先得 ' + goal + ' 分 · ' + alive(0) + 'v' + alive(1));
  const ended = finished(s);
  const warning = !ended && remaining <= 5;
  el('status').classList.toggle('warning', warning);
  const next = bridgeNames[s.mode] + ' · ' + remaining + ' 秒后' + (warning ? '切换至 ' + bridgeNames[s.next] : '变轨');
  label('status', ended ? '对局结束' : paused ? '已暂停' : s.tick < s.until && !warning ? s.notice : next);
  for (const id of ['lineup', 'player', 'towers']) {
    if (el(id).hidden === started) el(id).hidden = !started;
  }
  if (!started) {
    label('hint', '你在左上方 · 搬蓝塔到右岸 +2，夺红塔回家 +1');
    return;
  }
  showTeams(s);
  const use = carry ? '放下' : !target ? '互动' : need ? (target.team ? '夺塔' : '抢回') : target.stolen ? '接塔' : '搬塔';
  const dashing = p.dash > 0 && !carry;
  label('useText', use);
  label('dashText', carry ? '牵引中' : dashing ? seconds(p.dash) + 's' : '冲刺');
  el('use').classList.toggle('ready', !!carry || !!target);
  const disabled = !!p.dead || paused || ended;
  for (const id of ['use', 'dash', 'fire']) {
    const btn = el(id) as HTMLButtonElement;
    const lock = disabled || (id === 'dash' && !!carry);
    if (btn.disabled !== lock) btn.disabled = lock;
  }
  el('stick').classList.toggle('disabled', disabled);
  label('role', p.dead ? '复活 ' + clock(p.dead) : carry ? (carry.stolen ? '夺塔' : '牵引中') : '蓝方');
  label('hp', 'HP  ' + p.hp + ' / ' + p.max);
  meter('life', p.hp / p.max);
  if (p.dead) {
    meter('action', 0);
    label('charge', clock(p.dead) + ' 秒后复活');
  } else if (p.hold && need) {
    meter('action', p.hold / need);
    label('charge', use + ' ' + Math.floor(100 * p.hold / need) + '%');
  } else if (carry) {
    if (carry.scoreTime) {
      meter('action', carry.scoreTime / scoreWait(carry));
      label('charge', (carry.stolen ? '俘获' : '部署') + ' ' + seconds(scoreWait(carry) - carry.scoreTime) + ' 秒');
    } else {
      meter('action', carry.hp / carry.max);
      label('charge', '塔  ' + carry.hp + ' / ' + carry.max);
    }
  } else {
    meter('action', 1 - p.dash / dashCooldown);
    label('charge', dashing ? '冲刺  ' + seconds(p.dash) + ' 秒' : '冲刺就绪');
  }
  label('hint', ended ? '本局结束 · 查看双方得分明细' : guidance(s, use, carry, target));
}
