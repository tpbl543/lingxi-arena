import { releaseMarkdown } from '../../shared/publication-markdown';
import { publicationPoll, type AdminEdition } from './publication-poll';
import { openVoteLog } from './vote-log';
import { publicationEditor } from './publication-editor';
import {
  articleBytes,
  articleLines,
  inWindow,
  noticeActions,
  popupOptions,
  validArticle,
  type Article,
  type Edition,
  type IndexEntry,
  type PublicationKind,
} from '../../shared/publications';

type Request = <T>(path: string, body?: object) => Promise<T>;
type History = { entries: Pick<IndexEntry, 'revision' | 'title' | 'updated' | 'visible' | 'priority'>[]; more: boolean };
const input = (id: string) => document.getElementById('pub' + id) as HTMLInputElement;
const el = (id: string) => document.getElementById('pub' + id)!;
const date = (t?: number) =>
  t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

function item(title: string, detail: string, selected: boolean) {
  const button = document.createElement('button');
  const name = document.createElement('strong');
  const meta = document.createElement('span');
  name.textContent = title;
  meta.textContent = detail;
  button.append(name, meta);
  button.setAttribute('aria-pressed', String(selected));
  return button;
}

const delivery = {
  basic: '按列表顺序展示，可在打开游戏时自动弹出。',
  T1: '主页面空闲时提醒 1 秒后自动收起。点击可查看详情，收起不标为已读。',
  T0: '立即打断对局操作，联机对局仍在进行。阅读超过 5 秒后可关闭。',
};

