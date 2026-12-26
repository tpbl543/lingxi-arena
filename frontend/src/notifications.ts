import { ref } from 'vue';
import type { NotificationPage, PersonalNotice } from '../../shared/accounts';
import type { PublishedArticle } from '../../shared/publications';
import { bulletins, noticeBody } from './bulletins';
import { reader, readerItem, selectItem } from './reader';
import './notifications.css';

type Inbox = {
  loggedIn(): boolean;
  notifications(cursor?: number): Promise<NotificationPage>;
  readNotification(id: number): Promise<void>;
};

export const unreadCount = ref(0);
window.addEventListener('notification-count', event => {
  unreadCount.value = (event as CustomEvent<number>).detail;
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
  if (article.priority === 'T0') return 'T0 · 紧急通知';
  if (article.priority === 'T1') return 'T1 · 重要通知';
  return undefined;
}

function publicContent(detail: HTMLElement, article: PublishedArticle, signedIn: boolean, startup: boolean) {
  const { action, group, body } = article;
  const text = document.createElement('div');
  text.className = 'notificationBody';
  text.innerHTML = noticeBody(body);
  if (action === 'group') text.insertAdjacentHTML('afterbegin', groupInvite(group));
  const actions = document.createElement('div');
  actions.className = 'notificationActions';
  if (action === 'presence') actions.append(control('在线人数', 'presence'));
  if (action === 'changelog') actions.append(control('查看更新日志', 'changelog'));
  if (action === 'account' && !signedIn)
    actions.append(control('注册账号', 'register'), control('已有账号，登录', 'signIn'));
  if (startup) actions.append(control('进入游戏', 'back', 'primary'));
  detail.append(text, actions);
}

export function renderNotifications(root: HTMLElement, profile: Inbox, feedback: (id: number) => void, startup: boolean) {
  const { list, tools, detail } = reader(root);
  const all = control('全服', undefined, 'noticeTab');
  const personal = control('个人', undefined, 'noticeTab');
  tools.append(all, personal);
  const open = () => root.isConnected && !!root.closest('[open]');
  let privateTab = false;
  let selected: PublishedArticle | undefined;
  let request = 0;
  function count() {
    personal.textContent = unreadCount.value ? '个人 · ' + unreadCount.value : '个人';
  }
  function switchTab(target: boolean) {
    request++;
    privateTab = target;
    all.setAttribute('aria-pressed', String(!target));
    personal.setAttribute('aria-pressed', String(target));
    count();
    list.replaceChildren();
    detail.replaceChildren();
    detail.scrollTop = 0;
  }
  function globalNotices() {
    switchTab(false);
    // Newest first. Even a confirmed T0 or T1 remains available until withdrawn or expired.
    const notices = bulletins().reverse();
    if (!notices.length) {
      detail.textContent = '暂无全服通知';
      return;
    }
    const previous = selected && notices.find(a => a.id ? a.id === selected?.id : a.title === selected?.title);
    const welcome = startup && notices.find(a => !a.priority && a.action === 'group');
    const initial = previous || welcome || (startup && notices.find(a => !a.priority)) || notices[0];
    for (const article of notices) {
      const item = readerItem(article.title, label(article) ?? (article === notices[0] ? '最新' : undefined));
      item.dataset.priority = article.priority ?? 'basic';
      const select = () => {
        selected = article;
        selectItem(item, detail, article.title);
        publicContent(detail, article, profile.loggedIn(), startup);
      };
      item.onclick = select;
      list.append(item);
      if (article === initial) select();
    }
  }

  function privateItem(note: PersonalNotice) {
    const time = new Date(note.created).toLocaleString('zh-CN', { hour12: false });
    const item = readerItem(note.title);
    const preview = document.createElement('span');
    preview.className = 'noticePreview';
    preview.textContent = note.body;
    item.append(preview);
    item.classList.toggle('unread', !note.read);
    const stamp = document.createElement('small');
    stamp.textContent = time;
    item.append(stamp);
    list.append(item);
    async function select() {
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
      if (note.read) return;
      note.read = true;
      try {
        await profile.readNotification(note.id);
        item.classList.remove('unread');
        count();
      } catch {
        note.read = false;
        if (body.isConnected) body.after('已读状态未同步，请重新选择这条通知。');
      }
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
      count();
      status.remove();
      const select = page.notifications.map(privateItem);
      if (!cursor) {
        if (!select.length) detail.textContent = '暂无个人通知';
        else void select[Math.max(0, page.notifications.findIndex(item => !item.read))]();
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
    switchTab(true);
    if (!profile.loggedIn()) {
      detail.append('登录后即可查看个人通知和建议回复。');
      detail.append(document.createElement('br'), control('登录 / 注册账号', 'signIn'));
      return;
    }
    void load();
  }
  all.onclick = globalNotices;
  personal.onclick = personalNotices;
  root.addEventListener('publications', () => {
    if (open() && !privateTab) globalNotices();
  });
  if (!startup && profile.loggedIn() && unreadCount.value) personalNotices();
  else globalNotices();
}
