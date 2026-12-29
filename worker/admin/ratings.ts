import { competitiveModes, modeNames } from '../../shared/modes';
import { accountXP, growth, tier } from '../../shared/career';
import type { AdjustmentHistory, RankAdjustment, ScoreMode, ScorePreview } from '../src/admin/ratings';
import { stamp } from './trend';

const signed = (n: number) => (n > 0 ? '+' : '') + n;
type Player = ScorePreview['players'][number];
export const experienceLabel = (n: number) => 'Lv.' + growth(n).level + ' · ' + n;
const title = (key: ScoreMode) => key === 'experience' ? '经验等级分' : modeNames[key] + '段位分';
const label = (key: ScoreMode, n: number) => key === 'experience' ? experienceLabel(n) : tier(n) + ' · ' + n;
const points = (p: Player, key: ScoreMode) => key === 'experience' ? p.experience : (p.ratings[key] ?? 0);

function change(cell: HTMLTableCellElement, delta: number) {
  cell.textContent = signed(delta);
  cell.className = delta < 0 ? 'loss' : delta > 0 ? 'gain' : '';
}

export function openRating(
  { players, season }: ScorePreview,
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
  const metrics = dialog.querySelector<HTMLElement>('#rankMetrics')!;
  const hint = dialog.querySelector<HTMLElement>('#rankHint')!;
  let mode: ScoreMode = 'experience';
  let pending: RankAdjustment | undefined;
  let saving = false, stale = false, dirty = false, closed = false, page = 0;
  function message(text: string, error = false) {
    status.classList.toggle('error', error);
    status.textContent = text;
  }
  metrics.replaceChildren();
  preview.replaceChildren();
  history.replaceChildren();
  more.hidden = true;
  message('');
  const audience = dialog.querySelector('#rankAudience')!;
  dialog.querySelector('section')!.hidden = players.length !== 1;
  const rows = players.map(p => {
    const row = preview.insertRow();
    row.insertCell().textContent = p.name + ' #' + p.id;
    return { player: p, current: row.insertCell(), diff: row.insertCell(), after: row.insertCell() };
  });
  const choices = (['experience', ...competitiveModes] as const).map(key => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.metric = key;
    button.textContent = key === 'experience' ? title(key) : modeNames[key];
    const summary = document.createElement('span');
    button.append(summary);
    button.onclick = () => {
      if (mode === key) return;
      select(key);
      delta.focus();
    };
    metrics.append(button);
    return { key, button, summary };
  });
  function select(key: ScoreMode) {
    mode = key;
    audience.textContent = (mode === 'experience' ? '账号累计' : season) + '　·　已选 ' + players.length + ' 人';
    form.reset();
    for (const choice of choices) {
      const values = players.map(p => points(p, choice.key));
      const min = Math.min(...values), max = Math.max(...values);
      choice.button.setAttribute('aria-pressed', String(choice.key === mode));
      choice.summary.textContent = min === max ? label(choice.key, min) : min + ' – ' + max + ' 分';
    }
    hint.textContent = (mode === 'experience'
      ? '调整账号累计经验，每 ' + accountXP.step + ' 分升一级。角色熟练度保持不变。'
      : '仅调整本赛季「' + modeNames[mode] + '」段位分，保留历史最高分和场次。') +
      ' 正数加分，负数扣分，最低 0 分。';
    for (const r of rows) r.current.textContent = label(mode, points(r.player, mode));
    update();
  }
  function update(keepMessage = false) {
    const value = delta.value.trim();
    const amount = Number(value);
    const valid = /^[+-]?\d+$/.test(value) && Number.isSafeInteger(amount) && !!amount &&
      rows.every(r => Number.isSafeInteger(points(r.player, mode) + amount));
    let changed = 0;
    for (const r of rows) {
      const before = points(r.player, mode);
      const next = valid ? Math.max(0, before + amount) : before;
      change(r.diff, next - before);
      r.after.textContent = label(mode, next);
      if (next !== before) changed++;
    }
    if (!keepMessage && !pending && !stale) {
      if (value && !valid) message('请填写非零整数。', true);
      else if (valid && changed < rows.length) message('有 ' + (rows.length - changed) + ' 人已是 0 分，分数保持不变。');
      else message('');
    }
    close.disabled = saving;
    for (const { button } of choices) button.disabled = !!pending || stale;
    delta.readOnly = reason.readOnly = !!pending || stale;
    submit.disabled = saving || stale || !changed || !reason.value.trim();
    submit.textContent = saving ? '提交中…' : stale ? '请重新核对' : pending ? '重试本次调整' : '确认调整';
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
        const item = e.mode === 'experience' ? title(e.mode) : e.season + ' ' + (e.mode ? modeNames[e.mode] : '原综合分');
        for (const text of [stamp(e.created), item, e.operator, signed(e.delta)]) row.insertCell().textContent = text;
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

  form.oninput = () => update();
  form.onsubmit = async event => {
    event.preventDefault();
    const amount = update();
    if (submit.disabled) return;
    if (!pending) {
      const target = players.length > 1 ? players.length + ' 名玩家' : '「' + players[0].name + '」';
      if (!confirm('确认给' + target + '调整' + title(mode) + '，每人 ' + signed(amount) + ' 分？最低 0 分。\n' + reason.value.trim())) return;
      pending = {
        request: crypto.randomUUID(), season, mode, delta: amount, reason: reason.value.trim(),
        players: players.map(p => ({ id: p.id, name: p.name, points: points(p, mode) })),
      };
    }
    saving = true;
    message('正在提交…');
    update();
    try {
      const result = await request<{ changed: number }>('players/rating', pending);
      pending = undefined;
      dirty = true;
      for (const p of players) {
        const next = Math.max(0, points(p, mode) + amount);
        if (mode === 'experience') p.experience = next;
        else p.ratings[mode] = next;
      }
      select(mode);
      message(title(mode) + '调整成功，已更新 ' + result.changed + ' 人。');
      if (players.length === 1) void load();
    } catch (e) {
      if (e instanceof Error && 'status' in e && [400, 401, 409, 413].includes(Number(e.status))) {
        pending = undefined;
        stale = e.status === 409;
        message(e.message, true);
      } else message('结果未确认。请重试本次调整，系统会避免重复加扣分。', true);
    } finally {
      saving = false;
      update(true);
    }
  };
  function dismiss() {
    if (saving || (pending && !confirm('本次结果未确认。关闭后请先查看记录，再决定是否重新调整。'))) return;
    closed = true;
    dialog.close();
    if (dirty || stale || pending) refresh();
  }
  close.onclick = dismiss;
  dialog.oncancel = event => { event.preventDefault(); dismiss(); };
  select('experience');
  dialog.showModal();
  delta.focus();
  if (players.length === 1) void load();
}
