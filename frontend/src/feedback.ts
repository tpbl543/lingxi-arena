import {
  messageLimits, suggestionCategories, suggestionStatuses, type InboxItem, type Suggestion,
} from '../../shared/accounts';
import { arenas } from '../../shared/maps';
import { modeNames } from '../../shared/modes';
import type { gameProfiles } from './accounts';
import { reader, readerItem } from './reader';
import './feedback.css';

type Profiles = Pick<typeof gameProfiles, 'mySuggestions' | 'submitSuggestion'>;
type Context = Pick<Suggestion, 'mode' | 'arena'>;

function place({ mode, arena }: Context) {
  return mode === 'lobby' ? '主页面' : modeNames[mode] + ' · ' + (arenas[arena]?.name || '未知地图');
}

function node<T extends keyof HTMLElementTagNameMap>(tag: T, text = '', classes = '') {
  const element = document.createElement(tag);
  element.textContent = text;
  element.className = classes;
  return element;
}

function date(created: number) {
  return new Date(created).toLocaleString('zh-CN', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

function status(item: InboxItem) {
  const tag = node('em', suggestionStatuses[item.status]);
  tag.dataset.status = item.status;
  return tag;
}

function details(item: InboxItem, follow: HTMLFormElement, refresh: () => void, receipt?: HTMLElement) {
  const page = node('article');
  page.id = 'suggestionDetail';
  const heading = node('div', '', 'suggestionHead');
  heading.append(status(item), node('span', '建议 #' + item.id));
  const toggle = node('button', '补充信息', 'secondary');
  const reload = node('button', '刷新对话', 'secondary');
  const update = () => {
    toggle.textContent = follow.hidden ? '补充信息' : '收起';
    toggle.setAttribute('aria-expanded', String(!follow.hidden));
  };
  update();
  toggle.onclick = () => {
    if (follow.querySelector('textarea')!.readOnly) return;
    follow.hidden = !follow.hidden;
    update();
    if (!follow.hidden) follow.querySelector('textarea')!.focus();
  };
  reload.onclick = () => { if (!follow.querySelector('textarea')!.readOnly) refresh(); };
  heading.append(toggle, reload);
  page.append(heading, follow);
  if (receipt) page.append(receipt);
  for (const reply of item.replies?.slice().reverse() ?? []) {
    const entry = node('section', '', 'suggestionReply');
    const mine = reply.author === 'player';
    entry.classList.toggle('mine', mine);
    entry.append(node('strong', mine ? '我的补充' : '管理员回复'), node('time', date(reply.created)), node('p', reply.body));
    page.append(entry);
  }
  const original = node('section', '', 'suggestionOriginal');
  original.append(node('h3', item.title), node('small', [item.category, place(item), date(item.created)].join('　·　')),
    node('p', item.content));
  page.append(original);
  return page;
}

function followUp(profiles: Profiles, id: number, sent: () => Promise<void>) {
  const form = node('form', '', 'suggestionForm followUp');
  form.id = 'suggestionForm';
  form.hidden = true;
  const body = node('textarea');
  body.rows = 3;
  body.maxLength = messageLimits.body;
  body.placeholder = '补充情况或回复管理员，请勿填写密码或找回码。';
  body.setAttribute('aria-label', '补充内容');
  body.required = true;
  const submit = node('button', '发送补充', 'primary');
  submit.type = 'submit';
  const status = node('p');
  status.setAttribute('role', 'status');
  form.append(body, status, submit);
  let last: { request: string; body: string; id: number } | undefined;
  form.onsubmit = async event => {
    event.preventDefault();
    const text = body.value.trim();
    if (submit.disabled) return;
    if (!text) { status.textContent = '请填写补充内容。'; return; }
    if (last?.body !== text) last = { request: crypto.randomUUID(), body: text, id };
    submit.disabled = body.readOnly = true;
    status.textContent = '正在发送…';
    try {
      await profiles.submitSuggestion(last);
      last = undefined;
      body.value = '';
      status.textContent = '';
      form.hidden = true;
      await sent();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '发送失败，请稍后重试。';
    } finally {
      submit.disabled = body.readOnly = false;
    }
  };
  return form;
}

function compose(profiles: Profiles, context: Context, online: boolean, submitted: (id: number) => void) {
  const form = node('form', '', 'suggestionForm');
  form.id = 'suggestionForm';
  form.innerHTML = '<p>建议会连同你的昵称发给管理员，不会公开。请勿填写密码或找回码。</p>' +
    '<div class="suggestionFields"><div><label for="suggestionCategory">建议类型</label><select id="suggestionCategory" required></select></div>' +
    '<div><label for="suggestionTitle">标题（2–60 字）</label>' +
    '<input id="suggestionTitle" maxlength="60" minlength="2" required placeholder="用一句话概括你的建议"></div></div>' +
    '<label for="suggestionContent">详细说明（至少 5 字）<span id="suggestionCount">0 / 1200</span></label>' +
    '<textarea id="suggestionContent" maxlength="1200" minlength="5" required rows="5" placeholder="遇到了什么问题？你希望怎样改进？"></textarea>' +
    '<p id="suggestionStatus" role="status"></p><button class="primary" type="submit">提交建议</button>';
  const status = form.querySelector('#suggestionStatus')!;
  const category = form.querySelector('select')!;
  for (const name of suggestionCategories) category.add(new Option(name, name));
  const title = form.querySelector('input')!;
  const content = form.querySelector('textarea')!;
  const count = form.querySelector('#suggestionCount')!;
  const submit = form.querySelector('button')!;
  if (context.mode !== 'lobby') {
    const hint = '随建议附上 ' + place(context) + (online ? '。联机对战仍在进行。' : '');
    form.prepend(node('p', hint, 'suggestionContext'));
  }
  const updateCount = () => { count.textContent = content.value.length + ' / ' + content.maxLength; };
  form.oninput = () => {
    updateCount();
    status.textContent = '';
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (submit.disabled) return;
    const source = context.mode === 'lobby' ? { mode: 'lobby', arena: -1 } as const :
      { mode: context.mode, arena: context.arena };
    const suggestion = { category: category.value, title: title.value.trim(), content: content.value.trim(), ...source };
    if (suggestion.title.length < title.minLength || suggestion.content.length < content.minLength) {
      status.textContent = '去掉首尾空白后，标题至少 2 个字，详细说明至少 5 个字。';
      return;
    }
    submit.disabled = category.disabled = title.readOnly = content.readOnly = true;
    status.textContent = '正在提交…';
    try {
      const result = await profiles.submitSuggestion(suggestion);
      form.reset();
      updateCount();
      status.textContent = '';
      submitted(result.id);
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '提交失败，请稍后重试。';
    } finally {
      submit.disabled = category.disabled = title.readOnly = content.readOnly = false;
    }
  };
  return form;
}

export function renderFeedback(root: HTMLElement, profiles: Profiles, context: Context, online: boolean, selectedId?: number) {
  const { tools, list, detail } = reader(root);
  const open = () => root.isConnected && !!root.closest('[open]');
  const create = node('button', '新建建议', 'primary');
  create.id = 'newSuggestion';
  tools.append(create);
  list.setAttribute('aria-label', '我的建议');
  const items = new Map<number, InboxItem>();
  const followUps = new Map<number, HTMLFormElement>();
  const versions = new Map<number, number>();
  async function refresh(id: number, sent = false) {
    const version = (versions.get(id) ?? 0) + 1;
    versions.set(id, version);
    const receipt = node('p', sent ? '补充已发送。' : '已刷新对话。');
    receipt.setAttribute('role', 'status');
    try {
      const item = (await profiles.mySuggestions(undefined, id)).suggestions[0];
      if (!item || item.id !== id) throw Error();
      if (!open() || versions.get(id) !== version) return;
      items.set(id, item);
      rows();
    } catch {
      receipt.textContent = (sent ? '补充已发送。' : '') + '暂时无法读取最新对话，请刷新。';
    }
    if (open() && selected === id && versions.get(id) === version) choose(items.get(id), receipt);
  }
  let selected: number | 'new' | undefined;
  let request = 0;
  // Switching to a previous conversation must not discard a draft or a failed submission.
  const draft = compose(profiles, context, online, id => {
    if (!open()) return;
    const receipt = node('p', '提交成功！建议编号 #' + id + '，感谢你的反馈。');
    receipt.id = 'suggestionStatus';
    receipt.setAttribute('role', 'status');
    if (selected === 'new') {
      selected = undefined;
      detail.replaceChildren(receipt);
    }
    void load(undefined, id, receipt);
  });
  function mark() {
    create.setAttribute('aria-pressed', String(selected === 'new'));
    for (const row of list.querySelectorAll<HTMLElement>('[data-suggestion-id]'))
      row.setAttribute('aria-pressed', String(Number(row.dataset.suggestionId) === selected));
  }
  function choose(item?: InboxItem, receipt?: HTMLElement) {
    selected = item?.id ?? 'new';
    if (item) {
      const form = followUps.get(item.id) ?? followUp(profiles, item.id, () => refresh(item.id, true));
      followUps.set(item.id, form);
      detail.replaceChildren(details(item, form, () => void refresh(item.id), receipt));
    } else detail.replaceChildren(draft);
    detail.scrollTop = 0;
    mark();
  }
  create.onclick = () => choose();
  const more = node('button', '加载更多', 'readerMore');
  more.id = 'moreSuggestions';
  const message = node('p');
  message.setAttribute('role', 'status');
  list.append(message, more);
  function rows() {
    const entries = [...items.values()].sort((a, b) => b.id - a.id).map(item => {
      const row = readerItem(item.title);
      row.dataset.suggestionId = String(item.id);
      const replies = item.replies?.length;
      row.prepend(status(item));
      row.append(node('small', date(item.created) + (replies ? ' · ' + replies + ' 条消息' : '')));
      row.onclick = () => choose(item);
      return row;
    });
    const top = list.scrollTop;
    list.replaceChildren(...entries, message, more);
    list.scrollTop = top;
    mark();
  }
  async function load(cursor?: number, target?: number, receipt?: HTMLElement) {
    const run = ++request;
    const active = () => run === request && open();
    message.textContent = '正在读取建议…';
    more.hidden = true;
    try {
      const page = await profiles.mySuggestions(cursor);
      if (!active()) return;
      // A notification may refer to a suggestion from much earlier than the first page.
      const extra = target && !page.suggestions.some(item => item.id === target)
        ? (await profiles.mySuggestions(undefined, target)).suggestions[0] : undefined;
      if (!active()) return;
      if (!cursor) items.clear();
      for (const item of page.suggestions) items.set(item.id, item);
      if (extra) items.set(extra.id, extra);
      const missing = target && !items.has(target);
      message.textContent = missing ? '未找到关联的建议。' : items.size ? '' : '还没有提交过建议。';
      more.hidden = !page.more;
      more.textContent = '加载更多';
      more.onclick = () => void load(page.suggestions.at(-1)?.id);
      rows();
      if (selected === undefined && !(missing && receipt)) {
        choose(target && !missing ? items.get(target) : page.suggestions[0], receipt);
        list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
      }
    } catch {
      if (!active()) return;
      message.textContent = '建议暂时无法读取。';
      more.hidden = false;
      more.textContent = '重新加载';
      more.onclick = () => void load(cursor, target, receipt);
      if (selected === undefined && !receipt && !target) choose();
    }
  }
  void load(undefined, selectedId);
}
