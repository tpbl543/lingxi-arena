import { tint } from './regalia';
import { tiers, tier } from '../../../shared/career';
import type { Config } from '../../../shared/protocol';
import { duelNames, scoreText, type DuelRound } from '../duel-series';

// 徽章只含几何图形与固定色值，动态名称由调用方写入文本节点。
const metals = [
  ['#ffbc88','#be693f','#783826'], ['#e3f7ff','#a9bfd9','#56648f'], ['#fff7ac','#ffba39','#c36a11'],
  ['#bffff9','#36e8c0','#007a9f'], ['#cffaff','#51baff','#5244c6'], ['#f6ddff','#c081ff','#7129aa'],
  ['#fff6b8','#ffce4c','#cf3a54'],
];
export function crest(points: number) {
  const i = tiers.indexOf(tier(points));
  const [light,mid,shade] = metals[i];
  const wings = Array.from({length: 1 + Math.ceil(i/2)},(_,n) => {
    const x = 23 - i * 3 + n * 4, y = 22 - i * 2 + n * 10;
    return `<path fill="${shade}" d="M47 47L${x} ${y}l6 17 39 17z"/>
      <path fill="${mid}" d="M47 41L${x} ${y}l10 14 29 13z"/>
      <path fill="${light}" d="M47 41L${x} ${y}l7 7 34 13z"/>`;
  }).join('');
  const crown = i < 3 ? '' : `<path d="M35 26L29 6 45 15 56 1 67 15 83 6 77 26Z" fill="${mid}"/>
    <path d="M44 17L56 2 68 17 56 10Z" fill="${light}"/>`;
  return `<svg class="crest" viewBox="0 0 112 88" aria-hidden="true" style="--metal:${mid}">
    ${wings}<g transform="translate(112 0) scale(-1 1)">${wings}</g>${crown}
    <path d="M56 11L83 26 77 58 56 83 35 58 29 26Z" fill="${shade}" stroke="#101629" stroke-width="3"/>
    <path d="M56 11L83 26 77 54 56 78 35 54 29 26Z" fill="${mid}"/>
    <path d="M56 11L29 26 35 54 56 78 41 51 39 30 56 20 83 26Z" fill="${light}"/>
    <path d="M56 21L75 31 70 52 56 68 42 52 37 31Z" fill="#101830"/>
    <path d="M56 26L61 39 71 42 61 47 56 61 51 47 41 42 51 39Z" fill="${i===6?'#ff657a':light}"/>
    <path d="M56 26V61L61 47 71 42 61 39Z" fill="${mid}"/>
    <path d="M31 26L37 27 33 33 32 29 26 27Z" fill="white"/>
    </svg>`;
}
export const marks = [
  'M2 12h20M12 2v20M4 4l4 4m12-4-4 4M4 20l4-4m12 4-4-4M12 7a5 5 0 1 0 .01 0',
  'M13 2Q23 12 18 18T6 18Q2 14 7 8L9 13Q14 9 13 2ZM12 13L10 19H15Z',
  'M14 2L4 14H11L9 22L20 9H13Z',
  'M4 20L17 7M7 17Q0 4 21 3Q20 23 7 17ZM12 12V8M10 14H15',
  'M3 4L12 12 3 20M11 4L20 12 11 20M2 12H6',
  'M4 9V5H8V9V3H12V9V4H16V10V6H20V14L16 21H8L3 15V11H12L10 15',
  'M5 5L2 9 7 11M3 9Q9 0 17 6T17 19L12 20M8 14H19L14 10M19 14L14 18',
  'M12 2L3 12 12 22 21 12ZM12 2V22M6 9L10 12 6 15M18 9L14 12 18 15',
  'M2 8H14A3 3 0 1 0 11 5M4 12H20M2 16H12A3 3 0 1 1 9 19',
  'M12 2V22M3 7L21 17M3 17L21 7M8 4L12 7 16 4M8 20L12 17 16 20M3 11L7 9 6 5M18 19L17 15 21 13',
  'M12 2L21 6 19 16 12 22 5 16 3 6ZM12 6V18M7 9H17',
  'M2 12Q12-2 22 12Q12 26 2 12ZM12 8A4 4 0 1 0 12.01 8',
  'M9 3H15V9H21V15H15V21H9V15H3V9H9Z',
  'M4 21L7 15H17L20 21ZM6 14V8L12 4 18 8V14M12 10L21 4',
  'M3 8H20L15 3M21 16H4L9 21M20 8L15 12M4 16L9 12',
  'M2 6L12 10 22 6 19 17 14 16 12 13 10 16 5 17ZM6 11L9 12M18 11L15 12',
  'M3 8A10 10 0 1 1 3 16M3 3V9H9M12 6V12L17 15',
  'M16 3A10 10 0 1 0 21 16Q6 19 16 3ZM16 10L21 5',
  'M2 13Q6 4 12 12T22 11M2 18Q6 9 12 17T22 16M2 8Q6-1 12 7T22 6',
  'M12 2L21 7V17L12 22 3 17V7ZM12 2V22M3 7L21 17M3 17L21 7M12 7L17 10V14L12 17 7 14V10Z',
  'M2 17L7 5 12 13 17 5 22 17ZM5 21H19',
  'M4 2L20 18M20 2L4 18M2 13L10 21M14 21L22 13M12 4V9',
  'M2 22L21 3 18 11M21 3L13 6M4 5Q19 5 19 20M4 5L19 20',
  'M9 3L3 10 9 17 15 10ZM15 7L9 14 15 21 21 14Z',
  'M7 12Q12 6 17 12L20 18Q18 22 12 19Q6 22 4 18ZM4 6V9M10 3V6M15 3V6M21 6V9',
];
export function mark(p: number) {
  return `<svg class="featMark" viewBox="0 0 24 24" aria-hidden="true"><path d="${marks[p]}"
    stroke="currentColor" fill="none" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}
export function series(config: Config | undefined, slot: number, round?: DuelRound) {
  const box = document.createElement('div');
  box.className = 'duelSeries';
  const title = document.createElement('small');
  const count = document.createElement('b');
  if (round) {
    const { score } = round;
    title.textContent = '本次对决 · 第 ' + round.number + ' 局' + (score.draws ? ' · ' + score.draws + ' 平' : '');
    count.textContent = scoreText(score);
    if (round.result !== undefined) {
      title.append(' · ' + round.momentum);
      box.dataset.outcome = round.result === -1 ? 'draw' : round.result === 0 ? 'won' : 'lost';
    }
    if (round.history) {
      const history = document.createElement('em');
      history.className = 'duelHistory';
      history.textContent = '历次 ' + scoreText(round.history) + (round.history.draws ? ' · ' + round.history.draws + ' 平' : '');
      title.append(history);
    }
  } else {
    // A spectator can see the public head-to-head record, never a personal run.
    const score = config!.duelScore!;
    title.textContent = (score.local ? '本房单挑' : '历次单挑') + ' · ' + score.draws + ' 平';
    count.textContent = score.wins[slot] + ' ∶ ' + score.wins[1 - slot];
  }
  const names = (round?.names ?? duelNames(config, slot)).map((name, i) => {
    const span = document.createElement('span');
    span.textContent = name;
    tint(span, config?.seats[i ? 1-slot : slot]?.look);
    return span;
  });
  box.append(title,names[0],count,names[1]);
  return box;
}
