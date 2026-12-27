import { keyboard as keyProfile } from '../control-profile';
import { pref, save } from '../preferences';
import { portraitLens } from './portrait-lens';
import { display } from './display';
import './theme.css';

const root = document.documentElement;
const portraits = portraitLens();
const desktop = !matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints === 0;
let radius = desktop ? Math.min(200, Math.max(60, Number(pref('lensSize', 110)) || 110)) : 110;
let light = desktop && pref('wireLight', '0') === '1';
let toggleLens = desktop && pref('lensToggle', '0') === '1';
let x = innerWidth / 2,
  y = innerHeight / 2;
let overlay: HTMLElement | undefined;
let repaintField: () => void;
let blackout: (hidden: boolean) => void;
let events: AbortController | undefined;

// A single transparent filter keeps text, icons and native controls in the DOM.
// Re-promote it when a dialog enters the top layer without touching focus or the held key.
function raiseFilter() {
  if (!overlay || !display.observing) return;
  if (overlay.matches(':popover-open')) overlay.hidePopover();
  overlay.showPopover();
}
const dialogs = new MutationObserver(raiseFilter);

function positionLens() {
  if (!display.observing) return;
  portraits.position(x, y, radius);
  root.style.setProperty('--lens-x', x + 'px');
  root.style.setProperty('--lens-y', y + 'px');
  root.style.setProperty('--lens-size', radius + 'px');
}
// A binding changed while previewing applies to the next press.
let heldCode: string | undefined;
function observe(on: boolean) {
  heldCode = on ? keyProfile.lens : undefined;
  if (display.observing === on) return;
  display.observing = on;
  if (on) {
    repaintField();
    portraits.start();
    positionLens();
    raiseFilter();
  } else {
    portraits.stop();
    if (overlay?.matches(':popover-open')) overlay.hidePopover();
  }
  root.toggleAttribute('data-observe', on);
}

function block(e: Event) {
  e.preventDefault();
  e.stopImmediatePropagation();
}
function keyboard(e: KeyboardEvent) {
  const down = e.type === 'keydown';
  if (e.code === 'F8') {
    block(e);
    if (!down || e.repeat) return;
    observe(false);
    display.black = !display.black;
    root.toggleAttribute('data-black', display.black);
    blackout(display.black);
    if (!display.black) repaintField();
  } else if (display.black) block(e);
  else if (
    down &&
    e.target instanceof Element &&
    e.target.closest('textarea, input:not([type=range]), [contenteditable=true]')
  )
    return;
  else if (
    e.code === (heldCode ?? keyProfile.lens) &&
    (!down || (!e.ctrlKey && !e.altKey && !e.metaKey && !e.isComposing))
  ) {
    block(e);
    if (!e.repeat && (down || !toggleLens)) observe(toggleLens ? !display.observing : down);
  }
}
function guard(e: Event) {
  if (display.black) block(e);
}

function enable(on: boolean) {
  if (!desktop || display.wire === on) return;
  display.wire = on;
  root.toggleAttribute('data-wire', on);
  root.toggleAttribute('data-wire-light', on && light);
  if (!on) {
    observe(false);
    dialogs.disconnect();
    events?.abort();
    overlay?.remove();
    overlay = undefined;
    repaintField();
    return;
  }
  if (
    'showPopover' in HTMLElement.prototype &&
    (CSS.supports('backdrop-filter', 'grayscale(1)') ||
      CSS.supports('-webkit-backdrop-filter', 'grayscale(1)'))
  ) {
    overlay = document.createElement('div');
    overlay.id = 'wireUI';
    overlay.popover = 'manual';
    overlay.setAttribute('aria-hidden', 'true');
    document.body.append(overlay);
    for (const dialog of document.querySelectorAll('dialog'))
      dialogs.observe(dialog, { attributes: true, attributeFilter: ['open'] });
  }
  events = new AbortController();
  const options = { capture: true, signal: events.signal };
  window.addEventListener('keydown', keyboard, options);
  window.addEventListener('keyup', keyboard, options);
  for (const name of [
    'beforeinput',
    'pointerdown',
    'pointerup',
    'pointermove',
    'mousedown',
    'mouseup',
    'click',
    'dblclick',
    'contextmenu',
    'wheel',
    'submit',
    'paste',
    'cancel',
    'drop',
    'dragstart',
    'copy',
    'cut',
  ]) {
    window.addEventListener(name, guard, { ...options, passive: false });
  }
  document.addEventListener('fullscreenchange', raiseFilter, options);
  window.addEventListener(
    'pointermove',
    (e) => {
      x = e.clientX;
      y = e.clientY;
      if (display.observing) positionLens();
    },
    options,
  );
  // Neither event bubbles. Capturing them would also dismiss the lens when
  // focus changes or the pointer leaves any descendant (including a replaced dialog).
  const boundary = { signal: events.signal };
  window.addEventListener('blur', () => observe(false), boundary);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) observe(false);
    },
    options,
  );
  document.addEventListener('pointerleave', () => observe(false), boundary);
  repaintField();
}

export function installTheme(redraw: () => void, onBlack: (hidden: boolean) => void) {
  repaintField = redraw;
  blackout = onBlack;
  if (desktop) enable(pref('theme', 'standard') === 'wire');
}

export function themeSettings() {
  if (!desktop) return '';
  return `<div id="themeControls">
    <div class="settingRow">画面主题<button type="button" id="themeToggle"></button></div>
    <div class="settingRow" id="wireToneRow">线稿配色<button type="button" id="wireTone" aria-label="浅色线稿"></button></div>
    <div class="settingRow">观察方式<button type="button" id="themeMode"></button></div>
    <label class="settingRow" for="themeRadius"><span>观察半径 <output>${radius}</output> px</span>
    <input type="range" min="60" max="200" step="5" value="${radius}" id="themeRadius"></label>
  </div>`;
}
export function bindTheme() {
  const controls = document.getElementById('themeControls');
  if (!controls) return;
  const toggle = controls.querySelector<HTMLButtonElement>('#themeToggle')!;
  const tone = controls.querySelector<HTMLButtonElement>('#wireTone')!;
  const mode = controls.querySelector<HTMLButtonElement>('#themeMode')!;
  const slider = controls.querySelector<HTMLInputElement>('#themeRadius')!;
  const update = () => {
    toggle.textContent = display.wire ? '黑白线稿' : '普通';
    toggle.setAttribute('aria-pressed', String(display.wire));
    controls.querySelector<HTMLElement>('#wireToneRow')!.hidden = !display.wire;
    tone.textContent = light ? '浅色 · 反色' : '深色';
    tone.setAttribute('aria-pressed', String(light));
    mode.textContent = toggleLens ? '持续观察' : '按住观察';
    mode.setAttribute('aria-pressed', String(toggleLens));
  };
  tone.onclick = () => {
    light = !light;
    save('wireLight', light ? '1' : '0');
    root.toggleAttribute('data-wire-light', display.wire && light);
    update();
  };
  mode.onclick = () => {
    observe(false);
    toggleLens = !toggleLens;
    save('lensToggle', toggleLens ? '1' : '0');
    update();
  };
  toggle.onclick = (e) => {
    if (e.detail) {
      x = e.clientX;
      y = e.clientY;
    }
    enable(!display.wire);
    save('theme', display.wire ? 'wire' : 'standard');
    update();
  };
  slider.oninput = () => {
    radius = slider.valueAsNumber;
    controls.querySelector('output')!.textContent = String(radius);
    save('lensSize', radius);
    positionLens();
  };
  update();
}
