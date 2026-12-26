import {
  inWindow,
  noticeActions,
  validArticle,
  type Article,
  type Edition,
  type IndexEntry,
  type PublicationKind,
} from '../../shared/publications';

type Request = <T>(path: string, body?: object) => Promise<T>;
type History = { entries: Pick<IndexEntry, 'revision' | 'title' | 'updated' | 'visible'>[]; more: boolean };
const input = (id: string) => document.getElementById('pub' + id) as HTMLInputElement;
const el = (id: string) => document.getElementById('pub' + id)!;
const date = (t?: number) =>
  t ? new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';

function item(title: string, subtitle: string, selected: boolean) {
  const button = document.createElement('button');
  const meta = document.createElement('small');
  button.textContent = title;
  meta.textContent = subtitle;
  button.append(meta);
  button.setAttribute('aria-pressed', String(selected));
  return button;
}

export function publicationPanel(request: Request, run: (task: () => Promise<void>) => void) {
  const form = el('Form') as HTMLFormElement;
  const action = el('Action') as HTMLSelectElement;
  const tabs = document.querySelectorAll<HTMLButtonElement>('#publications [data-kind]');
  for (const [key, label] of Object.entries(noticeActions)) action.add(new Option(label, key));
  let kind: PublicationKind = 'notice';
  let current: Edition | undefined;
  let viewing: Edition | undefined;
  let dirty = false,
    busy = false,
    loaded = false;
  const label = () => (kind === 'notice' ? '公告' : '更新日志');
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
    el('Heading').textContent =
      (old ? '查看历史' : row ? '编辑' : '新增') + label() + (row ? ' · V' + row.revision : '');
    el('Notice').hidden = !notice;
    el('IntroField').hidden = el('ClosingField').hidden = notice;
    el('Hint').textContent = notice ? '正文 · 每行一段，**文字** 加粗' : '更新条目 · 每行一条，自动编号';
    input('Title').value = a?.title ?? '';
    input('Body').maxLength = notice ? 3000 : 12000;
    input('Body').value = a?.body ?? '';
    input('Intro').value = a?.intro ?? '';
    input('Closing').value = a?.closing ?? '';
    input('Group').value = a?.group ?? '';
    action.value = a?.action ?? 'none';
    input('From').value = date(a?.from);
    input('Until').value = date(a?.until);
    input('Visible').checked = row?.visible ?? true;
    for (const field of form.querySelectorAll<HTMLTextAreaElement | HTMLInputElement | HTMLSelectElement>(
      'textarea,input,select',
    )) {
      if (
        field instanceof HTMLSelectElement ||
        (field instanceof HTMLInputElement && field.type === 'checkbox')
      )
        field.disabled = !!old;
      else field.readOnly = !!old;
    }
    for (const btn of el('History').querySelectorAll('button'))
      btn.setAttribute('aria-pressed', String(btn.dataset.revision === String(row?.revision)));
    el('Reset').textContent = old ? '返回当前版本' : '舍弃修改';
    dirty = false;
    controls();
  }
  async function history(before?: number) {
    const id = current?.id;
    if (!id) return;
    const path = 'publications?id=' + id;
    const { entries, more } = await request<History>(path + '&history' + (before ? '&before=' + before : ''));
    for (const e of entries) {
      const b = item(
        'V' + e.revision + ' · ' + e.title,
        (e.visible ? '公开' : '不公开') + ' · ' + new Date(e.updated).toLocaleString('zh-CN'),
        current?.revision === e.revision,
      );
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
    current = id ? await request<Edition>('publications?id=' + id) : undefined;
    for (const b of el('List').querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.id === String(id)));
    el('History').replaceChildren();
    el('More').hidden = true;
    edit();
    await history();
  }
  async function load(next: PublicationKind, id?: number) {
    const rows = await request<IndexEntry[]>('publications?kind=' + next);
    kind = next;
    for (const b of tabs) b.setAttribute('aria-pressed', String(b.dataset.kind === kind));
    el('New').textContent = '新增' + label();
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
      const b = item(
        row.title,
        status + ' · V' + row.revision + ' · ' + date(row.updated).replace('T', ' '),
        false,
      );
      b.dataset.id = String(row.id);
      b.onclick = () =>
        task(async () => {
          if (discard()) await select(row.id);
        });
      list.append(b);
    }
    if (!rows.length) list.textContent = '暂无内容';
    await select(id ?? rows.find((r) => r.visible && inWindow(r, now))?.id ?? rows[0]?.id);
    loaded = true;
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
  form.oninput = () => {
    dirty = true;
    controls();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    task(async () => {
      const content: Article = { title: input('Title').value.trim(), body: input('Body').value.trim() };
      if (kind === 'notice') {
        content.action = action.value as Article['action'];
        if (action.value === 'group') content.group = input('Group').value.trim();
        if (input('From').value) content.from = Date.parse(input('From').value);
        if (input('Until').value) content.until = Date.parse(input('Until').value);
      } else {
        content.intro = input('Intro').value.trim();
        content.closing = input('Closing').value.trim();
      }
      if (!viewing && !validArticle(kind, content))
        throw Error('检查标题、正文、群号和时间范围，正文最多 200 行。');
      if (viewing && !confirm('恢复至 V' + viewing.revision + ' 的内容和公开状态？')) return;
      const saved = await request<{ id: number; revision: number }>('publications', {
        id: current?.id,
        revision: current?.revision,
        kind,
        visible: viewing?.visible ?? input('Visible').checked,
        content: viewing?.content ?? content,
      });
      dirty = false;
      await load(kind, saved.id);
      el('Status').textContent = '已保存 V' + saved.revision;
    });
  };
  return async () => {
    if (!loaded || (!dirty && !viewing)) task(() => load(kind, current?.id));
  };
}
