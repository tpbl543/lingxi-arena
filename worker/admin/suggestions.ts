import { suggestionCategories, suggestionStatuses, type InboxItem } from '../../shared/accounts';
import { stamp } from './trend';
import { openNotification } from './notifications';

type Item = Omit<InboxItem, 'mode' | 'arena'> & { context: string };
type Page = { suggestions: Item[]; more: boolean };

function addStatuses(select: HTMLSelectElement) {
  for (const [status, label] of Object.entries(suggestionStatuses)) select.add(new Option(label, status));
}

export function suggestionPanel(
  request: <T>(route: string, body?: object) => Promise<T>,
  run: (task: () => Promise<void>) => void,
) {
  const panel = document.getElementById('suggestions')!;
  const filter = panel.querySelector<HTMLSelectElement>('#suggestionFilter')!;
  const refresh = panel.querySelector<HTMLButtonElement>('#refreshSuggestions')!;
  const more = panel.querySelector<HTMLButtonElement>('#moreSuggestions')!;
  const message = panel.querySelector<HTMLElement>('#suggestionStatus')!;
  const list = panel.querySelector<HTMLTableSectionElement>('#suggestionRows')!;
  let before = 0;
  addStatuses(filter);
  const editor = panel.querySelector<HTMLFormElement>('#suggestionEditor')!;
  const toggle = panel.querySelector<HTMLButtonElement>('#newSuggestion')!;
  const category = editor.querySelector<HTMLSelectElement>('[name=category]')!;
  for (const label of suggestionCategories) category.add(new Option(label, label));
  addStatuses(editor.querySelector('[name=status]')!);
  toggle.onclick = () => {
    editor.hidden = !editor.hidden;
    toggle.textContent = editor.hidden ? '添加建议' : '收起';
    toggle.setAttribute('aria-expanded', String(!editor.hidden));
    if (!editor.hidden) editor.querySelector('input')!.focus();
  };
  editor.onsubmit = event => {
    event.preventDefault();
    if (refresh.disabled) return;
    const data = Object.fromEntries(new FormData(editor));
    run(async () => {
      busy(true);
      try {
        await request('suggestions/create', data);
      } finally {
        busy(false);
      }
      editor.reset();
      toggle.click();
      filter.value = '';
      await load();
    });
  };

  function busy(value: boolean) {
    for (const control of panel.querySelectorAll<HTMLButtonElement | HTMLSelectElement | HTMLInputElement | HTMLTextAreaElement>('button,select,input,textarea'))
      control.disabled = value;
  }

  function summary(note = '') {
    message.textContent = note + '已显示 ' + list.rows.length + ' 条 · 最新在前';
    if (list.rows.length) return;
    const empty = list.insertRow().insertCell();
    empty.colSpan = 8;
    empty.textContent = filter.value ? '没有符合该状态的建议' : '暂时还没有玩家建议';
  }

  function render(item: Item) {
    const row = list.insertRow();
    for (const text of ['#' + item.id, stamp(item.created), item.player === null ? item.name : item.name + ' #' + item.player, item.category])
      row.insertCell().textContent = text;
    const title = document.createElement('strong');
    title.textContent = item.title;
    row.insertCell().append(title, item.content);
    row.insertCell().textContent = item.context;
    const select = document.createElement('select');
    select.setAttribute('aria-label', '建议 #' + item.id + ' 的处理状态');
    addStatuses(select);
    select.dataset.status = select.value = item.status;
    row.insertCell().append(select);
    const replies = row.insertCell();
    if (item.player === null) replies.textContent = '—';
    else {
      const button = document.createElement('button');
      button.setAttribute('aria-haspopup', 'dialog');
      const update = () => {
        const count = item.replies?.length ?? 0;
        button.textContent = count ? '回复 · ' + count : '回复';
        button.setAttribute('aria-label', '回复建议 #' + item.id + '，已有 ' + count + ' 条回复');
      };
      const recipient = new Map([[item.player, item.name]]);
      button.onclick = () => openNotification(recipient, request, {
        item,
        onReply(reply) {
          (item.replies ??= []).push(reply);
          update();
        },
      });
      update();
      replies.append(button);
    }
    select.onchange = () => run(async () => {
      busy(true);
      message.textContent = '正在保存…';
      try {
        const saved = await request<Pick<InboxItem, 'status'>>('suggestions', { id: item.id, status: select.value });
        select.dataset.status = item.status = saved.status;
        if (filter.value && filter.value !== saved.status) row.remove();
        if (!list.rows.length && !more.hidden) return await load();
        summary('#' + item.id + ' 已保存 · ');
      } catch (error) {
        select.value = item.status;
        message.textContent = '未确认保存，请刷新核对。';
        throw error;
      } finally {
        busy(false);
      }
    });
  }

  async function load(append = false) {
    if (!append) {
      before = 0;
      more.hidden = true;
      list.replaceChildren();
      list.closest('.scroll')!.scrollTop = 0;
    }
    busy(true);
    message.textContent = '正在读取建议…';
    try {
      const params = new URLSearchParams();
      if (filter.value) params.set('status', filter.value);
      if (append) params.set('before', String(before));
      const page = await request<Page>('suggestions?' + params);
      for (const item of page.suggestions) {
        render(item);
        before = item.id;
      }
      summary();
      more.hidden = !page.more;
    } catch {
      message.textContent = '读取建议失败，请重试。';
    } finally {
      busy(false);
    }
  }

  filter.onchange = refresh.onclick = () => run(load);
  more.onclick = () => run(() => load(true));
  return async () => {
    if (!refresh.disabled) await load();
  };
}
