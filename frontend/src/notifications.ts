import { renderPoll, type PollAccess } from './notice-poll';
import { computed, ref } from 'vue';
import type { NotificationPage, PersonalNotice } from '../../shared/accounts';
import type { PublishedArticle } from '../../shared/publications';
import { articleMarkup } from '../../shared/publication-markdown';
import { markEditionsRead, markNoticeRead, noticeRead, publicUnread, releaseUnread } from './bulletin-gate';
import { noticeKey } from './bulletin-policy';
import { bulletins, loadPublications, noticeBody, releases, releaseVersions } from './bulletins';
import { reader, readerItem, selectItem } from './reader';
import './notifications.css';

type Inbox = PollAccess & {
  loggedIn(): boolean;
  notifications(cursor?: number): Promise<NotificationPage>;
  readNotification(id: number): Promise<void>;
  readNotificationsThrough(through: number): Promise<void>;
};

export const personalUnread = ref(0);
export const unreadCount = computed(() => personalUnread.value + publicUnread.value + releaseUnread.value);
window.addEventListener('notification-count', event => {
  personalUnread.value = (event as CustomEvent<number>).detail;
});

export function groupInvite(group = bulletins().find(a => a.action === 'group')?.group) {
  if (!group) return '';
  return '<div class="groupInvite"><div><span>内测 QQ 群</span><strong>' +
    group + '</strong></div><button type="button" data-action="copyGroup" aria-live="polite">复制群号</button></div>';
}

function control(text: string, action?: string, css = 'secondary') {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  if (action) button.dataset.action = action;
  button.className = css;
  return button;
}

function label(article: PublishedArticle) {
  if (article.action === 'poll') return '单选投票';
  if (article.priority === 'T0') return 'T0 · 紧急通知';
  if (article.priority === 'T1') return 'T1 · 重要通知';
  return undefined;
}

export function noticeExtra(detail: HTMLElement, article: PublishedArticle, profile: PollAccess, onVoted?: () => void) {
  if (article.action === 'poll') renderPoll(detail, article, profile, onVoted ?? (() => {
    // The popup has no receipt button. A later result refresh can retry a failed receipt.
    if (article.priority !== 'T0' && !noticeRead(article)) void markNoticeRead(article).catch(() => {});
  }));
  if (article.action === 'group') detail.insertAdjacentHTML('beforeend', groupInvite(article.group));
  if (article.action === 'copy' && article.copy) {
    const row = document.createElement('div');
    row.className = 'groupInvite copyText';
    const value = document.createElement('strong');
    value.textContent = article.copy;
    row.append(value, control('复制文本', 'copyGroup'));
    detail.append(row);
  }
}

function publicContent(detail: HTMLElement, article: PublishedArticle, profile: Inbox, openLog: () => void, onVoted?: () => void) {
  const { action, body } = article;
  const text = document.createElement('div');
  text.className = 'notificationBody';
  text.innerHTML = noticeBody(body);
  noticeExtra(text, article, profile, onVoted);
  const actions = document.createElement('div');
  actions.className = 'notificationActions';
  if (action === 'presence') actions.append(control('在线人数', 'presence'));
  if (action === 'changelog') {
    const link = control('查看更新日志');
    link.onclick = openLog;
    actions.append(link);
  }
  if (action === 'account' && !profile.loggedIn())
    actions.append(control('注册账号', 'register'), control('已有账号，登录', 'signIn'));
  detail.append(text, actions);
}

