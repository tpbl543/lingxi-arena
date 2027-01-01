import './page-update.css';

type Screen = 'home' | 'result' | 'busy';
let block = () => false;
let probe = () => {};

// Reconnect, admission of an already locked room, and permanent leave must
// remain available. Call only at the boundary of a genuinely new game.
export const updateBeforePlay = () => block();
export const checkAtSettlement = () => probe();

export function watchPage(screen: () => Screen) {
  const current = document.querySelector<HTMLMetaElement>('meta[name=arena-release]')?.content;
  if (!current || !/^https?:$/.test(location.protocol)) return;
  const page = new URL(location.href);
  if (page.searchParams.has('lxRelease')) {
    page.searchParams.delete('lxRelease');
    history.replaceState(history.state, '', page);
  }
  const dialog = document.createElement('dialog');
  dialog.id = 'pageUpdate';
  dialog.setAttribute('aria-labelledby', 'updateTitle');
  dialog.innerHTML = '<h2 id="updateTitle">发现新版本</h2><p>开始下一局前，请刷新游戏。</p>' +
    '<footer><button class="secondary"></button><button class="primary">刷新更新</button></footer>';
  document.body.append(dialog);
  const later = dialog.querySelector('button')!;
  let target = '', dismissed = '', pending = false, last = -Infinity, timer = 0;
  function close() {
    dismissed = target;
    dialog.close();
  }
  later.onclick = close;
  dialog.oncancel = e => { e.preventDefault(); close(); };
  dialog.onkeydown = e => e.stopPropagation();
  dialog.querySelector<HTMLButtonElement>('.primary')!.onclick = () => {
    // Preserve a subpath deployment and never navigate to a URL from the manifest.
    const url = new URL(location.href);
    url.searchParams.set('lxRelease', target);
    location.replace(url);
  };
  function show(force = false) {
    if (!target || dialog.open || (!force && dismissed === target)) return;
    const here = screen();
    if (!force && (here === 'busy' || document.hidden)) {
      if (!timer) timer = window.setTimeout(() => { timer = 0; show(); }, 750);
      return;
    }
    later.textContent = here === 'result' ? '先看战绩' : '稍后更新';
    dialog.showModal();
  }
  block = () => {
    if (!target) return false;
    show(true);
    return true;
  };
  async function check(force = false) {
    show();
    if (pending || (!force && (document.hidden || performance.now() - last < 30000))) return;
    last = performance.now();
    pending = true;
    try {
      const manifest = new URL('./version.json', location.href);
      manifest.searchParams.set('check', String(Math.floor(Date.now() / 60000)));
      const res = await fetch(manifest, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000) });
      if (!res.ok || !res.headers.get('content-type')?.includes('application/json')) return;
      const { id } = await res.json();
      if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id)) return;
      target = id === current ? '' : id;
      if (!target && dialog.open) dialog.close();
      show();
    } catch {
      // No connection or an offline copy must never block an ongoing game.
    } finally {
      pending = false;
    }
  }
  probe = () => void check(true);
  window.setInterval(() => void check(), 120000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void check(); });
  window.addEventListener('online', probe);
  void check();
}