export function publicationPanel(request: Request, run: (task: () => Promise<void>) => void) {
  const form = el('Form') as HTMLFormElement;
  const action = el('Action') as HTMLSelectElement;
  const levels = form.querySelectorAll<HTMLInputElement>('[name=priority]');
  function priority() {
    const value = form.querySelector<HTMLInputElement>('[name=priority]:checked')?.value;
    return value === 'T0' || value === 'T1' ? value : undefined;
  }
  const tabs = document.querySelectorAll<HTMLButtonElement>('#publications [data-kind]');
  for (const [key, label] of Object.entries(noticeActions)) action.add(new Option(label, key));
  const popup = el('Popup') as HTMLSelectElement;
  for (const [key, label] of Object.entries(popupOptions)) popup.add(new Option(label, key));
  let order: number[] = [];
  let kind: PublicationKind = 'notice';
  const poll = publicationPoll();
  const editor = publicationEditor(form, () => kind, draft);
  let current: AdminEdition | undefined;
  let viewing: Edition | undefined;
  let dirty = false,
    busy = false,
    loaded = false;
  const label = () => (kind === 'notice' ? '全服通知' : '更新日志');
  const discard = () => !dirty || confirm('舍弃尚未保存的修改？');
  function task(work: () => Promise<void>) {
    run(async () => {
      if (busy) return;
      busy = true;
      form.inert = true;
      el('Status').textContent = '';
      try {
        await work();
      } finally {
        busy = false;
        form.inert = false;
      }
    });
  }
  function controls() {
    el('GroupField').hidden = action.value !== 'group';
    const level = priority() ?? 'basic';
    el('PollField').hidden = action.value !== 'poll';
    el('CopyField').hidden = action.value !== 'copy';
    el('PopupField').hidden = level !== 'basic';
    el('RepeatField').hidden = level !== 'basic' || popup.value === 'off';
    el('Order').hidden = kind !== 'notice';
    const index = current ? order.indexOf(current.id) : -1;
    input('Up').disabled = index <= 0;
    input('Down').disabled = index < 0 || index + 1 >= order.length;
    if (el('Delivery').dataset.level !== level) {
      el('Delivery').dataset.level = level;
      el('Delivery').textContent = delivery[level];
    }
    el('Save').textContent = viewing
      ? '恢复此版本'
      : input('Visible').checked
        ? '保存并发布'
        : '保存为不公开';
  }
  function edit(old?: Edition) {
    viewing = old;
    const row = old ?? current;
    const a = row?.content;
    const notice = kind === 'notice';
    el('Heading').textContent = (old ? '查看历史' : row ? '编辑' : '新增') + label();
    el('Notice').hidden = !notice;
    el('Hint').textContent = notice ? '正文 · 实时预览' : '用空行分段，输入 1. 加空格创建有序列表';
    input('Title').value = a?.title ?? '';
    input('Body').value = !a ? '' : notice ? a.body : releaseMarkdown(a);
    input('Copy').value = a?.copy ?? '';
    popup.value = a?.popup ?? 'off';
    input('Repeat').checked = !!a?.repeatRead;
    input('Group').value = a?.group ?? '';
    for (const level of levels) level.checked = level.value === (a?.priority ?? '');
    action.value = a?.action ?? 'none';
    input('From').value = date(a?.from);
    input('Until').value = date(a?.until);
    input('Visible').checked = row?.visible ?? true;
    for (const field of form.querySelectorAll<HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement>(
      'textarea,input,select',
    )) {
      if (field.id === 'pubSync') continue;
      if (
        field instanceof HTMLSelectElement ||
        (field instanceof HTMLInputElement && (field.type === 'checkbox' || field.type === 'radio'))
      )
        field.disabled = !!old;
      else field.readOnly = !!old;
    }
    poll.reset(row, !!old);
    if (current?.counts?.some(n => n > 0)) action.disabled = true;
    for (const btn of el('History').querySelectorAll('button'))
      btn.setAttribute('aria-pressed', String(btn.dataset.revision === String(row?.revision)));
    el('Reset').textContent = old ? '返回当前版本' : '舍弃修改';
    dirty = false;
    editor.reset();
    controls();
  }
  async function history(before?: number) {
    const id = current?.id;
    if (!id) return;
    const path = 'publications?id=' + id;
    const { entries, more } = await request<History>(path + '&history' + (before ? '&before=' + before : ''));
    for (const e of entries) {
      const b = item(
        'V' + e.revision,
        date(e.updated).replace('T', ' '),
        current?.revision === e.revision,
      );
      b.title = [e.priority, e.visible ? '公开' : '不公开', e.title].filter(Boolean).join(' · ');
      b.dataset.revision = String(e.revision);
      b.onclick = () =>
        task(async () => {
          if (!discard()) return;
          if (e.revision === current?.revision) edit();
          else edit(await request<Edition>(path + '&revision=' + e.revision));
        });
      el('History').append(b);
    }
    el('More').hidden = !more;
    el('More').onclick = () => task(() => history(entries.at(-1)?.revision));
  }
  async function select(id?: number) {
    current = id ? await request<AdminEdition>('publications?id=' + id) : undefined;
    for (const b of el('List').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.id === String(id)));
    el('History').replaceChildren();
    el('More').hidden = true;
    edit();
    await history();
  }
  const search = input('Search');
  search.oninput = () => {
    const term = search.value.trim().toLowerCase();
    for (const button of el('List').querySelectorAll('button'))
      button.hidden = !button.title.toLowerCase().includes(term);
  };
  async function load(next: PublicationKind, id?: number) {
    const rows = await request<IndexEntry[]>('publications?kind=' + next);
    if (next !== kind) search.value = '';
    kind = next;
    order = rows.map(row => row.id);
    for (const b of tabs) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
    el('New').textContent = '新增' + label();
    el('ListTitle').textContent = label() + '列表';
    const list = el('List');
    list.replaceChildren();
    const now = Date.now();
    for (const row of rows) {
      const status = !row.visible
        ? '未公开'
        : row.from && row.from > now
          ? '待展示'
          : row.until && row.until <= now
            ? '已结束'
            : '展示中';
      const b = item(row.title, row.action === 'poll' ? '投票 · ' + status : status, false);
      b.title = row.title;
      if (row.priority) {
        const level = document.createElement('em');
        level.textContent = row.priority;
        b.dataset.level = row.priority;
        b.prepend(level);
      }
      if (row.visible && inWindow(row, now)) b.classList.add('published');
      b.dataset.id = String(row.id);
      b.onclick = () =>
        task(async () => {
          if (discard()) await select(row.id);
        });
      list.append(b);
    }
    if (!rows.length) list.textContent = '暂无内容';
    search.dispatchEvent(new Event('input'));
    await select(id ?? rows.find((r) => r.visible && inWindow(r, now))?.id ?? rows[0]?.id);
    loaded = true;
  }
  el('Votes').onclick = () => { if (current) openVoteLog(current, request); };
  for (const direction of ['up', 'down']) {
    el(direction === 'up' ? 'Up' : 'Down').onclick = () => task(async () => {
      if (!current || !discard()) return;
      const id = current.id;
      const neighbor = order[order.indexOf(id) + (direction === 'up' ? -1 : 1)];
      if (!neighbor) return;
      await request('publications', { action:'move', direction, id, neighbor });
      await load('notice', id);
      el('List').querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
      el('Status').textContent = '顺序已保存';
    });
  }
  for (const b of tabs)
    b.onclick = () =>
      task(async () => {
        if (discard()) await load(b.dataset.kind as PublicationKind);
      });
  el('New').onclick = () =>
    task(async () => {
      if (discard()) await select();
    });
  el('Reload').onclick = () =>
    task(async () => {
      if (discard()) await load(kind, current?.id);
    });
  el('Reset').onclick = () => {
    if (discard()) edit();
  };
  window.addEventListener('beforeunload', event => {
    if (dirty) event.preventDefault();
  });
  form.oninput = event => {
    if (event.target === input('Sync')) return;
    dirty = true;
    el('Status').textContent = '尚未保存';
    controls();
  };
  function draft(): Article {
    if (viewing) return viewing.content;
    const content: Article = { title: input('Title').value.trim(), body: input('Body').value };
    if (kind === 'notice') {
      const level = priority();
      if (level) content.priority = level;
      content.action = action.value as Article['action'];
      if (!level && popup.value !== 'off') {
        content.popup = popup.value as Article['popup'];
        if (input('Repeat').checked) content.repeatRead = true;
      }
      if (action.value === 'poll') content.options = poll.values();
      if (action.value === 'copy') content.copy = input('Copy').value.trim();
      if (action.value === 'group') content.group = input('Group').value.trim();
      if (input('From').value) content.from = Date.parse(input('From').value);
      if (input('Until').value) content.until = Date.parse(input('Until').value);
    } else {
      content.format = 'markdown';
    }
    return content;
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    task(async () => {
      const article = draft();
      if (article.options && (article.options.length < 2 || article.options.length > 10 ||
          new Set(article.options).size !== article.options.length || article.options.some(v => !v || v.length > 60)))
        throw Error('请填写 2–10 个不同的选项，每项最多 60 字。');
      if (article.action === 'copy' && !article.copy) throw Error('请填写可复制文本。');
      if (!validArticle(kind, article))
        throw Error(`检查标题、正文、群号和时间范围。正文最多 ${articleLines} 行，整篇最多 ${articleBytes} 字节。`);
      const visible = viewing?.visible ?? input('Visible').checked;
      const level = visible && article.priority;
      const prompts = [];
      if (viewing) prompts.push('将恢复所选内容和公开状态，原有历史记录会保留。');
      if (level && (!article.until || article.until > Date.now())) {
        prompts.push(level + ' 全服通知生效后，' + delivery[level]);
        if (current?.visible && current.content.priority) prompts.push('已读过旧通知的玩家也将再次收到提醒。');
      }
      if (prompts.length) {
        prompts.push(viewing ? '确认恢复？' : '确认发布？');
        if (!confirm(prompts.join('\n'))) return;
      }
      const saved = await request<{ id: number; deliveryPending?: boolean }>('publications', {
        id: current?.id,
        revision: current?.revision,
        kind,
        visible,
        content: article,
      });
      dirty = false;
      await load(kind, saved.id);
      el('Status').textContent = saved.deliveryPending ? '已保存，但未能通知大厅。请检查服务状态。' : '已保存';
    });
  };
  return async () => {
    if (!loaded || (!dirty && !viewing)) task(() => load(kind, current?.id));
  };
}
