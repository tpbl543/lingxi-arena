import { percentage, type Edition } from '../../shared/publications';

export type AdminEdition = Edition & { counts?: number[] };

export function publicationPoll() {
  const rows = document.getElementById('pubOptions')!;
  const summary = document.getElementById('pollSummary')!;
  const state = document.getElementById('pollState')!;
  const add = document.getElementById('pollAdd') as HTMLButtonElement;
  const log = document.getElementById('pubVotes')!;
  let locked: string[] | undefined;

  function values() {
    return locked ?? Array.from(rows.querySelectorAll('input'), input => input.value.trim());
  }

  function numberRows() {
    const size = rows.childElementCount;
    summary.textContent = size + ' / 10 项';
    add.disabled = size >= 10;
    Array.from(rows.children).forEach((row, i) => {
      const key = String.fromCharCode(65 + i);
      row.querySelector('span')!.textContent = key;
      const input = row.querySelector('input')!;
      input.setAttribute('aria-label', '选项 ' + key);
      const remove = row.querySelector('button')!;
      remove.disabled = size <= 2;
      remove.setAttribute('aria-label', '删除选项 ' + key);
      remove.title = remove.disabled ? '至少保留两项' : '删除选项 ' + key;
    });
  }

  function changed() {
    numberRows();
    rows.dispatchEvent(new Event('input', { bubbles:true }));
  }

  function append(value: string) {
    const row = document.createElement('div');
    row.className = 'pollOption';
    const input = document.createElement('input');
    input.value = value;
    input.maxLength = 60;
    input.placeholder = '输入选项内容';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M8.5 8v6m3-6v6"/></svg>';
    remove.onclick = () => {
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      changed();
      next?.querySelector('input')?.focus();
    };
    row.append(document.createElement('span'), input, remove);
    rows.append(row);
    return input;
  }

  add.onclick = () => {
    const input = append('');
    changed();
    input.focus();
  };

  function reset(edition: AdminEdition | undefined, history: boolean) {
    const options = edition?.content.options ?? ['', ''];
    const counts = edition?.counts ?? [];
    const total = counts.reduce((sum, n) => sum + n, 0);
    locked = history || total ? options : undefined;
    add.hidden = !!locked;
    log.hidden = history || edition?.content.action !== 'poll';
    rows.replaceChildren();
    if (!locked) {
      state.textContent = '收到首票后锁定选项';
      options.forEach(append);
      numberRows();
      return;
    }
    state.textContent = history ? '历史版本' : '选项已锁定';
    summary.textContent = history ? options.length + ' 项' : '共 ' + total + ' 票';
    options.forEach((name, i) => {
      const row = document.createElement('div');
      row.className = 'pollTally';
      const key = document.createElement('span');
      key.textContent = String.fromCharCode(65 + i);
      const text = document.createElement('strong');
      text.textContent = name;
      row.append(key, text);
      if (!history) {
        const votes = document.createElement('span');
        votes.textContent = counts[i] + ' 票';
        const share = document.createElement('b');
        share.textContent = percentage(counts[i], total);
        const bar = document.createElement('progress');
        bar.setAttribute('aria-label', name + '选择率');
        bar.max = total;
        bar.value = counts[i];
        row.append(votes, share, bar);
      }
      rows.append(row);
    });
  }
  return { reset, values };
}
