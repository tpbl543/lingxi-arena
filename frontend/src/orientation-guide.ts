import { touchDevice } from './control-profile';
import { toggleScreen } from './mobile';
import './orientation-guide.css';

export function installOrientationGuide() {
  if (!touchDevice) return;
  const lobby = document.querySelector<HTMLElement>('#lobby')!;
  const entry = lobby.querySelector<HTMLElement>('.entry')!;
  const narrow = matchMedia('(aspect-ratio < 4/3)');
  const short = matchMedia('(aspect-ratio > 5/2), (height < 300px)');
  let skipped = false;
  const guide = document.createElement('dialog');
  guide.id = 'orientationGuide';
  guide.setAttribute('aria-labelledby', 'orientationTitle');
  guide.setAttribute('aria-describedby', 'orientationText');
  guide.innerHTML = `
    <svg viewBox="0 0 64 48" aria-hidden="true">
      <g class="guidePhone">
        <rect x="22" y="6" width="20" height="36" rx="4" />
        <path d="M29 38h6" />
      </g>
      <path class="guideTurn" d="M42 4q12 4 13 17m-5-4 5 5 4-6" />
      <path class="guideExpand" d="M5 16V7h9m36 0h9v9m0 16v9h-9m-36 0H5v-9" />
    </svg>
    <strong id="orientationTitle"></strong>
    <span id="orientationText"></span>
    <div>
      <button type="button" class="guideSkip">暂时跳过</button>
      <button type="button" class="guideFull">开启全屏</button>
    </div>`;
  const full = guide.querySelector<HTMLButtonElement>('.guideFull')!;
  const skip = guide.querySelector<HTMLButtonElement>('.guideSkip')!;
  document.body.append(guide);

  function dismiss() {
    skipped = true;
    guide.close();
  }
  skip.onclick = dismiss;
  guide.oncancel = dismiss;
  guide.onkeydown = event => {
    if (event.key === 'Escape') event.stopPropagation();
  };
  full.onclick = () => {
    dismiss();
    if (!document.fullscreenElement) void toggleScreen();
  };

  function sync() {
    const rotate = narrow.matches;
    const uncomfortable = rotate || short.matches;
    const canExpand = !document.fullscreenElement && document.fullscreenEnabled !== false &&
      typeof document.documentElement.requestFullscreen === 'function';
    // A dismissal lasts for this continuous size mismatch. Rotating back later can offer help again.
    if (!uncomfortable) skipped = false;
    if (skipped || Math.min(innerWidth, innerHeight) > 820 || lobby.hidden || entry.hidden ||
        document.hidden || lobby.getAttribute('aria-busy') !== 'false' ||
        document.querySelector('dialog[open]:not(#orientationGuide)') ||
        (!rotate && !canExpand)) {
      guide.close();
      return;
    }
    if (!uncomfortable && !guide.open) return;
    full.hidden = !canExpand;
    skip.textContent = canExpand ? '暂时跳过' : '知道了';
    guide.querySelector('strong')!.textContent = rotate ? '将手机横过来' : short.matches ? '画面空间不足' : '横屏就绪';
    guide.querySelector('span')!.textContent = canExpand
      ? (rotate ? '建议横屏并开启全屏，方便双手操作。' : '开启全屏，让画面和操作区更宽敞。')
      : document.fullscreenElement ? '请手动旋转手机，横屏操作更舒适。' : '请手动旋转手机。如浏览器支持，可在菜单中开启全屏。';
    if (!guide.open) guide.showModal();
  }

  // Defer to startup notices and game dialogs. Never interrupt a running match.
  const observer = new MutationObserver(sync);
  observer.observe(lobby, { attributes: true, attributeFilter: ['aria-busy', 'hidden'] });
  observer.observe(entry, { attributes: true, attributeFilter: ['hidden'] });
  observer.observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('fullscreenchange', sync);
  window.addEventListener('resize', sync);
  sync();
}
