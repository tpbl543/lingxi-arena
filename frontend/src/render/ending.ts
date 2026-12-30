import type { Battle } from '../../../shared/battle';
import type { View } from '../draw';
import { debugEvent } from '../debug';
import { celebrate } from './victory';
import { display } from './display';
import './ending.css';

// The result and its controls are already mounted. Only their visual reveal
// waits for the final exchange, never the game protocol or reward request.
export function playEnding(dialog: HTMLDialogElement, view: View, battle: Battle, won: boolean) {
  const clip = view.ending(battle);
  if (!clip) {
    if (won) celebrate(dialog, battle);
    return;
  }
  const layer = document.createElement('div');
  layer.className = 'finalCut';
  layer.dataset.outcome = won ? 'won' : 'lost';
  const title = document.createElement('strong');
  title.setAttribute('role', 'status');
  const skip = document.createElement('button');
  skip.className = 'skipCut';
  skip.textContent = '跳过';
  layer.append(title, skip);
  dialog.append(layer);
  dialog.classList.add('showCut');
  dialog.focus({ preventScroll: true });
  const start = performance.now();
  let frame = 0;

  function dispose() {
    cancelAnimationFrame(frame);
    dialog.classList.remove('showCut');
    layer.remove();
    document.removeEventListener('visibilitychange', leave);
  }
  function reveal(skipRise = false) {
    dispose();
    if (won) celebrate(dialog, battle, skipRise);
    dialog.focus({ preventScroll: true });
  }
  function leave() { if (document.hidden) reveal(true); }
  document.addEventListener('visibilitychange', leave);
  skip.onclick = () => reveal(true);
  function draw(now: number) {
    if (!dialog.open || !layer.isConnected) return dispose();
    const elapsed = Math.max(0, now - start);
    if (display.black || !clip || elapsed >= clip.duration) return reveal(display.black);
    try {
      const cut = clip.sample(elapsed);
      if (cut.impact >= 0 && !title.textContent) {
        title.textContent = cut.target.text;
        layer.classList.add('struck');
      }
      view.draw(battle, null, 0, -1, undefined, cut);
      frame = requestAnimationFrame(draw);
    } catch {
      debugEvent('error', { phase: 'ending' });
      reveal(true);
    }
  }
  draw(start);
  return dispose;
}
