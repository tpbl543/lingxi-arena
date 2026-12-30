import { computed } from 'vue';
import { boundAction, physicalKey, isRecording, keyLabel } from '../key-settings';
import { touchDevice } from '../control-profile';
import { pref, save } from '../preferences';
import { portraitLens } from './portrait-lens';
import { battleModes, currentMode, display, type BattleMode } from './display';
import { clearModels } from './actors/stage';
import './theme.css';

const root = document.documentElement;
const portraits = portraitLens();
const desktop = !touchDevice;
let radius = desktop ? Math.min(200, Math.max(60, Number(pref('lensSize', 110)) || 110)) : 110;
let light = pref('wireLight', '0') === '1';
let colorMode: Exclude<BattleMode, 'wire'> = pref('originalSkin3D', '1') === '0' ? '2d' : '3d';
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
const lensKeys = new Set<string>();
function observe(on: boolean) {
  if (!on) lensKeys.clear();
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
  if (down && isRecording() && !display.black) return;
  const binding = physicalKey(e);
  const action = boundAction(binding);
  const source = e.code || binding;
  if (!down && lensKeys.delete(source)) {
    block(e);
    if (!toggleLens && !lensKeys.size) observe(false);
    return;
  }
  if (!display.black && down && (e.ctrlKey || e.altKey || e.metaKey || e.isComposing ||
      (e.target instanceof Element && e.target.closest('textarea, input:not([type=range]), [contenteditable=true]') &&
       !(action === 'blackout' && /^f[0-9]+$/.test(binding))))) return;
  if (action === 'blackout') {
    block(e);
    if (!down || e.repeat) return;
    observe(false);
    display.black = !display.black;
    root.toggleAttribute('data-black', display.black);
    blackout(display.black);
    if (!display.black) repaintField();
  } else if (display.black) block(e);
  else if (desktop && display.wire && action === 'lens') {
    block(e);
    if (!down || e.repeat) return;
    if (toggleLens) observe(!display.observing);
    else {
      lensKeys.add(source);
      observe(true);
    }
  }
}
function guard(e: Event) {
  if (display.black) block(e);
}

// The blackout shortcut and input guard belong to the whole page. Replacing
// the wire lens during a mode switch must never disable the way back.
function installBlackout() {
  window.addEventListener('keydown', keyboard, true);
  window.addEventListener('keyup', keyboard, true);
  for (const name of [
    'beforeinput', 'pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup',
    'click', 'dblclick', 'contextmenu', 'wheel', 'submit', 'paste', 'cancel', 'drop',
    'dragstart', 'copy', 'cut',
  ]) window.addEventListener(name, guard, { capture: true, passive: false });
}

function enableWire(on: boolean) {
  root.toggleAttribute('data-wire', on);
  root.toggleAttribute('data-wire-light', on && light);
  if (!desktop) return;
  if (!on) {
    observe(false);
    dialogs.disconnect();
    events?.abort();
    overlay?.remove();
    overlay = undefined;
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
}

function applyMode(next: BattleMode) {
  if (next === currentMode.value) return;
  const wasWire = display.wire;
  currentMode.value = next;
  if (next !== '3d') clearModels();
  if (wasWire !== display.wire) enableWire(display.wire);
  repaintField();
}

// Keep the last colour mode when entering wire so the existing toggle can restore it.
export const battleMode = computed({
  get: () => currentMode.value,
  set(next: BattleMode) {
    if (!Object.hasOwn(battleModes, next)) return;
    if (next !== 'wire') {
      colorMode = next;
      save('originalSkin3D', next === '3d' ? '1' : '0');
    }
    save('theme', next === 'wire' ? 'wire' : 'standard');
    applyMode(next);
  },
});

export function installTheme(redraw: () => void, onBlack: (hidden: boolean) => void) {
  repaintField = redraw;
  blackout = onBlack;
  installBlackout();
  applyMode(pref('theme', 'standard') === 'wire' ? 'wire' : colorMode);
}

export function themeSettings() {
  const lens = desktop ? `
    <div class="settingRow" data-wire-option>观察方式<button type="button" id="themeMode"></button></div>
    <label class="settingRow" data-wire-option for="themeRadius"><span>观察半径 <output>${radius}</output> px</span>
    <input type="range" min="60" max="200" step="5" value="${radius}" id="themeRadius"></label>` : '';
  return `<div id="themeControls">
    <div class="settingRow battleModeRow"><span id="battleModeTitle">对局画面</span>
      <div id="battleModes" role="group" aria-labelledby="battleModeTitle">
        <button type="button" id="theme3D">${battleModes['3d']}</button>
        <button type="button" id="theme2D">${battleModes['2d']}</button>
        <button type="button" id="themeToggle">${battleModes.wire}</button>
      </div>
    </div>
    <small id="panHint">${desktop ? '按住' + keyLabel('pan') + '拖动' : '在战场空白处滑动'}可移动视野，松开回到角色。瞄准对手脚下的圆环。</small>
    <div class="settingRow" id="wireToneRow" data-wire-option>线稿配色<button type="button" id="wireTone" aria-label="浅色线稿"></button></div>
    ${lens}
  </div>`;
}
export function bindTheme() {
  const controls = document.getElementById('themeControls');
  if (!controls) return;
  const models = controls.querySelector<HTMLButtonElement>('#theme3D')!;
  const flat = controls.querySelector<HTMLButtonElement>('#theme2D')!;
  const toggle = controls.querySelector<HTMLButtonElement>('#themeToggle')!;
  const tone = controls.querySelector<HTMLButtonElement>('#wireTone')!;
  const mode = controls.querySelector<HTMLButtonElement>('#themeMode');
  const slider = controls.querySelector<HTMLInputElement>('#themeRadius');
  const update = () => {
    models.setAttribute('aria-pressed', String(currentMode.value === '3d'));
    flat.setAttribute('aria-pressed', String(currentMode.value === '2d'));
    toggle.setAttribute('aria-pressed', String(display.wire));
    controls.querySelector<HTMLElement>('#panHint')!.hidden = currentMode.value !== '3d';
    for (const row of controls.querySelectorAll<HTMLElement>('[data-wire-option]')) row.hidden = !display.wire;
    tone.textContent = light ? '浅色 · 反色' : '深色';
    tone.setAttribute('aria-pressed', String(light));
    if (mode) {
      mode.textContent = toggleLens ? '持续观察' : '按住观察';
      mode.setAttribute('aria-pressed', String(toggleLens));
    }
  };
  function select(value: BattleMode) {
    battleMode.value = value;
    update();
  }
  models.onclick = () => select('3d');
  flat.onclick = () => select('2d');
  tone.onclick = () => {
    light = !light;
    save('wireLight', light ? '1' : '0');
    root.toggleAttribute('data-wire-light', display.wire && light);
    update();
  };
  if (mode) {
    mode.onclick = () => {
      observe(false);
      toggleLens = !toggleLens;
      save('lensToggle', toggleLens ? '1' : '0');
      update();
    };
  }
  toggle.onclick = (e) => {
    if (e.detail) {
      x = e.clientX;
      y = e.clientY;
    }
    select(display.wire ? colorMode : 'wire');
  };
  if (slider) {
    slider.oninput = () => {
      radius = slider.valueAsNumber;
      controls.querySelector('output')!.textContent = String(radius);
      save('lensSize', radius);
      positionLens();
    };
  }
  update();
}
