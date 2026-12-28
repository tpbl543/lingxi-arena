import type { Battle, Fighter } from '../../../shared/battle';
import { POWERS } from '../../../shared/powers';
import { touchDevice } from '../control-profile';
import { basic, INK, path, WHITE } from './brush';
import { watchFace } from './lineup';
import { outfit } from './mastery';
import './spectator.css';

const hud = document.getElementById('spectatorHud')!;
const state = document.getElementById('watchState')!;
const name = document.getElementById('watchName')!;
const hint = document.getElementById('watchHint')!;

export function updateSpectator(b: Battle, viewer: Fighter, guest: boolean, enabled: boolean, players: number, key: string) {
  const me = b.me;
  const watching = !b.rank && !b.pauseRound && (guest || (me.dead && !b.caseFile?.down[me.id]));
  if (hud.hidden === watching) hud.hidden = !watching;
  watchFace(watching && !viewer.dead ? viewer.id : undefined);
  if (!watching) return;

  const label = guest ? '旁观 · 禁言' : '阵亡观战';
  const slot = 'P' + (viewer.id + 1);
  const who = b.caseFile ? slot : viewer.human ? outfit(b, viewer.id)?.name || slot : 'AI ' + (viewer.id + 1);
  const target = viewer.dead ? '暂无可跟随目标' : who + '　·　' + POWERS[viewer.p].name;
  const tips: string[] = [];
  if (!guest && (b.mode === 'tower' || b.freight || b.gifts || b.city)) tips.push(Math.ceil(me.respawn) + ' 秒后复活');
  if (!guest && b.teamGame && !viewer.dead &&
      b.fighters.some(f => !f.hidden && !f.dead && f !== viewer && f.team === me.team)) tips.push('点击画面切换队友');
  if (enabled && !guest) tips.push(touchDevice ? '长按快进' : '按住 > 或 ' + key + ' 快进');
  if (players && b.speedVotes) tips.push(b.speedVotes + '/' + players + ' 人加速');
  if (!tips.length) tips.push(guest ? '只读视角' : players ? '观战中' : '等待其他选手');
  const detail = tips.join('　·　');
  if (state.textContent !== label) state.textContent = label;
  if (name.textContent !== target) name.textContent = target;
  if (hint.textContent !== detail) hint.textContent = detail;
}

export function markViewer(c: CanvasRenderingContext2D, f: Fighter) {
  const color = basic(c) ? WHITE : '#8aeeff';
  c.save();
  c.translate(f.x, f.y);
  for (let i = 0; i < 4; i++) {
    const corner = [20, 31, 31, 31, 31, 20];
    path(c, corner, null, INK, 5);
    path(c, corner, null, color, 2.5);
    c.rotate(Math.PI / 2);
  }
  c.restore();
}
