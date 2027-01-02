import { percentage, type Edition, type VoteLog } from '../../shared/publications';
import { stamp } from './trend';

export function openVoteLog(article: Edition, request: <T>(path: string) => Promise<T>) {
  const el = (name: string) => document.getElementById('vote' + name)!;
  const dialog = el('Log') as HTMLDialogElement;
  const rows = el('Entries') as HTMLTableSectionElement;
  const more = el('More') as HTMLButtonElement;
  const options = article.content.options!;
  rows.replaceChildren();
  el('Totals').replaceChildren();
  el('Title').textContent = article.content.title;
  el('Close').onclick = () => dialog.close();
  let closed = false;
  dialog.onclose = () => { closed = true; rows.replaceChildren(); };
  dialog.showModal();
  async function load(before?: number) {
    more.hidden = true;
    el('Status').textContent = '读取中…';
    try {
      const data = await request<VoteLog>('publications?id=' + article.id + '&votes' + (before ? '&before=' + before : ''));
      if (closed) return;
      const total = data.counts.reduce((a,b) => a + b, 0);
      el('Title').textContent = article.content.title + ' · ' + total + ' 票';
      el('Totals').replaceChildren(...options.map((name, i) => {
        const row = document.createElement('div');
        const bar = document.createElement('progress');
        bar.max = total || 1;
        bar.value = data.counts[i];
        row.append(name, bar, data.counts[i] + ' 票 · ' + percentage(data.counts[i], total));
        return row;
      }));
      for (const vote of data.entries) {
        const row = rows.insertRow();
        for (const value of [stamp(vote.created), vote.player, vote.name, options[vote.choice], 'V' + vote.revision])
          row.insertCell().textContent = String(value);
      }
      el('Status').textContent = total ? '' : '暂时无人投票';
      more.hidden = !data.more;
      more.textContent = '更早记录';
      more.onclick = () => void load(data.entries.at(-1)?.id);
    } catch {
      if (closed) return;
      el('Status').textContent = '读取失败';
      more.hidden = false;
      more.textContent = '重试';
      more.onclick = () => void load(before);
    }
  }
  void load();
}
