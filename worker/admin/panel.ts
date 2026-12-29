import { competitiveModes, modeNames, type RankedMode } from '../../shared/modes';
import type { VerificationPolicy } from '../../shared/turnstile';
import { tier } from '../../shared/career';
import { openRating } from './ratings';
import { rewardsPanel } from './rewards';
import { serverPanel } from './servers';
import { historyPanel } from './history';
import { openNotification } from './notifications';
import { openAccountDetails } from './account-details';
import { modeComparison } from './comparison';
import type { ModeSummary } from '../src/admin/mode-stats';
import { chart, stamp, type Trend } from './trend';
import type { PlayerRow as Player } from '../src/admin/players';
import type { dailyActivity } from '../src/admin/activity';
import type { GameHeartbeat } from '../../shared/cloud';
import { renderRooms } from './rooms';
import { publicationPanel } from './publications';
import { suggestionPanel } from './suggestions';
type Overview = Pick<GameHeartbeat,'rooms'> & {
  presence:number;
  accounts: number;
  uptime: number;
  serverOnline: boolean;
  onlineServers: number;
  today: number;
};
const el = (id: string) => document.getElementById(id)!;
const input = (id: string) => el(id) as HTMLInputElement;
const message = el('message');
let token = '',
  tab = '',
  cursor = 0,
  query = '',
  version = 0;
