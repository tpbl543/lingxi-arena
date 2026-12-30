import type { RewardAmounts } from '../../../shared/rewards';

// Copy only the tiny currency glyphs. The wallet remains the source of the
// accessible totals and the only interactive layer during the effect.
export function flyCredits(purse: HTMLElement, gains: RewardAmounts) {
  if (!purse.animate) return;
  const layer = purse.querySelector<HTMLElement>('.creditFlight')!;
  const bounds = layer.getBoundingClientRect();
  const targets = Array.from(purse.querySelectorAll<HTMLElement>('[data-currency]'))
    .filter(el => gains[el.dataset.currency as keyof RewardAmounts] > 0);
  const gap = Math.min(100, innerWidth / (targets.length + 1));
  for (const [index, target] of targets.entries()) {
    const amount = gains[target.dataset.currency as keyof RewardAmounts];
    const icon = target.querySelector('svg')!;
    const goal = icon.getBoundingClientRect();
    const dx = innerWidth / 2 + (index - (targets.length - 1) / 2) * gap - goal.x - goal.width / 2;
    const dy = Math.min(innerHeight * .21, 164);
    const bank = document.createElement('span');
    bank.className = 'creditBundle';
    bank.style.left = goal.x + goal.width / 2 - bounds.x + 'px';
    bank.style.top = goal.y + goal.height / 2 - bounds.y + 'px';
    bank.dataset.credit = target.dataset.currency;
    const plus = document.createElement('b');
    plus.textContent = '+' + amount;
    bank.append(plus);
    layer.append(bank);
    const move = (x: number, y: number, scale: number) =>
      'translate(-50%, -50%) translate(' + x + 'px,' + y + 'px) scale(' + scale + ')';
    const pop = move(dx, dy - Math.min(32, dy * .36), 1);
    plus.animate([
      { transform: move(dx, dy - 12, .75), opacity: 0 },
      { transform: pop, opacity: 1, offset: .25 },
      { transform: pop, opacity: 1, offset: .7 },
      { transform: move(dx, dy - 52, .9), opacity: 0 },
    ], { duration: 680, fill: 'both' });
    const count = Math.min(5, amount);
    for (let i = 0; i < count; ++i) {
      const coin = icon.cloneNode(true) as SVGElement;
      bank.append(coin);
      const side = i - (count - 1) / 2;
      coin.animate([
        { transform: move(dx, dy, .42), opacity: 0 },
        { transform: move(dx + side * 12, dy + Math.abs(side) * 5, 1.1), opacity: 1, offset: .26 },
        { transform: move(dx * .56 + side * 11, dy * .28, 1), opacity: 1, offset: .69 },
        { transform: move(0, 0, .68), opacity: 1 },
      ], { delay: i * 55, duration: 650, easing: 'cubic-bezier(.25,.65,.6,.95)', fill: 'backwards' })
        .onfinish = () => coin.remove();
    }
    const pulse = icon.animate([
      { transform: 'scale(1)' }, { transform: 'scale(1.45)', offset: .34 }, { transform: 'scale(1)' },
    ], { delay: 620, duration: 430 });
    pulse.onfinish = () => bank.remove();
  }
}
