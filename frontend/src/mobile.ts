import { AttackGesture } from './attack';
import './mobile.css';

type Drag = { id: number; x: number; y: number; startX: number; startY: number; element: HTMLElement };

export function bindTouch(actions: {
  playing: () => boolean;
  city: () => boolean;
  blocked: () => boolean;
  activate: () => void;
  steer: () => void;
  prepare: (key: string) => boolean;
  release: (key: string) => void;
  cancel: () => void;
  press: (key: string) => void;
}) {
  const panel = document.querySelector<HTMLElement>('#touch')!;
  const stick = document.querySelector<HTMLElement>('#stick')!;
  const knob = stick.querySelector('i')!;
  const cancel = document.querySelector<HTMLElement>('#cancelCast')!;
  const move = { x: 0, y: 0, sprint: false };
  let walking: number | null = null,
    interacting: number | null = null;
  let cast: Drag | null = null,
    fire: Drag | null = null;
  const attack = new AttackGesture();
  function resetStick() {
    walking = null;
    move.x = move.y = 0;
    move.sprint = false;
    stick.classList.remove('sprinting');
    knob.style.transform = '';
  }
  function steer(e: PointerEvent) {
    if (walking !== e.pointerId) return;
    const box = stick.getBoundingClientRect();
    const x = e.clientX - box.left - box.width / 2,
      y = e.clientY - box.top - box.height / 2;
    const distance = Math.hypot(x, y),
      radius = box.width * 0.32;
    const scale = distance < 5 ? 0 : 1 / Math.max(radius, distance);
    move.x = x * scale;
    move.y = y * scale;
    move.sprint = distance > box.width * (move.sprint ? 0.45 : 0.55);
    stick.classList.toggle('sprinting', move.sprint);
    knob.style.transform = 'translate(' + radius * move.x + 'px,' + radius * move.y + 'px)';
  }
  stick.onpointerdown = (e) => {
    if (walking !== null || !actions.playing() || actions.blocked() || e.button !== 0) return;
    e.preventDefault();
    actions.steer();
    walking = e.pointerId;
    stick.setPointerCapture(walking);
    steer(e);
  };
  stick.onpointermove = steer;
  stick.onpointercancel =
    stick.onlostpointercapture =
    stick.onpointerup =
      (e) => {
        if (walking === e.pointerId) resetStick();
      };
  function update(d: Drag, e: PointerEvent) {
    d.x = e.clientX - d.startX;
    d.y = e.clientY - d.startY;
    const scale = 18 / Math.max(36, Math.hypot(d.x, d.y));
    d.element.style.setProperty('--dx', d.x * scale + 'px');
    d.element.style.setProperty('--dy', d.y * scale + 'px');
    if (d === fire) attack.move(d.x, d.y);
    if (d === cast) {
      const r = cancel.getBoundingClientRect();
      cancel.classList.toggle(
        'armed',
        e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom,
      );
    }
  }
  function resetCast() {
    if (cast) cast.element.classList.remove('aiming');
    cast = null;
    cancel.hidden = true;
    cancel.classList.remove('armed');
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-input]')) {
    const key = el.dataset.input!;
    el.onpointerdown = (e) => {
      if (!actions.playing() || actions.blocked() || e.button !== 0) return;
      e.preventDefault();
      actions.activate();
      const drag = { id: e.pointerId, startX: e.clientX, startY: e.clientY, x: 0, y: 0, element: el };
      if (key === 'f') {
        if (interacting !== null) return;
        interacting = e.pointerId;
        if (actions.city()) actions.press('cityUse');
      } else if (key === 'attack') {
        if (fire) return;
        fire = drag;
        attack.begin(e.timeStamp);
      } else if (['q', 'e', 'r', '1', '2', '3'].includes(key)) {
        if (cast || !actions.prepare(key)) return;
        cast = drag;
        cancel.hidden = false;
      } else {
        actions.press(key);
        return;
      }
      el.setPointerCapture(e.pointerId);
      if (drag === cast || drag === fire) {
        el.classList.add('aiming');
        update(drag, e);
      }
    };
    el.onpointermove = (e) => {
      if (cast?.id === e.pointerId) update(cast, e);
      if (fire?.id === e.pointerId) update(fire, e);
    };
    const finish = (e: PointerEvent) => {
      if (cast?.id === e.pointerId) {
        if (e.type === 'pointerup') update(cast, e);
        if (e.type === 'pointerup' && !cancel.classList.contains('armed')) actions.release(key);
        else actions.cancel();
        resetCast();
      }
      if (fire?.id === e.pointerId) {
        if (e.type === 'pointerup') {
          update(fire, e);
          attack.end();
        } else attack.reset();
        fire = null;
        el.classList.remove('aiming');
      }
      if (interacting === e.pointerId) interacting = null;
    };
    el.onpointerup = el.onpointercancel = el.onlostpointercapture = finish;
  }
  return {
    move,
    resetCast,
    get aim() {
      return cast;
    },
    get interacting() {
      return interacting !== null;
    },
    attack,
    sync() {
      const blocked = actions.blocked();
      if (panel.hidden === blocked) return;
      panel.hidden = blocked;
      if (blocked) {
        actions.cancel();
        this.reset();
      }
    },
    reset() {
      resetStick();
      resetCast();
      fire?.element.classList.remove('aiming');
      fire = null;
      attack.reset();
      interacting = null;
    },
  };
}

let noticeTimer = 0;
function notify(message: string) {
  const notice = document.querySelector<HTMLElement>('#screenNotice')!;
  notice.textContent = message;
  notice.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => (notice.hidden = true), 3200);
}
type Rotatable = ScreenOrientation & { lock?: (orientation: 'landscape') => Promise<void> };
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) screen.orientation?.unlock?.();
  for (const button of document.querySelectorAll('[data-action=full]')) {
    button.setAttribute('aria-label', document.fullscreenElement ? '退出全屏' : '全屏');
    button.setAttribute('aria-pressed', String(!!document.fullscreenElement));
  }
});
export async function toggleScreen() {
  try {
    if (document.fullscreenElement) return await document.exitFullscreen();
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    notify('浏览器未允许全屏，可手动横屏继续游戏。');
    return;
  }
  if (!navigator.maxTouchPoints) return;
  try {
    const orientation = screen.orientation as Rotatable | undefined;
    if (orientation?.lock) return await orientation.lock('landscape');
  } catch {
    // Screen rotation is optional even when fullscreen is available.
  }
  if (innerWidth < innerHeight) notify('请手动将手机横过来。');
}
