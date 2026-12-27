import type { BatchGrant, Ledger } from '../src/admin/wallet';
import { stamp } from './trend';

export function bindWallet(
  players: BatchGrant['players'],
  request: <T>(route: string, body?: object) => Promise<T>,
  busyChanged: (busy:boolean) => void,
) {
  const player = players[0],
    batch = players.length > 1;
  const who = batch ? players.length + ' 个账号' : '「' + player.name + '」#' + player.id;
  const dialog = document.querySelector<HTMLDialogElement>('#wallet')!;
  const form = dialog.querySelector<HTMLFormElement>('#walletPage form')!;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const submit = form.querySelector('button')!;
  const message = dialog.querySelector<HTMLOutputElement>('#walletPage output')!;
  const history = dialog.querySelector<HTMLTableSectionElement>('#ledger tbody')!;
  const more = dialog.querySelector<HTMLButtonElement>('#olderGrants')!;
  const balance = dialog.querySelector<HTMLElement>('#balance')!;
  const route = 'players/' + player.id + '/wallet';
  let before = 0,
    pending: BatchGrant | undefined,
    active = true;
  function lock(busy: boolean) {
    busyChanged(busy);
    more.disabled = submit.disabled = busy;
    for (const input of form.querySelectorAll('input')) input.readOnly = busy || !!pending;
    submit.textContent = pending ? '重试同一笔发放' : batch ? '批量发放' : '发放';
  }
  async function load(append = false) {
    lock(true);
    try {
      const data = await request<Ledger>(route + (append ? '?before=' + before : ''));
      if (!active) return;
      if (data.name !== player.name) {
        message.textContent = '昵称已变更，请关闭并刷新账号列表。';
        form.hidden = true;
        return;
      }
      balance.textContent = '当前余额　' + data.coins + ' 金币　' + data.diamonds + ' 钻石';
      if (!append) history.replaceChildren();
      for (const entry of data.history) {
        const row = history.insertRow();
        for (const value of [
          '#' + entry.id,
          stamp(entry.created),
          entry.name,
          '+' + entry.coins + ' / +' + entry.diamonds,
          entry.coinsAfter + ' / ' + entry.diamondsAfter,
          entry.reason,
        ])
          row.insertCell().textContent = value;
        before = entry.id;
      }
      if (!history.rows.length) {
        const cell = history.insertRow().insertCell();
        cell.colSpan = 6;
        cell.textContent = '暂无发放记录';
      }
      more.hidden = !data.more;
      form.hidden = false;
    } catch {
      if (active) message.textContent += ' 无法读取钱包，请重新打开核对。';
    } finally {
      if (active) lock(false);
    }
  }
  dialog.querySelector<HTMLElement>('#ledger')!.hidden = batch;
  form.reset();
  form.hidden = more.hidden = true;
  history.replaceChildren();
  message.textContent = '';
  balance.textContent = batch ? players.map((p) => p.name + ' #' + p.id).join('　·　') : '正在读取余额…';
  more.onclick = () => void load(true);
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    if (!pending) {
      const coins = Number(field('coins').value),
        diamonds = Number(field('diamonds').value);
      const reason = field('reason').value.trim();
      if (
        ![coins, diamonds].every((n) => Number.isSafeInteger(n) && n >= 0) ||
        !(coins || diamonds) ||
        !reason
      ) {
        message.textContent = '请填写发放原因和至少一种货币的正整数金额。';
        return;
      }
      const total = batch
        ? '\n共计 ' +
          BigInt(coins) * BigInt(players.length) +
          ' 金币和 ' +
          BigInt(diamonds) * BigInt(players.length) +
          ' 钻石'
        : '';
      if (
        !confirm(
          '确认给' +
            who +
            '每人发放 ' +
            coins +
            ' 金币和 ' +
            diamonds +
            ' 钻石？' +
            total +
            '\n原因：' +
            reason,
        )
      )
        return;
      pending = { request: crypto.randomUUID(), players, coins, diamonds, reason };
    }
    lock(true);
    message.textContent = '正在发放…';
    try {
      const result = await request<{ id: number; count: number }>('players/wallet', pending);
      pending = undefined;
      form.reset();
      message.textContent =
        '发放成功，' + (batch ? result.count + ' 个账号已到账。' : '记录 #' + result.id + '。');
      form.hidden = true;
      if (batch) lock(false);
      else await load();
    } catch (error) {
      if (error instanceof Error && 'status' in error && [400, 404, 409].includes(Number(error.status))) {
        pending = undefined;
        message.textContent = error.message;
      } else message.textContent = '未确认到账，请重试同一笔发放，或重新打开钱包核对记录。';
      lock(false);
    }
  };
  dialog.showModal();
  if (batch) {
    form.hidden = false;
    lock(false);
    field('coins').focus();
  } else void load();
  return { dispose() { active = false; }, pending: () => !!pending };
}
