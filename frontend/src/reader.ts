import './reader.css';

// The list and the selected article scroll independently, including in a short landscape viewport.
export function reader(root: HTMLElement) {
  const rail = document.createElement('div');
  rail.className = 'readerRail';
  const tools = document.createElement('div');
  tools.className = 'readerTools';
  const list = document.createElement('nav');
  list.className = 'readerList';
  list.setAttribute('aria-label', '标题列表');
  rail.append(tools, list);
  const detail = document.createElement('article');
  detail.className = 'readerDetail';
  detail.tabIndex = 0;
  root.replaceChildren(rail, detail);
  return { rail, tools, list, detail };
}

export function readerItem(title: string, label?: string) {
  const item = document.createElement('button');
  item.className = 'readerItem';
  item.type = 'button';
  item.setAttribute('aria-pressed', 'false');
  if (label) {
    const tag = document.createElement('em');
    tag.textContent = label;
    item.append(tag);
  }
  const heading = document.createElement('strong');
  heading.textContent = title;
  item.append(heading);
  return item;
}

export function selectItem(item: HTMLButtonElement, detail: HTMLElement, title: string) {
  const list = item.parentElement!;
  list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false');
  item.setAttribute('aria-pressed', 'true');
  item.scrollIntoView({ block: 'nearest' });
  const heading = document.createElement('h3');
  heading.textContent = title;
  detail.replaceChildren(heading);
  detail.scrollTop = 0;
}
