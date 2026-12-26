import {
  suggestionCategories, suggestionStatuses, type InboxItem, type Suggestion,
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

function details(item: InboxItem, receipt?: HTMLElement) {
  const page = node('article');
  page.id = 'suggestionDetail';
  const heading = node('div', '', 'suggestionHead');
  heading.append(status(item), node('span', '建议 #' + item.id));
  page.append(heading);
  if (receipt) page.append(receipt);
  for (const reply of item.replies?.slice().reverse() ?? []) {
    const entry = node('section', '', 'suggestionReply');
    entry.append(node('strong', '管理员回复'), node('time', date(reply.created)), node('p', reply.body));
    page.append(entry);
  }
  const original = node('section', '', 'suggestionOriginal');
  original.append(node('h3', item.title), node('small', [item.category, place(item), date(item.created)].join('　·　')),
    node('p', item.content));
  page.append(original);
  return page;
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
    detail.replaceChildren(item ? details(item, receipt) : draft);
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
      row.append(node('small', date(item.created) + (replies ? ' · ' + replies + ' 条回复' : '')));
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