let pending = 0;
async function request<T>(route: string, body?: object) {
  if (++pending === 1) el('panel').setAttribute('aria-busy', 'true');
  try {
    return await fetchAdmin<T>(route, body);
  } finally {
    if (--pending === 0) el('panel').removeAttribute('aria-busy');
  }
}
async function fetchAdmin<T>(route: string, body?: object): Promise<T> {
  const response = await fetch('api/' + route, {
    headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    method: body ? (route === 'origins' ? 'PUT' : 'POST') : 'GET',
    redirect: 'error',
    credentials: 'omit',
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const value = await response.json();
  if (!response.ok) throw Object.assign(Error(value.error || '操作未完成，请重试。'), {status: response.status});
  return value;
}
function run(task: () => Promise<void>, background = false) {
  if (background && pending) return;
  if (!background) message.textContent = '';
  const origin = tab;
  void task().catch((e) => {
    if (tab !== origin) return;
    message.textContent = e instanceof Error && !(e instanceof DOMException || e instanceof TypeError)
      ? e.message : '连接失败，请重试。';
  });
}
const duration = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
function row(parent: HTMLElement, values: (string | number)[]) {
  const r = document.createElement('tr');
  for (const v of values) r.insertCell().textContent = String(v);
  parent.append(r);
  return r;
}
function empty(parent: HTMLElement, text: string, n: number) {
  if (!parent.children.length) row(parent, [text]).cells[0].colSpan = n;
}
let requestedMatch: string | undefined;
function select(name: string) {
  version++;
  if (name !== tab) window.scrollTo(0, 0);
  tab = name;
  requestedMatch = undefined;
  document.querySelectorAll<HTMLElement>('#panel > section').forEach((s) => (s.hidden = s.id !== tab));
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tab]'))
    b.setAttribute('aria-current', String(tab === b.dataset.tab));
}
const monitor = serverPanel(request,run,(match,online)=>{
  select(online ? 'rooms' : 'history');
  if (online) requestedMatch = match;
  run(() => online ? overview() : history(match));
});
const history = historyPanel(request, run);
let loading = false;
let nextTotals = 0;
async function overview(live = false) {
  if (loading) return;
  loading = true;
  try {
    const data = live && Date.now() < nextTotals
      ? await request<Omit<Overview,'today'|'accounts'>>('live')
      : await request<Overview>('overview');
    if (!tab) {
      el('login').hidden = true;
      el('exit').hidden = el('panel').hidden = false;
      select('rooms');
    }
    if (tab !== 'rooms') return;
    renderRooms(el('games'), data.rooms, (id, name) =>
      run(async () => {
        if (!confirm('将「' + name + '」踢出对局？')) return;
        await request('players', { action: 'kick', id });
        await overview();
      }),
    );
    if (requestedMatch) {
      const match = requestedMatch;
      requestedMatch = undefined;
      const code = data.rooms.find((r) => r.matchId === match)?.code;
      const row = Array.from(el('games').querySelectorAll('details')).find((r) => r.dataset.code === code);
      if (!row) {
        // It may have ended since the last monthly report.
        select('history');
        return history(match);
      }
      row.open = true;
      row.querySelector('summary')!.focus();
    }
    el('total').textContent = String(data.rooms.length);
    el('connected').textContent = String(data.rooms.reduce((n, r) => n + r.online, 0));
    if ('accounts' in data && 'today' in data) {
      nextTotals = Date.now() + 300000;
      el('dau').textContent = String(data.today);
      el('accounts').textContent = String(data.accounts);
    }
    el('presence').textContent = String(data.presence);
    el('time').textContent = new Date().toLocaleTimeString() + ' 更新';
    const runtime = data.serverOnline
        ? '大厅在线 · ' + (data.onlineServers > 1 ? data.onlineServers + ' 台游戏服在线' : '游戏服在线 · 已运行 ' + duration(data.uptime))
        : '大厅在线 · 游戏服离线 · 辅助直连仍可使用';
    el('uptime').textContent = runtime + ' · 房间每 5 秒刷新，账号概览每 5 分钟刷新';
  } finally {
    loading = false;
  }
}
const chosen = new Map<number, string>();
const buttons = document.querySelectorAll<HTMLButtonElement>('[data-op]');
const regular = '#users input:not([data-manager])';
let sort = 'id',
  dir = 'asc',
  busy = false;
function selection() {
  const all = input('all'),
    boxes = document.querySelectorAll<HTMLInputElement>(regular);
  const manager = !!el('users').querySelector('input[data-manager]:checked');
  all.disabled = !boxes.length;
  all.checked = !!boxes.length && Array.from(boxes).every((b) => b.checked);
  all.indeterminate = !all.checked && Array.from(boxes).some(b => b.checked);
  el('count').textContent = '已选 ' + chosen.size + ' 人' + (chosen.size > 200 ? '，单次最多 200 人' : '');
  buttons.forEach(
    (b) =>
      (b.disabled =
        busy ||
        (!chosen.size && b.dataset.op !== 'wallet') ||
        chosen.size > 200 ||
        (manager && !['wallet', 'details', 'notify', 'rating'].includes(b.dataset.op!)) ||
        (['rename', 'reset', 'details'].includes(b.dataset.op!) && chosen.size !== 1)),
  );
}
input('all').onchange = () => {
  const checked = input('all').checked;
  for (const box of document.querySelectorAll<HTMLInputElement>(regular)) {
    box.checked = checked;
    if (checked) chosen.set(Number(box.value), box.dataset.name!);
    else chosen.delete(Number(box.value));
  }
  selection();
};
el('clear').onclick = () => {
  chosen.clear();
  el('users')
    .querySelectorAll('input')
    .forEach((b) => (b.checked = false));
  selection();
};
function renderActivity(cell: HTMLTableCellElement, online: boolean, activity?: string | null) {
  cell.textContent = online ? '● ' + (activity || '在线') : '离线';
  cell.className = online ? 'active' : 'muted';
}
async function refreshActivity() {
  const cells = el('users').querySelectorAll<HTMLTableCellElement>('td[data-player]');
  if (!cells.length) return;
  const id = version;
  const data = await request<Pick<Player, 'id' | 'activity'>[]>('players/live');
  if (id !== version || tab !== 'players') return;
  const live = new Map(data.map(player => [player.id, player.activity]));
  for (const cell of cells) {
    const player = Number(cell.dataset.player);
    renderActivity(cell, live.has(player), live.get(player));
  }
}
let listedSeason = '';
const ladder = el('ratingMode') as HTMLSelectElement;
let listedMode: RankedMode = competitiveModes[0];
for (const mode of competitiveModes) ladder.add(new Option(modeNames[mode], mode));
ladder.onchange = () => {
  chosen.clear();
  el('users').replaceChildren();
  run(() => players());
};
async function players(append = false): Promise<void> {
  const id = ++version;
  const term = append ? query : input('query').value.trim();
  const offset = append ? cursor : 0;
  const data = await request<{ players: Player[]; more: boolean; season: string; mode: RankedMode }>(
    'players?' + new URLSearchParams({ offset: String(offset), q: term, sort, dir, mode: ladder.value }),
  );
  if (id !== version) return;
  const list = el('users');
  if (append && listedSeason !== data.season) return players(false);
  listedSeason = data.season;
  listedMode = data.mode;
  if (!append) {
    chosen.clear();
    query = term;
    cursor = 0;
    list.replaceChildren();
  }
  for (const p of data.players) {
    const tr = row(list, [
      '',
      p.id,
      p.name,
      p.manager ? '管理员' : p.disabled ? '已停用' : p.until ? '禁赛至 ' + stamp(p.until) : '正常',
      '',
      tier(p.points) + ' · ' + p.points,
      stamp(p.created),
      p.login ? stamp(p.login) : '—',
      duration(Math.floor(p.duration / 1000)),
    ]);
    tr.cells[4].dataset.player = String(p.id);
    renderActivity(tr.cells[4], !!p.online, p.activity);
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = String(p.id);
    box.dataset.name = p.name;
    box.dataset.points = String(p.points);
    if (p.manager) {
      box.dataset.manager = '1';
      box.title = '管理员账号支持查看详情、发通知、奖励发放和调整段位分，全选不包含管理员';
    }
    box.setAttribute('aria-label', '选择 ' + p.name);
    box.onchange = () => {
      if (box.checked) chosen.set(p.id, p.name);
      else chosen.delete(p.id);
      selection();
    };
    tr.cells[0].append(box);
    tr.onclick = (e) => {
      if (e.target !== box) box.click();
    };
  }
  cursor += data.players.length;
  empty(list, '没有匹配的账号', 9);
  el('more').hidden = !data.more;
  selection();
}
const headers = document.querySelectorAll<HTMLButtonElement>('[data-sort]');
function sortLabel() {
  headers.forEach((b) =>
    b.parentElement!.setAttribute(
      'aria-sort',
      b.dataset.sort === sort ? (dir === 'asc' ? 'ascending' : 'descending') : 'none',
    ),
  );
}
sortLabel();
headers.forEach(
  (b) =>
    (b.onclick = () => {
      dir =
        sort === b.dataset.sort && dir === 'asc'
          ? 'desc'
          : sort === b.dataset.sort
            ? 'asc'
            : ['name', 'id'].includes(b.dataset.sort!)
              ? 'asc'
              : 'desc';
      sort = b.dataset.sort!;
      sortLabel();
      run(() => players());
    }),
);
buttons.forEach(
  (b) =>
    (b.onclick = () =>
      run(async () => {
        const ids = [...chosen.keys()],
          action = b.dataset.op!;
        if (busy || b.disabled) return;
        if (action === 'wallet') return rewards([...chosen].map(([id, name]) => ({ id, name })));
        if (!ids.length) return;
        if (action === 'rating') {
          const targets = Array.from(el('users').querySelectorAll<HTMLInputElement>('input:checked'),
            box => ({id: Number(box.value), name: box.dataset.name!, points: Number(box.dataset.points)}));
          return openRating(targets, listedSeason, listedMode, request, () => run(() => players()));
        }
        if (action === 'details') return openAccountDetails(ids[0], request);
        if (action === 'notify') return openNotification(chosen, request);
        const who = ids.length === 1 ? '「' + chosen.get(ids[0]) + '」' : ids.length + ' 个账号';
        const name =
          action === 'rename'
            ? prompt('为' + who + '输入新昵称。旧登录将失效，请将生成的临时重置码私发给本人。')?.trim()
            : undefined;
        if (action === 'rename' && !name) return;
        if (!confirm(b.textContent + who + (name ? ' → ' + name : '') + '？')) return;
        busy = true;
        selection();
        try {
          const reply = await request<{ code?: string }>('players', { ids, action, name });
          if (reply.code) {
            el('code').textContent = reply.code;
            document.querySelector('dialog')!.showModal();
          }
          message.textContent = '已处理 ' + ids.length + ' 个账号';
          if (tab === 'players') await players();
        } finally {
          busy = false;
          selection();
        }
      })),
);
const render = chart(el('trend') as HTMLCanvasElement, el('point'));
const compare = modeComparison();
let selectedMonth = '',
  daily = false;
for (const id of ['hourly', 'daily']) {
  el(id).onclick = () => {
    daily = id === 'daily';
    el('archive').hidden = !daily;
    el('daily').setAttribute('aria-pressed', String(daily));
    el('hourly').setAttribute('aria-pressed', String(!daily));
    run(stats);
  };
}
function showMonth(month: string) {
  selectedMonth = month;
  run(stats);
}
input('month').onchange = () => showMonth(input('month').value);
el('thisMonth').onclick = () => showMonth('');
for (const [id, step] of [
  ['prevMonth', -1],
  ['nextMonth', 1],
] as const) {
  input(id).disabled = true;
  el(id).onclick = () => {
    const d = new Date(input('month').value + '-01T00:00:00Z');
    d.setUTCMonth(d.getUTCMonth() + step);
    showMonth(d.toISOString().slice(0, 7));
  };
}
async function stats() {
  const v = ++version;
  const params = new URLSearchParams({ hours: input('hours').value, month: selectedMonth });
  const data = await request<Trend & { modes: ModeSummary[]; dailyActivity: Awaited<ReturnType<typeof dailyActivity>> }>(
    'stats?' + params,
  );
  if (v !== version) return;
  compare(data.modes);
  const { firstMonth, currentMonth, month, days } = data.dailyActivity;
  render(
    daily
      ? days
          .slice()
          .reverse()
          .map((d) => ({ time: Date.parse(d.date), peak: d.active }))
      : data.points,
    daily,
  );
  el('now').textContent = daily ? '全服 · 每日去重' : '全服 · 当前在线 ' + data.count + ' 人　灰色表示未采样';
  const picker = input('month');
  picker.min = firstMonth;
  picker.max = currentMonth;
  if (picker.value !== month) picker.value = month;
  input('prevMonth').disabled = month === firstMonth;
  input('nextMonth').disabled = input('thisMonth').disabled = month === currentMonth;
}
input('hours').onchange = () => run(stats);
const publications = publicationPanel(request, run);
const rewards = rewardsPanel(request);
const suggestions = suggestionPanel(request, run);
async function audit() {
  const v = ++version;
  const data = await request<{ incidents: (GameHeartbeat['incidents'][number]&{name:string})[] }>(
    'incidents',
  );
  if (v !== version) return;
  const incidents = el('incidents');
  incidents.replaceChildren();
  for (const e of data.incidents)
    row(incidents, [stamp(e.minute * 60000), e.name + ' #' + e.player, e.reason, e.hits, e.level]);
  empty(incidents, '暂无异常', 5);
}
const list = el('list') as HTMLTextAreaElement;
const verification = el('verificationPolicy') as HTMLFormElement;
async function turnstile(save = false) {
  const box = verification.querySelector('fieldset')!;
  const output = verification.querySelector('output')!;
  const body = save ? { enabled: Array.from(new FormData(verification).keys()) } : undefined;
  box.disabled = true;
  output.textContent = save ? '正在保存…' : '读取中…';
  const policy = await request<VerificationPolicy>('turnstile', body);
  for (const key of verification.querySelectorAll('input')) {
    key.checked = policy.enabled.some(name => name === key.name);
  }
  box.disabled = !policy.configured;
  output.textContent = !policy.configured ? '此服务器未配置 Turnstile' :
    !policy.enabled.length ? '已关闭全部人机验证' : save ? '设置已生效' : '';
}
verification.onsubmit = event => {
  event.preventDefault();
  run(() => turnstile(true));
};
async function origins(body?: object) {
  const id = ++version;
  list.disabled = true;
  try {
    const data = await request<{ origins: string[] }>('origins', body);
    if (id !== version) return;
    list.value = data.origins.join('\n');
    if (body) message.textContent = '来源已生效';
  } finally {
    list.disabled = false;
  }
}
document.querySelector('dialog')!.onclose = () => {
  el('code').textContent = '';
};
el('login').onsubmit = (e) => {
  e.preventDefault();
  if (loading) return;
  token = input('token').value.trim();
  input('token').value = '';
  run(overview);
};
el('exit').onclick = () => location.reload();
el('refresh').onclick = () => run(overview);
el('search').onsubmit = (e) => {
  e.preventDefault();
  run(() => players());
};
el('more').onclick = () => run(() => players(true));
el('apply').onclick = () => {
  const values = list.value
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!list.disabled && confirm(values.length ? '保存新的允许来源？' : '将拒绝所有新的游戏连接，确认清空？'))
    run(() => origins({ origins: values }));
};
el('reset').onclick = () => {
  if (!list.disabled && confirm('恢复后端启动时配置的来源？')) run(() => origins({ reset: true }));
};
document.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach(
  (b) =>
    (b.onclick = () => {
      select(b.dataset.tab!);
      if (tab === 'monitor') return run(monitor);
      if (tab === 'history') return run(history);
      if (tab === 'publications') return run(publications);
      if (tab === 'suggestions') return run(suggestions);
      run(() =>
        tab === 'rooms'
          ? overview()
          : tab === 'players'
            ? players()
            : tab === 'stats'
              ? stats()
              : tab === 'audit'
                ? audit()
                : Promise.all([origins(), turnstile()]).then(() => {}),
      );
    }),
);
// Poll only the visible view, without overlapping a slow fetch or clearing manual feedback.
setInterval(() => {
  if (!document.hidden && tab === 'rooms') run(() => overview(true), true);
}, 5000);
setInterval(() => {
  if (document.hidden) return;
  if (tab === 'monitor') run(() => monitor(true), true);
  if (tab === 'audit') run(audit, true);
  if (tab === 'players') run(refreshActivity, true);
}, 15000);
setInterval(() => {
  if (!document.hidden && tab === 'stats') run(stats, true);
}, 300000);
