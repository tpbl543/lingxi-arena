import { touchDevice } from './control-profile';
import { toggleScreen } from './mobile';
import { pref, save } from './preferences';
import './orientation-guide.css';

const key = 'orientationGuide';

export function installOrientationGuide() {
  if (!touchDevice || Math.min(innerWidth, innerHeight) > 600 || pref(key, '') === 'seen') return;

  const lobby = document.querySelector<HTMLElement>('#lobby')!;
  const entry = lobby.querySelector<HTMLElement>('.entry')!;
  const landscape = matchMedia('(orientation: landscape)');
  const events = new AbortController();
  const { signal } = events;
  const observer = new MutationObserver(sync);
  let guide: HTMLElement | undefined;
  let timer = 0;

  function dismiss() {
    observer.disconnect();
    events.abort();
    clearTimeout(timer);
    guide?.remove();
  }

  function fade() {
    if (signal.aborted) return;
    if (guide?.matches(':focus-within')) {
      guide.addEventListener('focusout', () => queueMicrotask(fade), { once: true, signal });
      return;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return dismiss();
    guide?.classList.add('retiring');
    timer = window.setTimeout(dismiss, 240);
  }

  function sync() {
    if (lobby.getAttribute('aria-busy') !== 'false') return;
    if (document.fullscreenElement || lobby.hidden || entry.hidden || !entry.querySelector('#formats'))
      return dismiss();
    // Let startup notices finish, but don't replay a guide interrupted by a new dialog.
    if (document.hidden || document.querySelector('dialog[open]')) {
      if (guide) dismiss();
      return;
    }

    const supported = document.fullscreenEnabled !== false &&
      typeof document.documentElement.requestFullscreen === 'function';
    if (landscape.matches && !supported) return dismiss();

    if (!guide) {
      guide = document.createElement('aside');
      guide.id = 'orientationGuide';
      guide.setAttribute('aria-label', '手机游玩提示');
      guide.innerHTML = `
        <svg viewBox="0 0 64 48" aria-hidden="true">
          <g class="guidePhone">
            <rect x="22" y="6" width="20" height="36" rx="4" />
            <path d="M29 38h6" />
          </g>
          <path class="guideTurn" d="M42 4q12 4 13 17m-5-4 5 5 4-6" />
          <path class="guideExpand" d="M5 16V7h9m36 0h9v9m0 16v9h-9m-36 0H5v-9" />
        </svg>
        <div><strong></strong><span>双手操作更舒适</span></div>
        <button type="button" class="guideFull">开启全屏</button>
        <button type="button" class="guideSkip">跳过</button>`;
      const full = guide.querySelector<HTMLButtonElement>('.guideFull')!;
      full.hidden = !supported;
      full.onclick = () => {
        dismiss();
        if (!document.fullscreenElement) void toggleScreen();
      };
      guide.querySelector<HTMLButtonElement>('.guideSkip')!.onclick = dismiss;
      // Keep every existing menu target in place. No backdrop or focus change.
      entry.querySelector('.modeMenu')!.append(guide);
      save(key, 'seen');
      timer = window.setTimeout(fade, 7500);
    }
    guide.querySelector('strong')!.textContent = landscape.matches ? '横屏就绪' : '将手机横过来';
  }

  observer.observe(lobby, { attributes: true, attributeFilter: ['aria-busy', 'hidden'] });
  observer.observe(entry, { attributes: true, attributeFilter: ['hidden'] });
  for (const dialog of document.querySelectorAll('dialog'))
    observer.observe(dialog, { attributes: true, attributeFilter: ['open'] });
  document.addEventListener('visibilitychange', sync, { signal });
  document.addEventListener('fullscreenchange', sync, { signal });
  document.addEventListener('keydown', (event) => {
    if (guide && event.key === 'Escape') dismiss();
  }, { signal });
  landscape.addEventListener('change', sync, { signal });
  lobby.addEventListener('click', (event) => {
    if (event.target instanceof Node && !guide?.contains(event.target)) dismiss();
  }, { signal, capture: true });
  sync();
}
