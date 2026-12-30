import { ref } from 'vue';
import type { PublishedArticle } from '../../shared/publications';
import { bulletins, loadPublications, noticeBody } from './bulletins';
import { hasRead, localDay, noticeKey, outstanding, ReadingTime, type Alert } from './bulletin-policy';
import { storageScope } from './config';
import { pref, save } from './preferences';
import { display } from './render/display';
import './bulletin-gate.css';

type Reader = {
  id: string;
  reads(): Promise<string[]>;
  acknowledge(id: number, revision: number): Promise<void>;
};
type Hooks = {
  menu: HTMLDialogElement;
  reader(): Reader | null;
  idle(): boolean;
  interrupt(): void;
  battleHint(): string;
  refreshMenu(): void;
};

let reader: Reader | null = null;
let read = new Set<string>();
export const publicUnread = ref(0);

export function noticeRead(article: PublishedArticle) {
  return hasRead(article, read);
}

function countUnread() {
  publicUnread.value = reader ? bulletins().filter(a => a.id !== undefined && !noticeRead(a)).length : 0;
}

// Priority notices always require the foreground timer in the blocking dialog.
export async function markBasicRead(article: PublishedArticle) {
  const owner = reader;
  if (!owner || article.priority || article.id === undefined) throw Error('请重新打开通知');
  await owner.acknowledge(article.id, article.revision);
  if (owner.id !== reader?.id) throw Error('账号已变更');
  read.add(noticeKey(article));
  countUnread();
}

let active = false;
export function alertActive() { return active; }

export function dailyBulletin() {
  if (active || pending || !bulletins().some(a => !a.priority && !noticeRead(a))) return false;
  const key = 'noticeDay.' + storageScope.profile;
  const today = localDay();
  if (pref(key, '') === today) return false;
  save(key, today);
  return true;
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
    }
  })();
}

export function installBulletinGate(hooks: Hooks) {
  // Keep the existing menu (including results and forms) intact under a separate top layer.
  const dialog = document.createElement('dialog');
  dialog.id = 'priorityNotice';
  dialog.setAttribute('role', 'alertdialog');
  dialog.setAttribute('aria-labelledby', 'priorityTitle');
  dialog.innerHTML = '<article tabindex="0"><header></header><h2 id="priorityTitle"></h2>' +
    '<div class="priorityBody"></div></article><footer><span hidden></span>' +
    '<button type="button" class="primary" disabled></button></footer>';
  document.body.append(dialog);
  const article = dialog.querySelector('article')!;
  const hint = dialog.querySelector('span')!;
  const button = dialog.querySelector('button')!;
  let scope = '';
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
    if (e.code === 'F8' && display.wire) return pause();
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
    if (current && hooks.menu.open) raise();
  }).observe(hooks.menu, { attributes: true, attributeFilter: ['open'] });

  function update(now: number) {
    if (current?.until && Date.now() >= current.until) return present();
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
    const waiting = outstanding(bulletins().reverse(), read);
    const key = current && noticeKey(current);
    const previous = waiting.find(a => noticeKey(a) === key);
    // New urgent messages preempt a routine alert. An unrelated edit must not reset the clock.
    if (previous && previous.priority === waiting[0]?.priority) return;
    cancelAnimationFrame(frame);
    current = waiting[0];
    if (current?.priority === 'T1' && !hooks.idle()) {
      current = undefined;
      retry = window.setTimeout(present, 600); // Only wait locally while there is unread mail.
    }
    if (!current) {
      if (!active) return;
      active = false;
      if (typeof dialog.close === 'function') dialog.close();
      else dialog.removeAttribute('open');
      document.body.classList.remove('priorityOpen');
      hooks.interrupt();
      return;
    }
    active = true;
    hooks.interrupt();
    reading = new ReadingTime(current.priority);
    dialog.dataset.priority = current.priority;
    article.querySelector('header')!.textContent = current.priority === 'T0' ? '紧急通知' : '重要通知';
    article.querySelector('h2')!.textContent = current.title;
    article.querySelector('.priorityBody')!.innerHTML = noticeBody(current.body);
    article.scrollTop = 0;
    raise();
    update(performance.now());
  }

  function remember() {
    save(scope, Array.from(read).slice(-128).join(','));
  }
  button.onclick = () => {
    if (!current || !reading.ready || !visible()) return;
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
          publicUnread.value = 0;
          reader = null;
          read.clear();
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
      }
      reader = account;
      if (account && notices.some(a => a.id !== undefined)) {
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
