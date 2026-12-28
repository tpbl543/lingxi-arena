import { giftSummary } from './gift-score';
import { cityScore } from '../../shared/city-score';
import { cityRecord } from './city-score';
import type { Battle } from '../../shared/battle';
import { modeNames } from '../../shared/modes';
import { arenas } from '../../shared/maps';
import { POWERS } from '../../shared/powers';
import { cardLabel } from './portraits';
import { pref, save } from './preferences';
import { mvpBadge, victoryRate } from './records';

const key = 'practice';
const limit = 50;
function entries(): string[] {
  try {
    const rows = JSON.parse(pref(key, '[]'));
    if (Array.isArray(rows)) return rows.filter((x) => typeof x === 'string').slice(0, limit);
  } catch {}
  return [];
}

export function recordLocal(game: Battle, direct: boolean) {
  const me = game.me;
  const draw = (game.mode === 'duel' || game.mode === 'city') && game.winner === -1;
  const result = draw ? '平局' : game.mode === 'solo' ? '第 ' + game.rank + ' 名' : game.rank === 1 ? '胜利' : '失利';
  let medal = '';
  if (!draw) {
    if ((game.mvpId ?? game.bestPlayer()?.id) === me.id) medal = 'gold';
    else if ((game.silverId ?? game.bestPlayer(false, true)?.id) === me.id) medal = 'silver';
  }
  const line = [
    new Date().toLocaleString('zh-CN'),
    direct ? '好友直连' : '单人',
    modeNames[game.mode],
    arenas[game.map].name,
    result,
    game.gifts ? giftSummary(game, me) : game.city ? cityRecord(cityScore(game, me)) :
      me.kills + ' 击败 / ' + me.deaths + ' 阵亡 / ' + me.assists + ' 助攻　' + Math.round(me.total) + ' 伤害',
    me.p,
    medal,
  ].join(' · ');
  save(key, JSON.stringify([line, ...entries()].slice(0, limit)));
}

export function localHistory(list: HTMLElement) {
  const rows = entries();
  list.textContent = rows.length ? `仅此浏览器最近 ${limit} 场单人和好友直连对局。` : '还没有本机战绩。';
  const summary = document.createElement('div');
  summary.className = 'localStats';
  let wins = 0, games = 0, solo = 0;
  for (const text of rows) {
    const row = document.createElement('article');
    const [date, source, mode, map, result, score, power, medal] = text.split(' · ');
    if (score && (source === '单人' || source === '好友直连')) {
      games++;
      if (source === '单人') solo++;
      const won = result === '胜利' || result === '第 1 名';
      if (won) wins++;
      row.dataset.outcome = won ? 'win' : result === '平局' ? 'draw' : 'loss';
      const title = document.createElement('strong');
      title.textContent = result + '　' + mode + ' · ' + map;
      if (medal === 'gold' || medal === 'silver') title.append(mvpBadge(medal));
      const detail = document.createElement('small');
      detail.textContent = date + ' · ' + source;
      const name = power && POWERS[+power] ? cardLabel(+power) + '　' : '';
      const summary = mode === modeNames.gift && !score.includes('拾取') ? '未记录金币明细' : score;
      row.append(title, document.createTextNode(name + summary), detail);
    } else row.textContent = text;
    list.append(row);
  }
  summary.append(victoryRate(wins, games));
  for (const [label, value] of [['单人', solo], ['好友直连', games - solo]] as const) {
    const tile = document.createElement('div');
    const count = document.createElement('b');
    count.textContent = String(value);
    tile.append(label, count);
    summary.append(tile);
  }
  list.prepend(summary);
}
