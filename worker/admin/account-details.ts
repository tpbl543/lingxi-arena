import type { AuditPage } from '../src/admin/ip-audit';
import { stamp } from './trend';

const labels = {
  register: '注册',
  login: '登录 / 续签会话',
  change: '修改密码',
  reset: '重置密码',
  recovery: '重新生成找回码',
  admit: '申请入厅票',
  adminReset: '管理员 · 签发重置码',
  adminRename: '管理员 · 强制改名',
} satisfies Record<AuditPage['entries'][number]['event'], string>;

const regions = new Intl.DisplayNames('zh-CN', { type: 'region' });

export function openAccountDetails(id: number, request: <T>(route: string) => Promise<T>) {
  const dialog = document.querySelector<HTMLDialogElement>('#accountDetails')!;
  const title = dialog.querySelector('h2')!;
  const message = dialog.querySelector('output')!;
  const rows = dialog.querySelector('tbody')!;
  const more = dialog.querySelector<HTMLButtonElement>('#olderEvents')!;
  let before = 0;
  const active = () => dialog.open && dialog.onclose === clear;
  function clear() {
    title.textContent = message.textContent = '';
    rows.replaceChildren();
    more.onclick = dialog.onclose = null;
  }
  async function load() {
    more.disabled = true;
    message.textContent = '正在读取账号详情…';
    try {
      const page = await request<AuditPage>('players/' + id + '/details' + (before ? '?before=' + before : ''));
      if (!active()) return;
      title.textContent = '「' + page.name + '」 #' + id + ' · 账号详情';
      message.textContent = '注册于 ' + stamp(page.created) + '　最后登录 ' + (page.login ? stamp(page.login) : '—');
      for (const item of page.entries) {
        const row = rows.insertRow();
        const country = item.country ? regions.of(item.country) : null;
        const location = [...new Set([country, item.region, item.city].filter(Boolean))].join(' · ');
        for (const value of [stamp(item.created), labels[item.event], item.ip || '未知', location || '未知'])
          row.insertCell().textContent = value;
        before = item.id;
      }
      if (!rows.rows.length) {
        const cell = rows.insertRow().insertCell();
        cell.colSpan = 4;
        cell.textContent = '暂无登录与凭据记录';
      }
      more.hidden = !page.more;
      more.textContent = '加载更早记录';
    } catch {
      if (!active()) return;
      message.textContent = '无法读取日志，请检查账号或稍后重试。';
      more.hidden = false;
      more.textContent = '重试';
    } finally {
      if (active()) more.disabled = false;
    }
  }
  title.textContent = '#' + id + ' · 账号详情';
  dialog.onclose = clear;
  more.onclick = () => void load();
  more.hidden = true;
  dialog.showModal();
  void load();
}
