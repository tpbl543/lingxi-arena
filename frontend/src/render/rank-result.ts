import { tier, tierIndex, tiers, tierStep, type Career } from '../../../shared/career';

export type RankProgress = {
  points: number;
  startPoints: number;
  floor: number;
  next: number | null;
  percent: number;
  startPercent: number;
  remaining: number;
  label: string;
  nextLabel: string | null;
};

/** Build the visible bar state from the same 100-point tier boundaries used by the server. */
export function rankProgress(points: number, startPoints = points): RankProgress {
  if (!Number.isSafeInteger(points) || points < 0 || !Number.isSafeInteger(startPoints) || startPoints < 0)
    throw Error('无效的竞技分');
  const index = tierIndex(points);
  const floor = index * tierStep;
  const next = index < tiers.length - 1 ? floor + tierStep : null;
  const fraction = (score: number) => tierIndex(score) === tiers.length - 1 ? 1 : (score % tierStep) / tierStep;
  const percent = fraction(points);
  const startPercent = fraction(startPoints);
  return {
    points,
    startPoints,
    floor,
    next,
    percent,
    startPercent,
    remaining: next == null ? 0 : Math.max(0, next - points),
    label: tier(points),
    nextLabel: next == null ? null : tiers[index + 1],
  };
}

export function rankProgressMarkup(progress: RankProgress, promotion = false) {
  const next = progress.nextLabel
    ? `距离${progress.nextLabel}还差 ${progress.remaining} 分`
    : '已达到最高段位';
  return `<div class="rankProgress" data-promotion="${promotion}" data-demotion="${tierIndex(progress.startPoints) > tierIndex(progress.points)}" data-tier="${progress.label}" aria-label="${progress.label}段位进度">
    <div class="rankProgressLabels"><b>${progress.label}</b><span>${next}</span></div>
    <div class="rankProgressTrack" role="progressbar" aria-label="段位进度" aria-valuenow="${Math.round(progress.percent * 100)}" aria-valuetext="${next}"><i style="--rank-from:${progress.startPercent};--rank-to:${progress.percent}"></i></div>
    <small>当前 ${progress.points} 分${progress.next == null ? '' : `　下一段位 ${progress.next} 分`}</small>
  </div>`;
}

// Use the recorded change and current total independently. The total can
// stop at zero, and a medal on its own does not make a match ranked.
export function rankResult(points: number, last: Pick<NonNullable<Career['last']>, 'rated' | 'delta'>) {
  const { rated, delta } = last;
  if (!Number.isSafeInteger(points) || points < 0 || (rated !== 0 && rated !== 1) || !Number.isSafeInteger(delta))
    throw Error('无效的竞技分结算');
  const previous = Math.max(0, points - delta);
  const promotion = rated === 1 && delta > 0 && tier(points) !== tier(previous);
  const caption = (promotion ? '晋级！' : '') + tier(points) + ' ' + points + ' 分';
  if (!rated) return { promotion, caption: caption + '　本局不计排位' };
  const progress = rankProgress(points, previous);
  return {
    promotion, caption, progress,
    change: delta > 0 ? 'gain' : delta < 0 ? 'loss' : 'same',
    delta: (delta > 0 ? '+' : '') + delta,
  };
}

export function renderRank(heading: HTMLElement, rank: ReturnType<typeof rankResult>) {
  heading.textContent = rank.caption;
  if ('progress' in rank && rank.progress) {
    heading.closest('.resultRank, #earned')?.querySelector('.rankProgress')?.remove();
    heading.closest('.resultRank, #earned')?.insertAdjacentHTML('beforeend', rankProgressMarkup(rank.progress, rank.promotion));
  }
  if ('change' in rank && rank.change) {
    const delta = document.createElement('span');
    delta.className = 'rankDelta';
    delta.dataset.change = rank.change;
    delta.textContent = rank.delta;
    const change = document.createElement('span');
    change.className = 'rankChange';
    change.append('竞技分 ', delta);
    heading.append('　', change);
  }
}
