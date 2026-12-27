import { tier, type Career } from '../../../shared/career';

// Use the recorded change and current total independently. The total can
// stop at zero, and a medal on its own does not make a match ranked.
export function rankResult(points: number, last: Pick<NonNullable<Career['last']>, 'rated' | 'delta'>) {
  const { rated, delta } = last;
  if (!Number.isSafeInteger(points) || points < 0 || (rated !== 0 && rated !== 1) || !Number.isSafeInteger(delta))
    throw Error('无效的竞技分结算');
  const promotion = rated === 1 && delta > 0 && tier(points) !== tier(points - delta);
  const caption = (promotion ? '晋级！' : '') + tier(points) + ' ' + points + ' 分';
  if (!rated) return { promotion, caption: caption + '　本局不计排位' };
  return {
    promotion, caption,
    change: delta > 0 ? 'gain' : delta < 0 ? 'loss' : 'same',
    delta: (delta > 0 ? '+' : '') + delta,
  };
}

export function renderRank(heading: HTMLElement, rank: ReturnType<typeof rankResult>) {
  heading.textContent = rank.caption;
  if (rank.change) {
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
