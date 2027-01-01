import type { MonitorReport } from '../../shared/monitor';
import type { ServerInfo } from '../src/lobby/fleet';
import { monitorPanel } from './monitor';
import { renderTraffic, renderRates, type Data } from './traffic';

type Servers = { servers: ServerInfo[] };
type AdminRequest = <T>(route: string, body?: object) => Promise<T>;
const el = (id: string) => document.getElementById(id)!;
const btn = (id: string) => el(id) as HTMLButtonElement;

function serverEditor(request: AdminRequest, changed: (id: number, list: ServerInfo[]) => void) {
  const dialog = el('serverDialog') as HTMLDialogElement;
  const form = el('serverEditor') as HTMLFormElement;
  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
  const output = el('serverMessage');
  const secret = el('serverSecret') as HTMLTextAreaElement;
  let current: ServerInfo | undefined,
    busy = false;

  async function commit(action: string) {
    if (busy) return;
    if (action === 'remove' && !confirm('移除「' + current?.name + '」并撤销其密钥？历史对局仍会保留。'))
      return;
    if (action === 'rotate' && !confirm('重置后旧密钥立即失效，需更新该游戏服配置。继续？')) return;
    busy = true;
    output.textContent = '正在保存…';
    btn('closeServer').disabled = true;
    form.inert = true;
    try {
      const result = await request<Servers & { id: number; secret?: string }>('servers', {
        action,
        id: current?.id,
        name: field('label').value.trim(),
        url: field('url').value.trim(),
        limit: field('limit').valueAsNumber,
        enabled: field('enabled').checked,
      });
      output.textContent = '';
      if (result.secret) {
        form.hidden = true;
        el('issuedKey').hidden = false;
        el('serverTitle').textContent = '接入密钥 · ' + result.servers.find((s) => s.id === result.id)?.name;
        secret.value = 'GAME_SECRET=' + result.secret;
        secret.select();
      } else dialog.close();
      changed(action === 'remove' ? 1 : result.id, result.servers);
    } catch (e) {
      output.textContent =
        e instanceof Error && 'status' in e
          ? e.message
          : '操作结果未确认，请刷新服务器列表。未收到密钥可暂停后重置。';
    } finally {
      busy = false;
      btn('closeServer').disabled = false;
      form.inert = false;
    }
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    void commit(current ? 'update' : 'add');
  };
  btn('removeServer').onclick = () => void commit('remove');
  btn('rotateServer').onclick = () => void commit('rotate');
  btn('copySecret').onclick = async () => {
    try {
      await navigator.clipboard.writeText(secret.value);
      output.textContent = '配置已复制';
    } catch {
      secret.select();
      output.textContent = '请按 Ctrl+C 复制配置。';
    }
  };
  btn('closeServer').onclick = () => {
    secret.value = '';
    dialog.close();
  };
  dialog.oncancel = (e) => {
    if (busy) e.preventDefault();
    else secret.value = '';
  };
  dialog.onclose = () => {
    secret.value = '';
  };
  return (server?: ServerInfo) => {
    current = server;
    output.textContent = secret.value = '';
    el('serverTitle').textContent = server ? '配置服务器' : '添加服务器';
    form.hidden = false;
    el('issuedKey').hidden = true;
    field('label').value = server?.name ?? '';
    field('url').value = server?.url ?? '';
    field('limit').value = String(server?.limit ?? 200);
    field('enabled').checked = server?.enabled ?? true;
    const fixed = !!server && (server.id === 1 || server.enabled || !!(server.rooms + server.reserved));
    field('url').readOnly = fixed;
    for (const id of ['removeServer', 'rotateServer']) {
      btn(id).hidden = !server || server.id === 1;
      btn(id).disabled = fixed;
    }
    dialog.showModal();
  };
}

