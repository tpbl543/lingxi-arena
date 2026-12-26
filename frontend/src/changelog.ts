import './changelog.css';
import { releases } from './bulletins';
import { reader, readerItem, selectItem } from './reader';

function paragraph(content: string) {
  const p = document.createElement('p');
  p.textContent = content;
  return p;
}

export function renderChangelog(root: HTMLElement) {
  const entries = releases();
  const { list, detail } = reader(root);
  if (!entries.length) detail.textContent = '暂无更新日志';
  for (const [index, release] of entries.entries()) {
    const item = readerItem(release.title, index === 0 ? '最新' : undefined);
    const select = () => {
      selectItem(item, detail, release.title);
      if (release.intro) detail.append(paragraph(release.intro));
      const notes = document.createElement('ol');
      for (const note of release.body.split('\n').filter(line => line.trim())) {
        const li = document.createElement('li');
        const text = paragraph('');
        const lead = document.createElement('strong');
        const split = note.indexOf('。') + 1;
        lead.textContent = note.slice(0, split);
        text.append(lead, note.slice(split));
        li.append(text);
        notes.append(li);
      }
      detail.append(notes);
      for (const line of release.closing?.split('\n').filter(Boolean) ?? []) detail.append(paragraph(line));
    };
    item.onclick = select;
    list.append(item);
    if (index === 0) select();
  }
}
