import { modeNames, type RankedMode } from '../../shared/modes';
import { tier } from '../../shared/career';
import type { AdjustmentHistory, RankAdjustment, RankTarget } from '../src/admin/ratings';
import { stamp } from './trend';

const signed = (n: number) => (n > 0 ? '+' : '') + n;
const label = (n: number) => tier(n) + ' · ' + n;
function change(cell: HTMLTableCellElement, delta: number) {
  cell.textContent = signed(delta);
  cell.className = delta < 0 ? 'loss' : delta > 0 ? 'gain' : '';
}

export function openRating(
  players: RankTarget[],
  season: string,
  mode: RankedMode,
  request: <T>(path: string, body?: object) => Promise<T>,
  refresh: () => void,
) {
  const dialog = document.querySelector<HTMLDialogElement>('#rating')!;
  const form = dialog.querySelector('form')!;
  const delta = form.querySelector<HTMLInputElement>('[name=delta]')!;
  const reason = form.querySelector<HTMLInputElement>('[name=reason]')!;
  const submit = form.querySelector('button')!;
  const close = dialog.querySelector<HTMLButtonElement>('#closeRating')!;
  const status = dialog.querySelector('output')!;
  const preview = dialog.querySelector<HTMLTableSectionElement>('#rankPreview')!;
  const history = dialog.querySelector<HTMLTableSectionElement>('#rankRows')!;
  const more = dialog.querySelector<HTMLButtonElement>('#moreRatings')!;
  let pending: RankAdjustment | undefined;
  let saving = false, done = false, closed = false, page = 0;
  function message(text: string, error = false) {
    status.classList.toggle('error', error);
    status.textContent = text;
  }
  form.reset();
  preview.replaceChildren();
  history.replaceChildren();
  more.hidden = true;
  message('');
  dialog.querySelector('#rankAudience')!.textContent = season + '　·　' + modeNames[mode] + '　·　已选 ' + players.length + ' 人';
  dialog.querySelector('section')!.hidden = players.length !== 1;
  const rows = players.map(p => {
    const row = preview.insertRow();
    row.insertCell().textContent = p.name + ' #' + p.id;
    row.insertCell().textContent = label(p.points);
    return { points: p.points, diff: row.insertCell(), after: row.insertCell() };
  });
  function update() {
    const value = delta.value.trim();
    const amount = Number(value);
    const valid = /^[+-]?\d+$/.test(value) && Number.isSafeInteger(amount) && !!amount &&
      rows.every(r => Number.isSafeInteger(r.points + amount));
    let changed = 0;
    for (const r of rows) {
      const next = valid ? Math.max(0, r.points + amount) : r.points;
      change(r.diff, next - r.points);
      r.after.textContent = label(next);
      if (next !== r.points) changed++;
    }
    if (!pending && !done) {
      if (value && !valid) message('请填写非零整数。', true);
      else if (valid && changed < rows.length) message('有 ' + (rows.length - changed) + ' 人已是 0 分，分数保持不变。');
      else message('');
    }
    close.disabled = saving;
    delta.readOnly = reason.readOnly = !!pending || done;
    submit.disabled = saving || done || !changed || !reason.value.trim();
    submit.textContent = saving ? '提交中…' : done ? '已结束' : pending ? '重试本次调整' : '确认调整';
    return amount;
  }

  async function load(before = 0) {
    const current = ++page;
    more.hidden = true;
    try {
      const path = 'players/' + players[0].id + '/rating';
      const data = await request<AdjustmentHistory>(path + (before ? '?before=' + before : ''));
      if (closed || page !== current) return;
      if (!before) history.replaceChildren();
      for (const e of data.history) {
        const row = history.insertRow();
        for (const text of [stamp(e.created), e.season + ' ' + (e.mode ? modeNames[e.mode] : '原综合分'), e.operator, signed(e.delta)]) row.insertCell().textContent = text;
        change(row.insertCell(), e.points - e.previous);
        row.insertCell().textContent = e.previous + ' → ' + e.points;
        row.insertCell().textContent = e.reason;
      }
      if (!history.rows.length) {
        const cell = history.insertRow().insertCell();
        cell.colSpan = 7;
        cell.textContent = '暂无手动调整记录';
      }
      more.hidden = !data.more;
      more.textContent = '更早记录';
      more.onclick = () => void load(data.history.at(-1)?.id);
    } catch {
      if (closed || page !== current) return;
      more.hidden = false;
      more.textContent = '读取记录失败，点击重试';
      more.onclick = () => void load(before);
    }
  }

  form.oninput = update;
  form.onsubmit = async event => {
    event.preventDefault();
    const amount = update();
    if (submit.disabled) return;
    if (!pending) {
      const target = players.length > 1 ? players.length + ' 名玩家' : '「' + players[0].name + '」';
      if (!confirm('确认给' + target + '调整' + modeNames[mode] + '段位分，每人 ' + signed(amount) + ' 分？最低 0 分。\n' + reason.value.trim())) return;
      pending = { request: crypto.randomUUID(), players, season, mode, delta: amount, reason: reason.value.trim() };
    }
    saving = true;
    message('正在提交…');
    update();
    try {
      const result = await request<{ changed: number }>('players/rating', pending);
      pending = undefined;
      done = true;
      message('调整成功，已更新 ' + result.changed + ' 人。');
      if (players.length === 1) void load();
    } catch (e) {
      if (e instanceof Error && 'status' in e && [400, 401, 409, 413].includes(Number(e.status))) {
        pending = undefined;
        done = e.status === 409;
        message(e.message, true);
      } else message('结果未确认。请重试本次调整，系统会避免重复加扣分。', true);
    } finally {
      saving = false;
      update();
    }
  };
  function dismiss() {
    if (saving || (pending && !confirm('本次结果未确认。关闭后请先查看记录，再决定是否重新调整。'))) return;
    closed = true;
    dialog.close();
    if (done || pending) refresh();
  }
  close.onclick = dismiss;
  dialog.oncancel = event => { event.preventDefault(); dismiss(); };
  update();
  dialog.showModal();
  delta.focus();
  if (players.length === 1) void load();
}
