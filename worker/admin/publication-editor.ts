import { articleMarkup } from '../../shared/publication-markdown';
import type { PublicationKind } from '../../shared/publications';

const formats = [
  ['H', '小标题', '## ', ''],
  ['B', '加粗', '**', '**'],
  ['I', '斜体', '*', '*'],
  ['列表', '无序列表', '- ', ''],
  ['引用', '引用', '> ', ''],
  ['链接', 'HTTPS 链接', '[', '](https://)'],
  ['代码', '行内代码', '`', '`'],
];

// Source and preview wrap differently. Measure the real source lines only on the first
// scroll after an edit or resize. Block anchors interpolate between the two viewports.
function scrollMap(source: HTMLTextAreaElement, mirror: HTMLElement, preview: HTMLElement) {
  const x = source.scrollHeight - source.clientHeight;
  const y = preview.scrollHeight - preview.clientHeight;
  if (x <= 0 || y <= 0) return [];
  mirror.replaceChildren(...source.value.split('\n').map(text => {
    const line = document.createElement('div');
    line.textContent = text || '\u200b';
    return line;
  }));
  mirror.hidden = false;
  const points = [[0, 0]];
  const top = preview.getBoundingClientRect().top - preview.scrollTop;
  for (const block of preview.querySelectorAll<HTMLElement>('[data-line]')) {
    const row = mirror.children[Number(block.dataset.line)] as HTMLElement | undefined;
    if (!row) continue;
    const left = row.offsetTop;
    const right = block.getBoundingClientRect().top - top;
    const [a, b] = points[points.length - 1];
    if (left > a && left < x && right > b && right < y) points.push([left, right]);
  }
  mirror.hidden = true;
  points.push([x, y]);
  return points;
}

export function publicationEditor(form: HTMLFormElement, kind: () => PublicationKind) {
  const el = (name: string) => document.getElementById('pub' + name)!;
  const field = (name: string) => el(name) as HTMLTextAreaElement;
  const body = field('Body');
  const preview = el('Preview');
  const sync = el('Sync') as HTMLInputElement;
  const expand = el('Expand');
  let anchors: number[][] | undefined;
  let frame = 0;
  const expected = new WeakMap<HTMLElement, number>();
  function follow(source: HTMLElement) {
    if (!sync.checked || !body.clientHeight) return;
    const target = source === body ? preview : body;
    const i = source === body ? 0 : 1, j = 1 - i;
    const points = anchors ??= scrollMap(body, el('Mirror'), preview);
    if (!points.length) return;
    const scroll = Math.max(0, source.scrollTop);
    for (let n = 1; n < points.length; n++) {
      const a = points[n - 1], b = points[n];
      if (scroll > b[i] && n < points.length - 1) continue;
      target.scrollTop = a[j] + (b[j] - a[j]) * (scroll - a[i]) / (b[i] - a[i]);
      expected.set(target, target.scrollTop);
      break;
    }
  }
  for (const pane of [body, preview]) {
    pane.onscroll = () => {
      if (expected.get(pane) !== pane.scrollTop) follow(pane);
      expected.delete(pane);
    };
  }
  sync.onchange = () => follow(body);
  const resize = new ResizeObserver(() => { anchors = undefined; follow(body); });
  resize.observe(body);
  resize.observe(preview);

  function render() {
    frame = 0;
    const notice = kind() === 'notice';
    const lines = body.value.split('\n').length;
    const counter = el('Count');
    counter.textContent = lines + ' / 200 行　' + body.value.length + ' / ' + body.maxLength + ' 字';
    counter.classList.toggle('over', lines > 200 || body.value.length > body.maxLength);
    el('PreviewTitle').textContent = field('Title').value.trim() || '实时预览';
    el('Markdown').innerHTML = articleMarkup(kind(), {
      body: body.value,
      intro: notice ? '' : field('Intro').value.trim(),
      closing: notice ? '' : field('Closing').value.trim(),
    });
    anchors = undefined;
    follow(body);
  }
  form.addEventListener('input', event => {
    if (event.target instanceof HTMLTextAreaElement && !frame) frame = requestAnimationFrame(render);
  });
  function insert([, label, before, after]: string[]) {
    if (body.readOnly) return;
    const start = body.selectionStart, end = body.selectionEnd;
    const selected = body.value.slice(start, end) || label;
    const prefix = !after && start && body.value[start - 1] !== '\n' ? '\n' + before : before;
    const content = after ? selected : selected.replaceAll('\n', '\n' + before);
    const result = prefix + content + after;
    if (body.value.length - end + start + result.length > body.maxLength) {
      el('Status').textContent = '格式标记会超出字数限制';
      return;
    }
    body.focus({ preventScroll: true });
    // Native insertion preserves the textarea's undo stack where supported.
    if (!document.execCommand('insertText', false, result)) {
      body.setRangeText(result, start, end);
      body.dispatchEvent(new Event('input', { bubbles: true }));
    }
    const cursor = start + prefix.length;
    body.setSelectionRange(cursor, cursor + content.length);
  }
  for (const spec of formats) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = spec[0];
    button.title = spec[1];
    button.setAttribute('aria-label', spec[1]);
    button.onclick = () => insert(spec);
    el('Formats').append(button);
  }
  function focusMode(on: boolean) {
    const end = body.scrollTop > 0 && body.scrollHeight - body.clientHeight - body.scrollTop <= 1;
    el('Editor').classList.toggle('expanded', on);
    expand.textContent = on ? '退出专注' : '专注编辑';
    expand.setAttribute('aria-pressed', String(on));
    (on ? body : expand).focus({preventScroll: true});
    if (end) body.scrollTop = body.scrollHeight;
    anchors = undefined;
    follow(body);
  }
  expand.onclick = () => focusMode(!el('Editor').classList.contains('expanded'));
  form.addEventListener('keydown', event => {
    if (event.key === 'Escape' && el('Editor').classList.contains('expanded')) {
      event.preventDefault();
      focusMode(false);
    }
    if (event.target !== body || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
    const format = { b: formats[1], i: formats[2] }[event.key.toLowerCase()];
    if (format) {
      event.preventDefault();
      insert(format);
    }
  });
  return {
    reset() {
      cancelAnimationFrame(frame);
      body.scrollTop = preview.scrollTop = 0;
      for (const button of el('Formats').querySelectorAll('button')) button.disabled = body.readOnly;
      render();
    },
  };
}
