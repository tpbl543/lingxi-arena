import './victory.css';

// Leave the heading in normal flow so rotation and resizes keep its final position.
export function celebrate(dialog: HTMLDialogElement) {
  const title = dialog.querySelector('#menuTitle');
  if (!title || title.classList.contains('winnerTitle')) return;
  title.classList.add('winnerTitle');
  const word = document.createElement('div');
  word.className = 'victoryWord';
  word.textContent = 'Victory';
  word.setAttribute('aria-hidden', 'true');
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
