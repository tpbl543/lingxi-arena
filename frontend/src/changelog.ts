import './changelog.css';
import { releases } from './bulletins';
import { reader, readerItem, selectItem } from './reader';
import { articleMarkup } from '../../shared/publication-markdown';

export function renderChangelog(root: HTMLElement) {
  const entries = releases();
  const { list, detail } = reader(root);
  if (!entries.length) detail.textContent = '暂无更新日志';
  for (const [index, release] of entries.entries()) {
    const item = readerItem(release.title, index === 0 ? '最新' : undefined);
    const select = () => {
      selectItem(item, detail, release.title);
      detail.classList.add('releaseBody');
      detail.insertAdjacentHTML('beforeend', articleMarkup('release', release));
    };
    item.onclick = select;
    list.append(item);
    if (index === 0) select();
  }
}
