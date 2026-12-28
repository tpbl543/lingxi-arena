import { pickedCoins } from '../../shared/gift-score';
import { modeNames, isMode } from '../../shared/modes';
import type { gameHistory } from '../src/admin/history';
import { stamp } from './trend';
import { factions } from '../../shared/freight';

type Page = Awaited<ReturnType<typeof gameHistory>>;
type Game = Page['games'][number];
const sources: Record<string, string> = {
  quick: '竞技匹配',
  room: '自建房',
  casual: '休闲匹配',
  server: '常驻服旧记录',
  auto: '辅助直连',
  rtc: '好友直连',
  legacy: '旧版上报',
  aborted: '中断',
};
function label(value: string, style = '') {
  const el = document.createElement('span');
  el.textContent = value;
  el.className = style;
  return el;
}
function clock(seconds: number | null) {
  if (seconds === null) return '—';
  return [Math.floor(seconds / 60), seconds % 60].map((v) => String(v).padStart(2, '0')).join(':');
}
function renderGame(g: Game) {
  const row = document.createElement('details');
  const head = document.createElement('summary');
  const badges = label('', 'badges');
  const count = g.participants ?? g.members.length;
  const reported = ['auto', 'rtc', 'legacy'].includes(g.source);
  const ranked = g.members.some((m) => m.rated);
  const verdict = g.draw
    ? '平局'
    : reported
      ? '玩家上报'
      : g.source === 'aborted'
        ? '未结算'
        : ranked
          ? '排位'
          : g.members.some((m) => m.verified)
            ? '正式战绩'
            : '场次摘要';
  const date = new Date(g.ended + 28800000);
  head.append(
    label(Number.isNaN(date.getTime()) ? '时间未知' : stamp(g.ended)),
    label(isMode(g.mode) ? modeNames[g.mode] : g.mode, 'room-mode'),
    label(sources[g.source] ?? g.source),
    label(g.map ?? '—'),
    label(clock(g.seconds)),
    label(count + (reported ? ' 份上报' : g.capacity ? ' / ' + g.capacity + ' 人' : ' 人')),
    badges,
    label(verdict, ranked ? 'active' : 'muted'),
  );
  for (const m of g.members) {
    const chip = label(m.name, 'historyBadge');
    chip.title = '#' + m.player;
    badges.append(chip);
  }
  if (!badges.childElementCount) badges.textContent = '未记录名单';
  row.append(head);
  row.ontoggle = () => {
    if (!row.open || row.children.length > 1) return;
    const body = document.createElement('div');
    body.className = 'historyDetail';
    body.append(label('对局编号 ' + g.uuid));
    if (g.room) body.append(label('房间 ' + g.room));
    if (g.city_blue != null && g.city_red != null) body.append(label('蓝方 ' + g.city_blue + ' ∶ ' + g.city_red + ' 红方'));
    if (g.reason) body.append(label(g.reason));
    if (!g.members.length) body.append(label('旧记录仅包含场次摘要。'));
    else {
      const table = document.createElement('table');
      const header = table.createTHead().insertRow();
      const coins = g.mode === 'gift';
      const city = g.mode === 'city';
      for (const key of [
        '席位',
        '玩家',
        '角色',
        '阵营',
        '结果',
        ...(coins ? ['拾取', '送回', '掉落', '未送回', '送达分'] :
          [city ? '部署 / 俘获 / 抢回' : '击败 / 阵亡 / 助攻', '伤害', city ? '目标分' : '攻城 / 拆塔', '排位变化']),
      ]) {
        const th = document.createElement('th');
        th.textContent = key;
        header.append(th);
      }
      const tbody = table.createTBody();
      for (const m of g.members) {
        const tr = tbody.insertRow();
        const result =
          g.draw || (m.rank === 0 && (g.mode === 'duel' || city))
            ? '平局'
            : m.won === null
              ? '—'
              : g.mode === 'solo'
                ? '第 ' + m.rank + ' 名'
                : m.won
                  ? '胜利'
                  : '失利';
        const medal = m.mvp ? ' · MVP' : m.silver ? ' · 银牌' : '';
        for (const value of [
          (m.slot === null ? '—' : String(m.slot + 1)) + (m.takeover ? ' · 接管' : ''),
          m.name + ' #' + m.player,
          m.hero ?? '—',
          m.team === null || g.mode === 'solo' || g.mode === 'duel'
            ? '—'
            : ((g.mode === 'freight' ? factions : ['蓝方', '红方'])[m.team] ?? '—'),
          result + medal,
          ...(coins ? [
            m.gift ? pickedCoins(m.gift) : '—',
            m.gift?.delivered ?? m.legacyDelivered ?? '—',
            m.gift?.dropped ?? '—',
            m.gift?.carried ?? '—',
            m.gift?.points ?? '—',
          ] : [
            city ? (m.city ? [m.city.deployments, m.city.captures, m.city.recovers].join(' / ') : '—') :
              m.kills === null ? '—' : [m.kills, m.deaths, m.assists].join(' / '),
            m.damage ?? '—',
            city ? m.city?.points ?? '—' : g.mode === 'tower' && m.siege !== null ? m.siege + ' / ' + m.towers : '—',
            m.rated ? (Number(m.delta) > 0 ? '+' : '') + m.delta : '—',
          ]),
        ])
          tr.insertCell().textContent = String(value);
        if (m.won && m.verified) tr.cells[4].className = 'active';
      }
      body.append(table);
    }
    row.append(body);
  };
  return row;
}
export function historyPanel(
  request: <T>(route: string) => Promise<T>,
  run: (task: () => Promise<void>) => void,
) {
  const form = document.querySelector<HTMLFormElement>('#historyFilters')!;
  const rows = document.getElementById('historyRows')!;
  const status = document.getElementById('historyStatus')!;
  const prev = document.querySelector<HTMLButtonElement>('#historyPrev')!;
  const next = document.querySelector<HTMLButtonElement>('#historyNext')!;
  for (const [name, options] of [
    ['mode', modeNames],
    ['source', sources],
  ] as const) {
    const select = form.querySelector<HTMLSelectElement>('[name=' + name + ']')!;
    for (const [id, title] of Object.entries(options)) select.add(new Option(title, id));
  }
  let filters = new URLSearchParams(),
    page = 0,
    version = 0;
  type Cursor = Pick<Game, 'ended' | 'uuid'>;
  let pages: (Cursor | undefined)[] = [undefined];
  async function load(index: number, query: URLSearchParams) {
    const token = ++version;
    const params = new URLSearchParams(query);
    const cursor = index ? pages[index] : undefined;
    if (cursor) {
      params.set('before', String(cursor.ended));
      params.set('uuid', cursor.uuid);
    }
    status.textContent = '查询中…';
    try {
      const data = await request<Page>('history?' + params);
      if (token !== version) return;
      filters = query;
      page = index;
      pages = pages.slice(0, index + 1);
      if (data.more) {
        const { ended, uuid } = data.games.at(-1)!;
        pages.push({ ended, uuid });
      }
      prev.disabled = !index;
      next.disabled = !data.more;
      status.textContent = '第 ' + (index + 1) + ' 页 · 本页 ' + data.games.length + ' 局';
      rows.replaceChildren(...data.games.map(renderGame));
      if (!data.games.length) rows.textContent = '暂无符合条件的对局';
      else if (query.has('match')) {
        const row = rows.querySelector('details')!;
        row.open = true;
        row.querySelector('summary')!.focus();
      }
    } finally {
      if (token === version && status.textContent === '查询中…') status.textContent = '查询失败';
    }
  }
  const search = (match?: string) => {
    if (match) {
      for (const field of form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select'))
        field.value = field.name === 'q' ? match : '';
      return load(0, new URLSearchParams({ match }));
    }
    const params = new URLSearchParams();
    new FormData(form).forEach((v, k) => {
      if (v) params.set(k, String(v));
    });
    return load(0, params);
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    run(search);
  };
  form.onreset = () => queueMicrotask(() => run(search));
  prev.onclick = () => run(() => load(page - 1, filters));
  next.onclick = () => run(() => load(page + 1, filters));
  return search;
}
