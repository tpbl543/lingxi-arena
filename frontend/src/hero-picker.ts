import { fillCanvas, players } from './portraits';
import './hero-picker.css';

export function heroPicker(root: HTMLElement, initial: number, choose: (power: number) => void) {
  root.setAttribute('role','group');
  root.setAttribute('aria-label','选择角色');
  const buttons = players.map(card => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.character = String(card.p);
    button.dataset.inspect = String(card.p);
    button.style.setProperty('--accent', card.color);
    button.setAttribute('aria-label', card.alias + ' · ' + card.ability);
    button.setAttribute('aria-pressed', String(card.p === initial));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 160;
    fillCanvas(canvas, card, true);
    const title = document.createElement('span');
    title.textContent = card.alias;
    const badge = document.createElement('i');
    button.append(canvas, title, badge);
    button.onclick = () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      root.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
      button.setAttribute('aria-pressed','true');
      button.scrollIntoView({block:'nearest', inline:'nearest'});
      choose(card.p);
    };
    root.append(button);
    return {button, badge, power:card.p};
  });
  return {
    reveal() {
      root.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest', inline:'nearest'});
    },
    levels(level: (power:number) => number, unclaimed?: ReadonlyMap<number, unknown>) {
      for (const {button, badge, power} of buttons) {
        badge.textContent = 'Lv.' + level(power);
        const reward = unclaimed?.has(power);
        button.classList.toggle('hasReward', !!reward);
        button.setAttribute('aria-description', badge.textContent + (reward ? ' · 有待领取奖励' : ''));
      }
    }
  };
}
