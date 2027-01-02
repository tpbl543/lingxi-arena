import { ref } from 'vue';
import { readBatchSize, type PublicationKind, type PublishedArticle, type ReadBatch } from '../../shared/publications';
import { bulletins, loadPublications, noticeBody, noticeCard, noticeExcerpt, releaseVersions } from './bulletins';
import { hasRead, localDay, noticeKey, outstanding, popupDue, ReadingTime, type Alert } from './bulletin-policy';
import { storageScope } from './config';
import { pref, save } from './preferences';
import { boundAction, physicalKey } from './key-settings';
import { display } from './render/display';
import './bulletin-gate.css';

type Reader = {
  id: string;
  reads(): Promise<string[]>;
  acknowledge(id: number, revision: number): Promise<void>;
  acknowledgeAll(batch: ReadBatch): Promise<string[]>;
};
type Hooks = {
  menu: HTMLDialogElement;
  reader(): Reader | null;
  idle(): boolean;
  details(article: PublishedArticle): void;
  interrupt(): void;
  battleHint(): string;
  refreshMenu(): void;
};

let reader: Reader | null = null;
let read = new Set<string>();
export const publicUnread = ref(0);
export const releaseUnread = ref(0);
let scope = '';

function remember() {
  if (read.size > 128) {
    const live = new Set(releaseVersions());
    for (const article of bulletins()) if (article.id !== undefined) live.add(noticeKey(article));
    const tail = Array.from(read).slice(-128);
    read = new Set([...Array.from(read).filter(key => live.has(key)), ...tail]);
  }
  if (scope) save(scope, Array.from(read).join(','));
}

export function noticeRead(article: PublishedArticle) {
  return hasRead(article, read);
}

function countUnread() {
  releaseUnread.value = releaseVersions().filter(version => !read.has(version)).length;
  publicUnread.value = reader ? bulletins().filter(a => a.id !== undefined && !noticeRead(a)).length : 0;
}

export async function markEditionsRead(kind: PublicationKind, versions: string[]) {
  const owner = reader;
  const key = scope;
  for (let i = 0; i < versions.length; i += readBatchSize) {
    const batch = versions.slice(i, i + readBatchSize);
    const confirmed = owner ? await owner.acknowledgeAll({ kind, versions: batch }) : batch;
    if (owner?.id !== reader?.id || scope !== key) throw Error('账号已变更');
    for (const version of confirmed) read.add(version);
    remember();
    countUnread();
    if (confirmed.length !== batch.length) {
      void refreshAlerts();
      throw Error('通知已更新');
    }
  }
}

// Only T0 must be confirmed in the blocking dialog.
export async function markNoticeRead(article: PublishedArticle) {
  const owner = reader;
  if (article.priority === 'T0' || article.id === undefined)
    throw Error('请重新打开通知');
  if (owner) {
    await owner.acknowledge(article.id, article.revision);
    if (owner.id !== reader?.id) throw Error('账号已变更');
  }
  read.add(noticeKey(article));
  remember();
  countUnread();
}

let active = false;
export function alertActive() { return active; }

const popupShown = new Set<string>();
let deferredPopup: (() => void) | undefined;

// At startup, finish all priority reminders before showing ordinary popups.
export function afterPriority(show: () => void) {
  if (pending || active || document.getElementById('importantNotice')?.hasAttribute('open')) {
    deferredPopup = show;
  } else {
    deferredPopup = undefined;
    show();
  }
}

export function nextPopup() {
  if (!scope || active || pending || document.getElementById('importantNotice')?.hasAttribute('open')) return;
  const today = localDay();
  for (const article of bulletins()) {
    if (!article.id) continue;
    const key = scope + '.popup.' + noticeKey(article);
    if (popupShown.has(key) || !popupDue(article, noticeRead(article), pref(key, ''), today)) continue;
    popupShown.add(key);
    save(key, today);
    return article;
  }
}

let sync: (() => Promise<void>) | undefined;
let pending: Promise<void> | undefined;
let changed = false;
let retryFetch = 0;

