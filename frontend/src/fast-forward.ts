import './fast-forward.css';
import { touchDevice } from './control-profile';
import { holdBonus, onlineLimit, practiceLimit } from '../../shared/simulation/pace';

const button = document.getElementById('fastHold')!;
const mist = document.getElementById('timeMist')!;
let pointer: number | undefined;
let since: number | undefined;
let current = 1;

button.onpointerdown = (e) => {
  if (button.hidden || pointer !== undefined || e.button !== 0) return;
  e.preventDefault();
  pointer = e.pointerId;
  button.setPointerCapture(pointer);
};
button.onpointercancel =
  button.onpointerup =
  button.onlostpointercapture =
    (e) => {
      if (e.pointerId === pointer) pointer = undefined;
    };
button.oncontextmenu = (e) => e.preventDefault();

function display(speed: number, limit: number) {
  if (current === speed) return;
  current = speed;
  mist.hidden = speed === 1;
  mist.textContent = '» ' + Number(speed.toFixed(2)) + '×';
  mist.style.setProperty('--intensity', String(speed / limit));
}
export function resetSpeed() {
  button.hidden = true;
  pointer = since = undefined;
  display(1, practiceLimit);
}

// Online, the only input is a hold. All screens show the confirmed shared rate.
export function readSpeed(now: number, enabled: boolean, keyboard: boolean, confirmed?: number) {
  const hide = !enabled || !touchDevice;
  if (button.hidden !== hide) button.hidden = hide;
  if (!enabled) pointer = undefined;
  const fast = enabled && (keyboard || pointer !== undefined);
  if (fast) since ??= now;
  else since = undefined;
  const speed = confirmed ?? (since == null ? 1 : 1 + holdBonus(now - since, practiceLimit));
  display(speed, confirmed == null ? practiceLimit : onlineLimit);
  return { fast, speed };
}
