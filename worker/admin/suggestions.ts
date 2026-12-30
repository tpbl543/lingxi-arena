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
  const filter = panel.querySelector<HTMLElement>('#suggestionFilter')!;
  const awaiting = panel.querySelector<HTMLInputElement>('#awaitingFollowUp')!;
  const selected = new Set<string>();
  const refresh = panel.querySelector<HTMLButtonElement>('#refreshSuggestions')!;
  const more = panel.querySelector<HTMLButtonElement>('#moreSuggestions')!;
  const message = panel.querySelector<HTMLElement>('#suggestionStatus')!;
  const list = panel.querySelector<HTMLTableSectionElement>('#suggestionRows')!;
  const detail = document.querySelector<HTMLDialogElement>('#suggestionDetail')!;
  const respond = detail.querySelector<HTMLButtonElement>('.primary')!;
  detail.onclose = () => { respond.onclick = null; };
  let before = 0;
  for (const [value, label] of Object.entries(suggestionStatuses)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.value = value;
    button.textContent = label;
    filter.append(button);
  }
  function markFilters() {
    for (const b of filter.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.value ? selected.has(b.value) : !selected.size));
  }
  markFilters();
  filter.onclick = event => {
    const b = event.target;
    if (!(b instanceof HTMLButtonElement) || b.disabled) return;
    if (!b.value) selected.clear();
    else if (!selected.delete(b.value)) selected.add(b.value);
    markFilters();
    run(load);
  };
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
      selected.clear();
      awaiting.checked = false;
      markFilters();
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
    empty.textContent = selected.size || awaiting.checked ? '没有符合条件的建议' : '暂时还没有玩家建议';
  }

  function render(item: Item) {
    const row = list.insertRow();
    const author = item.player === null ? item.name : item.name + ' #' + item.player;
    const meta = ['#' + item.id, stamp(item.created), author, item.category];
    for (const text of meta) {
      const cell = row.insertCell();
      cell.textContent = cell.title = text;
    }
    const preview = document.createElement('button');
    preview.className = 'suggestionPreview';
    preview.setAttribute('aria-haspopup', 'dialog');
    preview.setAttribute('aria-label', '查看建议 #' + item.id + ' 全文，' + item.title);
    const title = document.createElement('strong');
    title.textContent = item.title;
    const excerpt = document.createElement('span');
    excerpt.textContent = item.content;
    preview.append(title, excerpt);
    row.insertCell().append(preview);
    const context = row.insertCell();
    context.textContent = context.title = item.context;
    const select = document.createElement('select');
    select.setAttribute('aria-label', '建议 #' + item.id + ' 的处理状态');
    addStatuses(select);
    select.dataset.status = select.value = item.status;
    row.insertCell().append(select);
    const replies = row.insertCell();
    preview.onclick = () => {
      detail.querySelector('h2')!.textContent = item.title;
      detail.querySelector('p')!.textContent = [...meta, item.context, suggestionStatuses[item.status]].join(' · ');
      const body = detail.querySelector<HTMLElement>('.suggestionBody')!;
      body.textContent = item.content;
      const reply = replies.querySelector('button');
      respond.hidden = !reply;
      respond.onclick = () => {
        detail.close();
        reply?.click();
      };
      detail.showModal();
      body.scrollTop = 0;
    };
    if (item.player === null) replies.textContent = '—';
    else {
      const button = document.createElement('button');
      button.setAttribute('aria-haspopup', 'dialog');
      const update = () => {
        const count = item.replies?.length ?? 0;
        const pending = item.replies?.at(-1)?.author === 'player';
        button.classList.toggle('pendingReply', pending);
        button.textContent = pending ? '玩家补充 · ' + count : count ? '回复 · ' + count : '回复';
        button.setAttribute('aria-label', '回复建议 #' + item.id + '，已有 ' + count + ' 条回复');
      };
      const recipient = new Map([[item.player, item.name]]);
      button.onclick = () => openNotification(recipient, request, {
        item,
        onReply(reply) {
          (item.replies ??= []).push(reply);
          update();
          if (awaiting.checked && row.isConnected) {
            row.remove();
            if (!list.rows.length && !more.hidden) run(load);
            else summary();
          }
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
        if (selected.size && !selected.has(saved.status)) row.remove();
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
      for (const status of selected) params.append('status', status);
      if (awaiting.checked) params.set('awaiting', '1');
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

  awaiting.onchange = refresh.onclick = () => run(load);
  more.onclick = () => run(() => load(true));
  return async () => {
    if (!refresh.disabled) await load();
  };
}
