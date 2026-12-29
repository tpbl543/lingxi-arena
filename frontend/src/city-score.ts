import { practiceCityColor } from './render/city-team';
import type { Battle, Fighter } from '../../shared/battle';
import { cityScore, type CityScore } from '../../shared/city-score';
import { objectiveRow } from './objective-row';

export const cityLabels = ['部署', '俘获', '抢回', '伤害', '目标分'] as const;
type Contributions = Pick<CityScore, 'deployments' | 'captures' | 'recovers' | 'points'>;
export function cityValues(s: Contributions, damage: number) {
  return [s.deployments, s.captures, s.recovers, Math.round(damage), s.points];
}

function contribution(s: Contributions) {
  return '部署 ' + s.deployments + '　俘获 ' + s.captures + '　抢回 ' + s.recovers + '　目标分 ' + s.points;
}

export function cityRecord(s?: CityScore) {
  if (!s) return '未记录迁城明细';
  return (s.team ? '红队' : '蓝队') + '　蓝 ' + s.blue + ' ∶ ' + s.red + ' 红　' + contribution(s);
}

export function citySummary(game: Battle, player: Fighter) {
  return contribution(cityScore(game, player));
}

export function cityCounts(game: Battle, player: Fighter) {
  const stats = cityScore(game, player);
  return [stats.deployments, stats.captures, stats.recovers].join(' / ');
}

export function cityRecap(game: Battle) {
  const score = cityScore(game, game.me);
  const values = cityValues(score, game.me.total);
  const sideColor = practiceCityColor(game, game.me);
  const teams = game.city!.objectives.map((team, i) =>
    (i ? '红队' : '蓝队') + '　部署 ' + team.deployments + '　俘获 ' + team.captures,
  );
  return `<section class="objectiveRecap cityRecap" aria-label="你的迁城统计">
    <div><strong${sideColor ? ` style="color:${sideColor}"` : ''}>迁城之战 · ${score.team ? '红队' : '蓝队'}个人表现</strong><span>蓝队 ${score.blue} ∶ ${score.red} 红队</span></div>
    <dl>${cityLabels.map((label, i) => `<div><dt>${label}</dt><dd>${values[i]}</dd></div>`).join('')}</dl>
    <footer>${teams.map(line => '<span>' + line + '</span>').join('')}</footer>
  </section>`;
}

export function cityRow(game: Battle, player?: Fighter) {
  const values = player ? cityValues(cityScore(game, player), player.total) : cityLabels;
  return objectiveRow('city', game, values, player);
}
