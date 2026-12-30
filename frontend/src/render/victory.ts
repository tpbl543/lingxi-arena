import './victory.css';
import type { Battle } from '../../../shared/battle';
import { finishingPower, latestFinish } from './finisher';

// Leave the heading in normal flow so rotation and resizes keep its final position.
export function celebrate(dialog: HTMLDialogElement, battle?: Battle) {
  const title = dialog.querySelector('#menuTitle');
  if (!title || title.classList.contains('winnerTitle')) return;
  title.classList.add('winnerTitle');
  const word = document.createElement('div');
  word.className = 'victoryWord';
  word.textContent = 'Victory';
  word.setAttribute('aria-hidden', 'true');
  // A decisive hit goes straight to results, before the field can animate it.
  if (battle) {
    const event = latestFinish(battle, e => e.life > 0);
    const power = event && finishingPower(event, battle.me.id);
    if (power) {
      const badge = document.createElement('span');
      badge.className = 'victoryFinisher';
      badge.textContent = '大招终结 · ' + power.skills[2][0];
      badge.style.setProperty('--skill-color', power.color);
      word.append(badge);
    }
  }
  title.before(word);
  dialog.scrollTop = 0;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  word.classList.add('victorySeal');
  const reveal = () => word.classList.remove('victorySeal');
  const rise = word.getAnimations()[0];
  if (rise) void rise.finished.then(reveal, reveal);
  else reveal();
}

// Keep the last entry within one second of the first, even on season boards.
export function revealRows(rows: NodeListOf<HTMLElement>, start = 0) {
  const step = Math.min(85, 900 / Math.max(1, rows.length - 1));
  rows.forEach((row, index) => {
    row.classList.add('standingsEntry');
    row.style.setProperty('--row-delay', Math.round(start + index * step) + 'ms');
  });
}
