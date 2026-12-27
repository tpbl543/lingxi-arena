import type { Battle, Fighter } from '../../shared/battle';
import { giftScore, pickedCoins, type GiftScore } from '../../shared/gift-score';

export const giftLabels = ['拾取', '送回', '掉落', '未送回', '送达分'] as const;
export function giftValues(s: GiftScore) {
  return [pickedCoins(s), s.delivered, s.dropped, s.carried, s.points];
}

export function giftRecord(s?: GiftScore, legacyDelivered?: number) {
  if (!s) return legacyDelivered === undefined ? '未记录金币明细' : '送回 ' + legacyDelivered + ' 枚　未记录拾取数';
  return '拾取 ' + pickedCoins(s) + ' 枚　送回 ' + s.delivered + '　掉落 ' + s.dropped +
    (s.carried ? '　未送回 ' + s.carried : '') + '　送达 ' + s.points + ' 分';
}

export function giftSummary(game: Battle, f: Fighter) {
  return giftRecord(giftScore(game, f));
}

export function giftCounts(game: Battle, f: Fighter) {
  const score = giftScore(game, f);
  return [pickedCoins(score), score.delivered, score.dropped].join(' / ');
}

export function giftRecap(game: Battle) {
  const values = giftValues(giftScore(game, game.me));
  return `<section class="giftRecap" aria-label="你的金币统计">
    <div><strong>金币争夺战 · 个人表现</strong><span>蓝队 ${game.score[0]} ∶ ${game.score[1]} 红队</span></div>
    <dl>${giftLabels.map((label, i) =>
      `<div><dt>${i === 0 ? '累计拾取' : label}</dt><dd>${values[i]}${i === 0 ? '<small> 枚</small>' : ''}</dd></div>`
    ).join('')}</dl>
  </section>`;
}

export function giftRow(game: Battle, player?: Fighter) {
  const values = player ? giftValues(giftScore(game, player)) : giftLabels;
  const name = player ? '<b></b>' : '<span>选手</span>';
  return '<div class="scoreRow giftRow' + (player === game.me ? ' mine' : '') + '">' + name +
    values.map(v => '<span>' + v + '</span>').join('') + '</div>';
}
