import type { Battle } from '../../../shared/battle';
import type { View } from '../draw';
import { debugEvent } from '../debug';
import { celebrate } from './victory';
import { display } from './display';
import { endingText, holdMs, leadMs } from './finale';
import './ending.css';

// The result and its controls are already mounted. Only their visual reveal
// waits for the final exchange, never the game protocol or reward request.
export function playEnding(dialog: HTMLDialogElement, ending: ReturnType<View['ending']>, battle: Battle, won: boolean) {
  if (!ending) {
    if (won) celebrate(dialog, battle, true);
    return;
  }
  const { replay, draw: paint } = ending;
  const layer = document.createElement('div');
  layer.className = 'finalCut';
  const label = replay?.target.text ?? endingText(battle);
  layer.dataset.outcome = label === '平局' ? 'draw' : won ? 'won' : 'lost';
  layer.classList.toggle('still', !replay);
  const title = document.createElement('strong');
  title.setAttribute('role', 'status');
  const caption = document.createElement('span');
  caption.className = 'cutCaption';
  if (label !== '平局' && !label.includes('KO')) caption.textContent = label;
  const skip = document.createElement('button');
  skip.className = 'skipCut';
  skip.textContent = '跳过';
  layer.append(title, caption, skip);
  dialog.append(layer);
  dialog.classList.add('showCut');
  dialog.focus({ preventScroll: true });
  let last = performance.now(), elapsed = 0, frame = 0;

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
    // A long frame must not consume the entire slow motion or KO hold.
    elapsed += Math.min(100, Math.max(0, now - last));
    last = now;
    if (display.black || elapsed >= leadMs + holdMs) return reveal(display.black);
    if (elapsed >= leadMs && !title.textContent) {
      title.textContent = caption.textContent ? 'KO' : label;
      layer.classList.add('struck');
    }
    if (replay && !layer.classList.contains('still')) {
      try {
        paint(replay.sample(elapsed));
      } catch {
        debugEvent('error', { phase: 'ending' });
        layer.classList.add('still');
      }
    }
    frame = requestAnimationFrame(draw);
  }
  draw(last);
  return dispose;
}