async function briefly<T>(task: Promise<T>, ms: number) {
  let timer = 0;
  try {
    return await Promise.race([
      task.catch(() => null),
      new Promise<null>(resolve => { timer = window.setTimeout(() => resolve(null), ms); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// A push can overtake an earlier GET. Coalesce a burst into one trailing refresh.
export function refreshAlerts(push = true): Promise<void> {
  if (!sync) return Promise.resolve(); // The first load runs once the server is selected.
  if (pending) {
    if (push) changed = true;
    return pending;
  }
  clearTimeout(retryFetch);
  const refresh = sync;
  return pending = (async () => {
    try {
      do {
        push ||= changed;
        changed = false;
        const fresh = await loadPublications('notice');
        if (!changed) await refresh();
        if (push && !fresh && !changed) retryFetch = window.setTimeout(() => void refreshAlerts(false), 3000);
      } while (changed);
    } finally {
      pending = undefined;
      if (deferredPopup) afterPriority(deferredPopup);
    }
  })();
}

export function installBulletinGate(hooks: Hooks) {
  // Keep the existing menu (including results and forms) intact under a separate top layer.
  const dialog = document.createElement('dialog');
  dialog.id = 'priorityNotice';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', 'priorityTitle');
  dialog.innerHTML = '<article tabindex="0"><header>紧急通知</header><h2 id="priorityTitle"></h2>' +
    '<div class="priorityBody" id="urgentBody"></div></article><footer><span hidden></span>' +
    '<button type="button" class="secondary" aria-controls="urgentBody">查看详情</button>' +
    '<button type="button" class="primary" disabled></button></footer>';
  const toast = document.createElement('dialog');
  toast.id = 'importantNotice';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.innerHTML = '<header><svg aria-hidden="true"><use href="#bell"/></svg>重要通知</header>';
  document.body.append(dialog, toast);
  const article = dialog.querySelector('article')!;
  const hint = dialog.querySelector('span')!;
  const button = dialog.querySelector<HTMLButtonElement>('.primary')!;
  const expand = dialog.querySelector<HTMLButtonElement>('.secondary')!;
  const body = article.querySelector<HTMLElement>('.priorityBody')!;
  function expanded(full: boolean) {
    if (current?.priority !== 'T0') return;
    if (full) body.innerHTML = noticeBody(current.body);
    else body.textContent = noticeExcerpt(current.body);
    dialog.classList.toggle('expanded', full);
    expand.setAttribute('aria-expanded', String(full));
    expand.textContent = full ? '收起详情' : '查看详情';
    article.scrollTop = 0;
  }
  expand.onclick = () => expanded(!dialog.classList.contains('expanded'));
  let shown = new Set<string>();
  let current: Alert | undefined;
  let reading = new ReadingTime();
  let retry = 0, frame = 0;
  let focused = true;
  const visible = () => focused && !document.hidden && document.hasFocus() && !display.black;
  const pause = () => reading.pause();
  window.addEventListener('blur', () => { focused = false; pause(); });
  window.addEventListener('focus', () => { focused = true; });
  document.addEventListener('visibilitychange', pause);
  window.addEventListener('keydown', e => {
    if (!active) return;
    if (display.wire && boundAction(physicalKey(e)) === 'blackout') return pause();
    e.stopImmediatePropagation();
    if (e.key === 'Escape' || display.black || !(e.target instanceof Node && dialog.contains(e.target))) e.preventDefault();
  }, true);
  dialog.oncancel = e => e.preventDefault();
  dialog.onclick = e => e.stopPropagation();

  function raise() {
    if (typeof dialog.showModal === 'function') {
      if (dialog.open) dialog.close();
      dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
      document.body.classList.add('priorityOpen');
    }
    article.focus({ preventScroll: true });
  }
  new MutationObserver(() => {
    if (active && hooks.menu.open) raise();
  }).observe(hooks.menu, { attributes: true, attributeFilter: ['open'] });

  // A T1 preview never writes a read receipt. Remember its version separately so
  // a reconnect cannot redisplay it, but a later edit can still reach the player.
  function dismissPreview(details = false) {
    if (current?.priority !== 'T1') return;
    shown.add(noticeKey(current));
    save(scope + '.shown', Array.from(shown).slice(-128).join(','));
    if (details) hooks.details(current);
    present();
  }

  function update(now: number) {
    if (current?.until && Date.now() >= current.until) return present();
    if (current?.priority === 'T1') {
      if (!hooks.idle()) return present();
      const elapsed = reading.sample(now, visible());
      if (elapsed >= reading.duration) return dismissPreview();
      toast.style.setProperty('--remaining', String(1 - elapsed / reading.duration));
      frame = requestAnimationFrame(update);
      return;
    }
    const text = hooks.battleHint();
    if (hint.textContent !== text) {
      hint.hidden = !text;
      hint.textContent = text;
    }
    if (!reading.ready) {
      const elapsed = reading.sample(now, visible());
      const seconds = Math.max(1, Math.ceil((reading.duration - elapsed) / 1000));
      const label = reading.ready ? '我已阅读' : '请阅读 · ' + seconds + ' 秒';
      if (button.textContent !== label) button.textContent = label;
      button.disabled = !reading.ready;
      button.style.setProperty('--read', String(Math.min(1, elapsed / reading.duration)));
    }
    frame = requestAnimationFrame(update);
  }

  function present() {
    clearTimeout(retry);
    const waiting = outstanding(bulletins(), read, shown);
    const key = current && noticeKey(current);
    const previous = waiting.find(a => noticeKey(a) === key);
    // New urgent messages preempt a routine alert. An unrelated edit must not reset the clock.
    if (previous && previous.priority === waiting[0]?.priority &&
        (previous.priority === 'T0' || hooks.idle())) return;
    cancelAnimationFrame(frame);
    toast.removeAttribute('open');
    current = waiting[0];
    if (current?.priority === 'T1' && !hooks.idle()) {
      current = undefined;
      retry = window.setTimeout(present, 600); // Only wait locally while there is unread mail.
    }
    if (active && current?.priority !== 'T0') {
      active = false;
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      document.body.classList.remove('priorityOpen');
      hooks.interrupt();
    }
    if (!current) {
      if (deferredPopup) afterPriority(deferredPopup);
      return;
    }
    reading = new ReadingTime(current.priority);
    if (current.priority === 'T1') {
      toast.querySelector('button')?.remove();
      toast.append(noticeCard(current, () => dismissPreview(true)));
      toast.setAttribute('open', '');
      update(performance.now());
      return;
    }
    active = true;
    hooks.interrupt();
    dialog.dataset.priority = current.priority;
    article.querySelector('h2')!.textContent = current.title;
    expanded(false);
    raise();
    update(performance.now());
  }

  button.onclick = () => {
    if (current?.priority !== 'T0' || !reading.ready || !visible()) return;
    read.add(noticeKey(current));
    countUnread();
    remember();
    hooks.refreshMenu();
    void reader?.acknowledge(current.id, current.revision).catch(() => {});
    present();
  };

  return (restoring: Promise<unknown>) => {
    let starting = true, deferred = false;
    void restoring.then(() => {
      starting = false;
      window.addEventListener('card-access', () => {
        if (hooks.reader()?.id !== reader?.id) {
          publicUnread.value = releaseUnread.value = 0;
          reader = null;
          read.clear();
          shown.clear();
          scope = '';
        }
        void refreshAlerts();
      });
      if (deferred) void refreshAlerts();
    });
    sync = async () => {
      clearTimeout(retry);
      const notices = bulletins();
      const alerts = outstanding(notices, new Set());
      // T0 can interrupt a game already started while login recovery is still retrying.
      if (starting && alerts[0]?.priority === 'T0') await briefly(restoring, 500);
      else if (starting) await restoring;
      if (changed) return;
      if (starting && alerts.length) {
        deferred = true;
        if (alerts[0].priority !== 'T0') return;
      }
      const account = hooks.reader();
      const key = 'noticeRead.' + storageScope.profile + '/' + (account?.id ?? 'guest');
      if (scope !== key) {
        scope = key;
        read = new Set(String(pref(scope, '')).split(',').filter(v => /^\d+:\d+$/.test(v)));
        shown = new Set(String(pref(scope + '.shown', '')).split(',').filter(v => /^\d+:\d+$/.test(v)));
      }
      reader = account;
      if (account && (notices.some(a => a.id !== undefined) || releaseVersions().length)) {
        const remote = await briefly(account.reads(), 1500);
        if (changed || account.id !== hooks.reader()?.id) return;
        if (remote) {
          const known = new Set(remote);
          for (const id of known) read.add(id);
          for (const alert of alerts) {
            const id = noticeKey(alert);
            if (!known.has(id) && read.has(id)) void account.acknowledge(alert.id, alert.revision).catch(() => {});
          }
          remember();
        }
      }
      if (!changed) {
        countUnread();
        hooks.refreshMenu();
        present();
      }
    };
    return refreshAlerts(false);
  };
}