export function serverPanel(
  request: AdminRequest,
  run: (fn: () => Promise<void>) => void,
  openMatch: (id: string, online: boolean) => void,
) {
  const health = monitorPanel();
  const budget = el('budget') as HTMLInputElement;
  let id = 1,
    network = false,
    version = 0;
  let selected: ServerInfo | undefined;
  let report: Data | undefined;
  const phases = { ready: '运行中', starting: '启动检查中', downloading: '正在下载', failed: '更新失败，等待重试', rollback: '已回退' };
  function versions(server?: ServerInfo) {
    const home = server?.managed;
    el('gameUpdates').hidden = !server;
    if (!server) return;
    el('gameVersion').textContent = home
      ? '规则 ' + server.rules + ' · ' + home.active.slice(0, 10) + ' → ' + (server.target?.slice(0, 10) ?? '未发布')
      : server.online ? '手动更新 · 规则 ' + server.rules : '未连接';
    el('gameRollout').textContent = home ? [
      phases[home.state], server.paused ? '自动更新已暂停' : '自动更新已开启',
      '旧版 ' + home.draining + ' 局', '待交结算 ' + home.pending,
    ].join('　') : '';
    btn('toggleUpdates').textContent = server.paused ? '开启自动更新' : '暂停自动更新';
    btn('toggleUpdates').disabled = !home;
    btn('checkUpdate').disabled = !home || !!server.paused || !server.target;
    btn('rollbackGame').disabled = !home?.previous;
    el('gameHistory').parentElement!.hidden = !home;
    el('gameHistory').replaceChildren(...(home?.history ?? []).map(event => {
      const line = document.createElement('li');
      line.textContent = new Date(event.at).toLocaleString() + '　' + event.id.slice(0, 10) + '　' + phases[event.state];
      return line;
    }));
  }
  function update(action: string) {
    const server = selected;
    if (!server?.managed) return;
    if (action === 'rollback' && !confirm('将暂停自动更新并尝试切回上一版。只允许规则相同的版本回退，当前对局继续。')) return;
    run(async () => {
      const result = await request<Servers>('servers', { action, id: server.id });
      if (id !== server.id) return;
      list(result.servers);
      el('gameRollout').textContent = '已保存，等待游戏服心跳确认';
    });
  }
  btn('toggleUpdates').onclick = () => update(selected?.paused ? 'resumeUpdates' : 'pauseUpdates');
  btn('checkUpdate').onclick = () => update('checkUpdate');
  btn('rollbackGame').onclick = () => update('rollback');
  function list(servers: ServerInfo[]) {
    selected = servers.find((s) => s.id === id);
    versions(selected);
    btn('editServer').disabled = !selected;
    el('instanceUrl').textContent = selected?.url ?? '';
    el('fleetCount').textContent = servers.filter((s) => s.online).length + ' / ' + servers.length + ' 在线';
    const container = el('fleetList');
    const scroll = container.scrollLeft;
    container.replaceChildren(
      ...servers.map((s) => {
        const card = document.createElement('button');
        card.dataset.server = String(s.id);
        card.setAttribute('aria-pressed', String(s.id === id));
        const title = document.createElement('strong'),
          state = document.createElement('span');
        title.textContent = s.name;
        state.textContent = !s.online
          ? '离线'
          : !s.enabled
            ? '暂停分配'
            : s.managed?.accepting === false ? '启动检查中'
            : s.rooms + s.reserved >= s.limit
              ? '满载'
              : '在线';
        state.className = !s.online
          ? 'muted'
          : !s.enabled || s.rooms + s.reserved >= s.limit
            ? 'warn'
            : 'active';
        const details = document.createElement('div');
        details.textContent =
          '房间 ' +
          (s.rooms + s.reserved) +
          ' / ' +
          s.limit +
          '　' +
          s.seats +
          ' 人在线' +
          (s.reserved ? ' · ' + s.reserved + ' 局转入中' : '') +
          (!s.online && !s.enabled ? ' · 已暂停' : '');
        card.append(title, state, details);
        card.onclick = () => choose(s.id, network);
        return card;
      }),
    );
    container.scrollLeft = scroll;
  }
  function choose(next: number, traffic: boolean, servers?: ServerInfo[]) {
    id = next;
    network = traffic;
    report = undefined;
    budget.value = '';
    btn('saveBudget').disabled = true;
    el('resourcePanel').hidden = el('network').hidden = true;
    if (servers) list(servers);
    else {
      versions();
      btn('editServer').disabled = true;
      el('instanceUrl').textContent = '正在读取…';
    }
    btn('showResources').setAttribute('aria-pressed', String(!network));
    btn('showNetwork').setAttribute('aria-pressed', String(network));
    run(refresh);
  }
  const editor = serverEditor(request, (next, servers) => choose(next, network, servers));
  btn('editServer').onclick = () => {
    if (selected) editor(selected);
  };
  btn('addServer').onclick = () => editor();
  btn('showResources').onclick = () => choose(id, false);
  btn('showNetwork').onclick = () => choose(id, true);
  btn('refreshTraffic').onclick = btn('healthRefresh').onclick = () => run(refresh);
  btn('saveBudget').onclick = () => {
    if (budget.reportValidity()) run(() => refresh(false, { mb: budget.valueAsNumber }));
  };

  async function refresh(live = false, body?: { mb: number }) {
    const v = ++version;
    const params = new URLSearchParams();
    if (id !== 1) params.set('server', String(id));
    if (network && live && report) params.set('live', '1');
    const path = (network ? 'network' : 'monitor') + (params.size ? '?' + params : '');
    try {
      if (network) {
        const result = await request<Servers & Data>(path, body);
        if (v !== version) return;
        list(result.servers);
        el('network').hidden = false;
        if (params.has('live') && report) return renderRates({ ...report, ...result });
        report = result;
        budget.value = String(result.budget);
        btn('saveBudget').disabled = false;
        renderRates(result);
        renderTraffic(result, openMatch);
      } else {
        const result = await request<Servers & MonitorReport>(path);
        if (v !== version) return;
        list(result.servers);
        el('resourcePanel').hidden = false;
        health(result);
      }
    } catch (error) {
      if (v !== version) return;
      if (id !== 1 && error instanceof Error && 'status' in error && error.status === 404)
        return choose(1, network);
      if (!network) {
        el('resourcePanel').hidden = false;
        health();
      } else {
        el('network').hidden = true;
        report = undefined;
      }
      el('instanceUrl').textContent = '读取失败，请刷新';
      throw error;
    }
  }
  return refresh;
}
