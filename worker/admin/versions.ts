import type { HomeStatus } from '../../shared/releases';
import type { ServerInfo } from '../src/lobby/fleet';
import { stamp } from './trend';

const el = (id: string) => document.getElementById(id)!;
const btn = (id: string) => el(id) as HTMLButtonElement;
const states = {
  ready: '运行中', starting: '启动检查中', downloading: '拉取与构建', failed: '更新失败', rollback: '已回退',
} satisfies Record<HomeStatus['state'], string>;

function build(id: string, value?: string, empty = '—') {
  const node = el(id);
  node.textContent = value?.slice(0, 12) ?? empty;
  node.title = value ?? '';
}

function historyRow(event: HomeStatus['history'][number], from: string | undefined, manual: boolean) {
  const row = document.createElement('tr');
  row.insertCell().textContent = stamp(event.at);
  const change = row.insertCell();
  function version(id?: string) {
    const code = document.createElement('code');
    code.textContent = id?.slice(0, 12) ?? '未知';
    code.title = id ?? '';
    change.append(code);
  }
  const same = from === event.id;
  if (!same && (from || !manual)) {
    version(from);
    const arrow = document.createElement('span');
    arrow.className = 'transition';
    arrow.textContent = '→';
    change.append(arrow);
  }
  version(event.id);
  const badge = document.createElement('strong');
  badge.dataset.state = event.state;
  badge.textContent = manual ? '手动版本上报' : event.state === 'ready'
    ? (from && !same ? '更新成功' : '启动成功') : states[event.state];
  row.insertCell().append(badge);
  return row;
}

export function renderVersions(server: ServerInfo) {
  const { online, target, paused } = server;
  const report = online ? server : server.lastVersion;
  const home = report?.managed;
  const history = home?.history ?? report?.manualHistory ?? [];
  const active = home?.active ?? history[0]?.id;
  const live = online && home;
  const state = el('gameRollout');
  state.textContent = !online ? '离线' : !home ? '手动部署' : states[home.state];
  state.dataset.state = live ? live.state : '';
  el('versionTime').textContent = report?.received ? '最近上报 ' + stamp(report.received) : '暂无上报';
  el('currentLabel').textContent = online ? '当前版本' : '上次在线版本';
  build('gameVersion', active, report ? '未上报' : '未连接');
  build('previousVersion', home ? home.previous : history[0]?.from, '暂无记录');
  el('gameRules').textContent = report ? '规则版本 ' + report.rules : '等待首次连接';
  const status = el('versionSync');
  const known = online && active && target;
  status.textContent = !known ? '暂无法确认' : active === target ? '已是最新' : '有新版本';
  status.dataset.state = !known ? '' : active === target ? 'ready' : 'available';
  el('versionQueue').textContent = live ? '旧版对局 ' + live.draining + '　待交结算 ' + live.pending
    : '暂无运行数据';
  el('updatePolicy').textContent = !online ? '离线时无法操作' : !home ? '未启用托管更新'
    : paused ? '自动更新已暂停' : '自动更新已开启';
  btn('toggleUpdates').textContent = paused ? '开启自动更新' : '暂停自动更新';
  btn('toggleUpdates').disabled = !live;
  btn('checkUpdate').disabled = !live || !!paused || !target;
  btn('rollbackGame').disabled = !live || !live.previous || live.previous === live.active;

  const rows = el('gameHistory');
  rows.replaceChildren(...history.map((event, i) => {
    // Older managers only reported destinations. Failed attempts never changed the running version.
    const from = event.from ?? history.slice(i + 1).find(e => e.state === 'ready' || e.state === 'rollback')?.id;
    return historyRow(event, from, !home);
  }));
  if (!rows.children.length) {
    const cell = (rows as HTMLTableSectionElement).insertRow().insertCell();
    cell.colSpan = 3;
    cell.textContent = online && !home ? '手动部署的游戏服未上报更新记录' : '暂无更新记录';
  }
}
