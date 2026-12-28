import type { HistoryPage, PerformanceRow } from '../../shared/accounts';
import { modeNames } from '../../shared/modes';
import { giftLabels, giftValues } from './gift-score';
import { cityLabels, cityValues } from './city-score';
import { cardLabel } from './portraits';
import { portrait } from './render/lineup';

const palette = ['#baff49', '#56d9eb', '#bc9bff', '#ffb765', '#ff8499', '#65efbc'];
function percent(n: number, d: number) {
  if (!d) return '—';
  const value = (100 * n) / d;
  if (n > 0 && value < 0.1) return '<0.1%';
  if (n < d && value > 99.9) return '>99.9%';
  return value.toFixed(1).replace(/\.0$/, '') + '%';
}
function node(tag: string, text = '', css = '') {
  const el = document.createElement(tag);
  el.className = css;
  el.textContent = text;
  return el;
}
type Medal = 'gold' | 'silver';

export function mvpBadge(metal: Medal) {
  const gold = metal === 'gold';
  const badge = node('span', '', 'mvpBadge');
  badge.dataset.medal = metal;
  // The crown and the faceted star also distinguish the two awards without colour.
  const emblem = gold
    ? '<path d="M14 19l6 4 4-9 4 9 6-4-3 12H17zm4 14h12v2H18z"/>'
    : '<path d="M24 13l3.8 8 8.2 1.1-6 5.7 1.6 8.2-7.6-4-7.6 4 1.6-8.2-6-5.7 8.2-1.1z"/>';
  badge.innerHTML = `<svg viewBox="0 0 48 48" aria-hidden="true">
    <path fill="var(--shade)" d="M24 3l17 9v14L24 46 7 26V12z"/>
    <path fill="currentColor" d="M24 3L7 12v14L0 12l8 4v-5zM24 3l17 9v14l7-14-8 4v-5zM24 46L7 28l10 6zM24 46l17-18-10 6z"/>
    <path fill="var(--glint)" d="M24 3L7 12v5l17-9 17 9v-5z"/>
    ${emblem}</svg>`;
  badge.append(node('span', gold ? '金色 MVP' : '银色 MVP'));
  return badge;
}

export function victoryRate(wins: number, games: number) {
  const card = node('div', '', 'victoryRate');
  const ring = node('span', '', 'winRing');
  const text = wins + ' / ' + games;
  const count = node('b', text, 'winCount');
  // Retain exact lifetime counts even when the two numbers need separate lines.
  if (text.length > 9) count.classList.add('longCount');
  ring.style.setProperty('--rate', games ? (100 * wins) / games + '%' : '0%');
  ring.append(count);
  const caption = node('span', '', 'rateCaption');
  caption.append(node('span', '胜率'), node('b', percent(wins, games)), node('small', '胜场 / 总场数'));
  card.append(ring, caption);
  return card;
}

export function recordSummary(root: HTMLElement, data: Pick<HistoryPage, 'games' | 'wins' | 'mvp' | 'silver'>) {
  root.replaceChildren(victoryRate(data.wins, data.games));
  for (const metal of ['gold', 'silver'] as const) {
    const count = metal === 'gold' ? data.mvp : data.silver;
    const badge = mvpBadge(metal);
    badge.append(node('b', String(count)), node('small', '获奖率 ' + percent(count, data.games)));
    root.append(badge);
  }
}

