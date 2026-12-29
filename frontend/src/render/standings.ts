import { practiceCityColor } from './city-team';
import type { Battle, Fighter } from '../../../shared/battle';
import { factions } from '../../../shared/freight';
import { giftRow } from '../gift-score';
import { compareCity } from '../../../shared/city/objectives';
import { cityRow } from '../city-score';
import { LIME, TEAM_COLORS, WHITE } from './brush';
import { outfit } from './mastery';
import { tint } from './regalia';
import { revealRows } from './victory';

export function showStandings(dialog: HTMLDialogElement, match: Battle, name: (player: Fighter) => string) {
  const order = match.fighters.slice().sort((a, b) => match.teamGame
    ? a.team - b.team || (match.city ? compareCity(match, a, b) :
        match.performance(b) - match.performance(a) || (match.gifts ? (b.delivered ?? 0) - (a.delivered ?? 0) : 0))
    : a.rank - b.rank);
  const board = document.createElement('section');
  board.className = 'matchStandings';
  board.setAttribute('aria-label', '本局排名');
  const tower = match.mode === 'tower';
  const row = match.gifts ? giftRow : match.city ? cityRow : undefined;
  const header = row ? row(match) :
    '<div class="scoreRow"><span>选手</span><span>击败 / 阵亡 / 助攻</span><span>' +
    (tower ? '英雄 / 攻城' : '伤害') + '</span></div>';
  board.innerHTML = header + order.map(player => row ? row(match, player) :
    '<div class="scoreRow"><b></b><span>' +
    [player.kills, player.deaths, player.assists].join(' / ') +
    '</span><span>' + Math.round(player.total) +
    (tower ? ' / ' + Math.round(player.siegeDamage) : '') + '</span></div>',
  ).join('');
  const rows = board.querySelectorAll<HTMLElement>('.scoreRow:not(:first-child)');
  rows.forEach((row, i) => {
    const player = order[i], self = player === match.me;
    const label = row.querySelector('b')!;
    const sideColor = practiceCityColor(match, player);
    label.style.color = sideColor ?? (self ? LIME : match.teamGame ? TEAM_COLORS[player.team] : WHITE);
    if (sideColor) row.style.setProperty('--city-side', sideColor);
    else tint(label, outfit(match, player.id)?.look);
    const team = match.freight ? factions[player.team] : match.gifts || match.city ? ['蓝', '红'][player.team] : '';
    const place = match.mode === 'solo' && player.rank > 0 ? '#' + player.rank + '　' : '';
    label.textContent = place + (self ? '你 · ' : '') + (team ? team + ' · ' : '') + name(player);
  });
  revealRows(rows, dialog.querySelector('.victoryWord') ? 480 : 100);
  dialog.querySelector('.resultActions')!.before(board);
  return order;
}
