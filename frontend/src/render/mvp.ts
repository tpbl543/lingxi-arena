import { practiceCityColor } from './city-team';
import type { Battle, Fighter } from '../../../shared/battle';
import { giftSummary } from '../gift-score';
import { citySummary } from '../city-score';
import { fillCanvas, players, skinCard } from '../portraits';
import { mvpBadge } from '../records';
import { outfit } from './mastery';
import { tint } from './regalia';
import './mvp.css';

export function medalCard(match: Battle, player: Fighter, gold: boolean, name: string) {
  const medal = gold ? 'gold' : 'silver';
  const self = player === match.me;
  const card = document.createElement('section');
  card.className = medal;
  card.classList.toggle('mvpSelf', self);
  const portrait = players.find(p => p.p === player.p);
  if (portrait) {
    const art = document.createElement('canvas');
    art.width = 330;
    art.height = 300;
    art.setAttribute('aria-hidden', 'true');
    fillCanvas(art, skinCard(portrait, player.skin), true);
    card.append(art);
    card.style.setProperty('--hero', portrait.color);
  }

  const stamp = document.createElement('b');
  const grade = document.createElement('em');
  grade.textContent = gold ? '金牌' : '银牌';
  stamp.className = 'mvpBadge';
  stamp.dataset.medal = medal;
  stamp.append(mvpBadge(medal).querySelector('svg')!, grade, 'MVP');

  const label = document.createElement('span');
  const look = outfit(match, player.id)?.look;
  const sideColor = practiceCityColor(match, player);
  if (sideColor) label.style.color = sideColor;
  else tint(label, look);
  if (gold && look?.frame === 6) card.classList.add('mythMvp');
  const title = match.teamGame ? (gold ? '胜方' : '败方') : gold ? '冠军' : '银牌';
  const side = sideColor ? (player.team ? '红队 · ' : '蓝队 · ') : '';
  label.textContent = side + title + ' · ' + name + (self ? ' · 你' : '');

  const stats = document.createElement('small');
  stats.textContent = match.gifts ? giftSummary(match, player) :
    match.city ? citySummary(match, player) :
    player.kills + ' 击败 · ' + player.assists + ' 助攻 · ' + Math.round(player.total) + ' 伤害' +
    (match.mode === 'tower'
      ? ' · 攻城 ' + Math.round(player.siegeDamage) + ' · 参与拆塔 ' + player.towerTakes
      : '') +
    (player.objectives ? ' · 目标分 ' + player.objectives : '');
  card.append(stamp, label, stats);
  return card;
}