function sum(rows: PerformanceRow[], field: Exclude<keyof PerformanceRow, 'mode' | 'power'>) {
  return rows.reduce((v, r) => v + r[field], 0);
}
export function performanceCharts(root: HTMLElement, rows: PerformanceRow[], gift?: HistoryPage['giftTotals'], city?: HistoryPage['cityTotals']) {
  const modes = node('section'),
    heroes = node('section');
  root.replaceChildren(modes, heroes);
  modes.append(node('h3', '模式胜率'), node('small', '选择赛制，查看对应角色与场均表现'));
  const buttons: HTMLButtonElement[] = [];
  function select(index: number, subset: PerformanceRow[]) {
    buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    const games = sum(subset, 'games');
    heroes.replaceChildren(node('h3', buttons[index].dataset.label + ' · 角色选用'));
    if (!games) {
      heroes.append(node('p', '暂无正式对局，完成竞技匹配或服务器自建房后查看。'));
      return;
    }
    const chart = node('div', '', 'pickChart'),
      ring = node('div', '', 'pickRing'),
      legend = node('div', '', 'pickLegend');
    const groups = [...new Set(subset.map((r) => r.power))]
      .map((p) => {
        const matches = subset.filter((r) => r.power === p);
        return { p, count: sum(matches, 'games'), wins: sum(matches, 'wins') };
      })
      .sort((a, b) => b.count - a.count);
    let start = 0;
    const slices = groups.map(({ p, count, wins }, i) => {
      const color = palette[i] ?? `hsl(${(i * 137.5) % 360} 74% 70%)`;
      const row = node('div', '', 'pickRow');
      row.style.setProperty('--accent', color);
      const name = cardLabel(p);
      row.append(
        portrait(p, name),
        node('span', name),
        node('b', percent(count, games)),
        node('small', count + ' 场 · 胜率 ' + percent(wins, count)),
      );
      legend.append(row);
      const end = start + (count * 100) / games;
      const slice = color + ' ' + start + '% ' + end + '%';
      start = end;
      return slice;
    });
    ring.style.background = slices.length === 1 ? palette[0] : 'conic-gradient(' + slices.join(',') + ')';
    ring.append(node('b', groups.length + ' 位角色'));
    chart.append(ring, legend);
    const avg = node('div', '', 'recordAvg');
    const cityOnly = subset.every(row => row.mode === 'city');
    if (cityOnly || subset.every(row => row.mode === 'gift')) {
      heroes.append(chart);
      const details = cityOnly
        ? city && {
            count: city.games, labels: cityLabels, values: cityValues(city, sum(subset, 'damage')),
            note: '场均伤害按全部对局统计，迁城目标按有完整明细的 ' + city.games + ' 场统计。',
          }
        : gift && {
            count: gift.games, labels: giftLabels, values: giftValues(gift),
            note: '按有完整明细的 ' + gift.games + ' 场统计，掉落后再捡会重复计入拾取。',
          };
      if (!details?.count) {
        heroes.append(node('small', cityOnly ? '这些对局未记录完整的迁城明细。' : '这些对局未记录完整的金币明细。'));
        return;
      }
      details.labels.forEach((label, i) => {
        const item = node('span', '场均' + label);
        item.prepend(node('b', (details.values[i] / (label === '伤害' ? games : details.count)).toFixed(1)));
        avg.append(item);
      });
      heroes.append(avg, node('small', details.note, 'kdaNote'));
      return;
    }
    const kda = node('span', 'KDA');
    const ratio = (sum(subset, 'kills') + sum(subset, 'assists')) / Math.max(1, sum(subset, 'deaths'));
    kda.prepend(node('b', ratio.toFixed(2)));
    avg.append(kda);
    for (const [field, label] of [
      ['kills', '击败'],
      ['deaths', '阵亡'],
      ['assists', '助攻'],
      ['damage', '伤害'],
    ] as const) {
      const item = node('span', '场均' + label);
      item.prepend(node('b', (sum(subset, field) / games).toFixed(field === 'damage' ? 0 : 1)));
      avg.append(item);
    }
    heroes.append(chart, avg, node('small', 'KDA =（击败 + 助攻）÷ 阵亡，零阵亡按 1 计算', 'kdaNote'));
  }
  const filters = ['all', 'solo', 'bomb', 'tower', 'freight', 'duel', 'gift', 'city'] as const;
  filters.forEach((key, i) => {
    const label = key === 'all' ? '全部模式' : modeNames[key];
    const subset = rows.filter((r) => key === 'all' || r.mode === key);
    const games = sum(subset, 'games'),
      wins = sum(subset, 'wins');
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.label = label;
    const track = node('span', '', 'rateTrack'),
      fill = node('i');
    fill.style.width = (games ? (wins / games) * 100 : 0) + '%';
    fill.style.background = palette[i] ?? '#ffda55';
    track.append(fill);
    b.append(
      node('strong', label),
      node('span', games + ' 场 · ' + wins + ' 胜'),
      track,
      node('b', percent(wins, games)),
    );
    b.onclick = () => select(i, subset);
    buttons.push(b);
    modes.append(b);
  });
  select(0, rows);
}
