import './changelog.css';

import { releases } from './bulletins';

function paragraph(content: string) {
  const p = document.createElement('p');
  p.textContent = content;
  return p;
}

export function renderChangelog(root: HTMLElement) {
  const entries = releases();
  root.replaceChildren();
  if (!entries.length) root.append(paragraph('暂无更新日志'));
  for (const [index, release] of entries.entries()) {
    const entry = document.createElement('details');
    entry.open = index === 0;
    const title = document.createElement('summary');
    title.dataset.mode = 'changelog';
    title.textContent = release.title;
    const list = document.createElement('ol');
    for (const note of release.body.split('\n').filter((line) => line.trim())) {
      const item = document.createElement('li');
      const text = document.createElement('p');
      const lead = document.createElement('strong');
      const split = note.indexOf('。') + 1;
      lead.textContent = note.slice(0, split);
      text.append(lead, note.slice(split));
      item.append(text);
      list.append(item);
    }
    entry.append(title);
    if (release.intro) entry.append(paragraph(release.intro));
    entry.append(list);
    for (const line of release.closing?.split('\n').filter(Boolean) ?? []) entry.append(paragraph(line));
    root.append(entry);
  }
}