export function renderNotifications(root: HTMLElement, profile: Inbox, feedback: (id: number) => void, target?: PublishedArticle) {
  const { list, tools, detail } = reader(root);
  const all = control('全服', undefined, 'noticeTab');
  const personal = control('个人', undefined, 'noticeTab');
  const log = control('更新日志', undefined, 'noticeTab');
  tools.append(all, personal, log);
  const markAll = control('全部已读', undefined, 'markAllRead');
  const message = document.createElement('span');
  message.className = 'readStatus';
  message.setAttribute('role', 'status');
  root.parentElement!.querySelector('#menuTitle')!.append(markAll, message);
  const footer = document.createElement('footer');
  footer.className = 'noticeFooter';
  root.append(footer);
  const open = () => root.isConnected && !!root.closest('[open]');
  let tab = all;
  let selectedRelease: PublishedArticle | undefined;
  let loadedVersions: string | undefined;
  let selected = target;
  let request = 0;
  let through = 0;
  let saving = false;
  // Keep the article, selection and scroll position intact while updating its receipt.
  let pending = new Map<string | number, () => void>();
  function count() {
    for (const [button, unread] of [[all, publicUnread], [personal, personalUnread], [log, releaseUnread]] as const) {
      button.classList.toggle('pending', unread.value > 0);
      button.setAttribute('aria-description', unread.value ? unread.value + ' 条未读' : '暂无未读');
    }
    markAll.title = '仅标记「' + tab.textContent + '」栏目的未读消息';
    markAll.textContent = saving ? '同步中…' : '全部已读';
    markAll.disabled = saving || (tab === personal ? !through || !personalUnread.value : !pending.size);
  }
  markAll.onclick = async () => {
    if (markAll.disabled) return;
    const source = tab;
    const boundary = through;
    const keys = [...pending.keys()].filter((key): key is string => typeof key === 'string');
    saving = true;
    message.textContent = '';
    count();
    try {
      if (source === personal) await profile.readNotificationsThrough(boundary);
      else await markEditionsRead(source === log ? 'release' : 'notice', keys);
      if (open() && source === tab) {
        if (source === personal) {
          for (const [id, confirm] of pending) if (typeof id === 'number' && id <= boundary) confirm();
          if (through === boundary) through = 0;
        } else {
          for (const key of keys) pending.get(key)?.();
        }
      }
    } catch {
      if (open() && source === tab) message.textContent = '未完成，请重试';
    } finally {
      saving = false;
      count();
    }
  };
  // Each item owns its button so changing the selection during an in-flight
  // confirmation cannot accidentally mark the next item or lose a failed retry.
  function readAction(item: HTMLButtonElement, key: string | number, read: boolean, save?: () => Promise<void>) {
    const receipts = pending;
    const mark = control('', undefined, 'markRead');
    const error = document.createElement('span');
    error.setAttribute('role', 'status');
    function paint() {
      item.classList.toggle('unread', !read);
      item.setAttribute('aria-description', read ? '已读' : '未读');
      mark.classList.toggle('pending', !read);
      mark.disabled = read || !save;
      mark.textContent = read ? '已读' : save ? '标为已读' : '返回主页面后确认';
    }
    function confirm() {
      read = true;
      receipts.delete(key);
      error.textContent = '';
      paint();
    }
    if (!read && save) receipts.set(key, confirm);
    paint();
    async function submit() {
      if (!save || mark.disabled || saving) return;
      error.textContent = '';
      mark.disabled = true;
      mark.textContent = '同步中…';
      try {
        await save();
        confirm();
        count();
      } catch {
        if (!read) error.textContent = '未同步，请重试或重新打开通知。';
      } finally {
        paint();
      }
    }
    mark.onclick = submit;
    return { show: () => footer.replaceChildren(error, mark), submit };
  }
  function switchTab(target: HTMLButtonElement) {
    request++;
    tab = target;
    through = 0;
    pending = new Map();
    message.textContent = '';
    for (const button of [all, personal, log]) button.setAttribute('aria-pressed', String(button === tab));
    root.classList.toggle('releaseLog', tab === log);
    detail.classList.toggle('releaseBody', tab === log);
    count();
    list.replaceChildren();
    detail.replaceChildren();
    footer.replaceChildren();
    detail.scrollTop = 0;
  }
  function globalNotices() {
    switchTab(all);
    // Follow the administrator's display order. Even a confirmed T0 or T1 remains available until withdrawn or expired.
    const notices = bulletins();
    if (!notices.length) {
      detail.textContent = '暂无全服通知';
      return;
    }
    const previous = selected && notices.find(a => a.id ? a.id === selected?.id : a.title === selected?.title);
    const initial = previous || notices.find(a => a.priority === 'T1' && !noticeRead(a)) ||
      notices.find(a => !a.priority && !noticeRead(a)) || notices[0];
    for (const article of notices) {
      const item = readerItem(article.title, label(article));
      item.dataset.priority = article.priority ?? 'basic';
      const mark = article.id !== undefined
        ? readAction(item, noticeKey(article), noticeRead(article), article.priority === 'T0' ? undefined : () => markNoticeRead(article))
        : undefined;
      const select = () => {
        selected = article;
        selectItem(item, detail, article.title);
        publicContent(detail, article, profile, showLog, mark?.submit);
        footer.replaceChildren();
        mark?.show();
      };
      item.onclick = select;
      list.append(item);
      if (article === initial) select();
    }
    count();
  }

  async function showLog() {
    switchTab(log);
    const key = request;
    const versions = releaseVersions().join(',');
    if (versions !== loadedVersions) {
      detail.textContent = '正在读取更新日志…';
      const fresh = await loadPublications('release');
      if (!open() || key !== request) return;
      if (fresh) loadedVersions = versions;
    }
    const entries = releases();
    const previous = selectedRelease && entries.find(a => a.id ? a.id === selectedRelease?.id : a.title === selectedRelease?.title);
    const initial = previous ?? entries.find(a => a.id && !noticeRead(a)) ?? entries[0];
    detail.replaceChildren();
    if (!initial) detail.textContent = '暂无更新日志';
    for (const article of entries) {
      const item = readerItem(article.title, article === entries[0] ? '最新' : undefined);
      const mark = article.id === undefined ? undefined
        : readAction(item, noticeKey(article), noticeRead(article), () => markNoticeRead(article));
      const select = () => {
        selectedRelease = article;
        selectItem(item, detail, article.title);
        detail.insertAdjacentHTML('beforeend', articleMarkup('release', article));
        footer.replaceChildren();
        mark?.show();
      };
      item.onclick = select;
      list.append(item);
      if (article === initial) select();
    }
    count();
  }

  function privateItem(note: PersonalNotice) {
    const time = new Date(note.created).toLocaleString('zh-CN', { hour12: false });
    const item = readerItem(note.title);
    const preview = document.createElement('span');
    preview.className = 'noticePreview';
    preview.textContent = note.body;
    item.append(preview);
    const mark = readAction(item, note.id, note.read, () => profile.readNotification(note.id));
    const stamp = document.createElement('small');
    stamp.textContent = time;
    item.append(stamp);
    list.append(item);
    function select() {
      selectItem(item, detail, note.title);
      const body = document.createElement('p');
      body.className = 'privateBody';
      body.textContent = note.body;
      detail.append(body);
      const id = note.suggestionId;
      if (id) {
        const view = control('查看原建议');
        view.onclick = () => feedback(id);
        detail.append(view);
      }
      mark.show();
    }
    item.onclick = select;
    return select;
  }

  async function load(cursor?: number) {
    const key = ++request;
    const status = document.createElement('p');
    status.textContent = '正在读取…';
    list.append(status);
    try {
      const page = await profile.notifications(cursor);
      if (!open() || key !== request) return;
      if (!cursor) through = page.notifications[0]?.id ?? 0;
      count();
      status.remove();
      const select = page.notifications.map(privateItem);
      if (!cursor) {
        if (!select.length) detail.textContent = '暂无个人通知';
        else select[Math.max(0, page.notifications.findIndex(item => !item.read))]();
      }
      if (page.more && page.notifications.length) {
        const more = control('加载更多', undefined, 'readerMore');
        more.onclick = () => {
          more.remove();
          void load(page.notifications.at(-1)!.id);
        };
        list.append(more);
      }
    } catch {
      if (!open() || key !== request) return;
      status.textContent = '未能读取个人通知';
      const retry = control('重新加载', undefined, 'readerMore');
      retry.onclick = () => {
        status.remove();
        retry.remove();
        void load(cursor);
      };
      list.append(retry);
    }
  }
  function personalNotices() {
    switchTab(personal);
    if (!profile.loggedIn()) {
      detail.append('登录后即可查看个人通知和建议回复。');
      detail.append(document.createElement('br'), control('登录 / 注册账号', 'signIn'));
      return;
    }
    void load();
  }
  all.onclick = globalNotices;
  personal.onclick = personalNotices;
  log.onclick = showLog;
  root.addEventListener('publications', () => {
    if (!open()) return;
    if (tab === all) globalNotices();
    else if (tab === log) void showLog();
    else count();
  });
  if (!target && profile.loggedIn() && personalUnread.value) personalNotices();
  else if (!target && releaseUnread.value && !publicUnread.value) void showLog();
  else globalNotices();
}
