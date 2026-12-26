import { isMode, modeNames } from '../../shared/modes';
import { stamp } from './trend';
import type { GameHeartbeat, TrafficTotals } from '../../shared/cloud';
import type { trafficReport } from '../src/admin/network';

export type Data = Awaited<ReturnType<typeof trafficReport>> & Omit<NonNullable<GameHeartbeat['traffic']>, 'buckets'>;
const el = (id: string) => document.getElementById(id)!;
const format = (n: number) => n.toLocaleString('zh-CN', { maximumFractionDigits: 3 });
const mb = (t: TrafficTotals) => (t.up + t.down) / 1e6;
const rate = (bytes: number) => format(bytes * 0.0008) + ' Kbps';
function node(tag: string, value: string) {
  const n = document.createElement(tag);
  n.textContent = value;
  return n;
}
export function renderRates(data: Data) {
  const { total, today, rtc, recent, budget, peak, p95, p99, rtt } = data;
  const direct = recent.rtc ?? { up: 0, down: 0, rx: 0, tx: 0 };
  const used = mb(total);
  const combined = used + mb(rtc.total);
  const rates = el('rates');
  rates.replaceChildren();
  for (const [key, wsValue, rtcValue, tally] of [
    ['收到 · 10s', rate(recent.up), rate(direct.up)],
    ['发出 · 10s', rate(recent.down), rate(direct.down)],
    ['今日', format(mb(today)) + ' MB', format(mb(rtc.today)) + ' MB', [today, rtc.today]],
    ['本月', format(used) + ' MB', format(mb(rtc.total)) + ' MB', [total, rtc.total]],
    ['花生壳预估剩余', format(Math.max(0, budget - used)) + ' MB',
      '本月占比 ' + (combined ? (100 * mb(rtc.total) / combined).toFixed(1) + '%' : '—')],
  ] as const) {
    const a = node('article', key);
    if (tally) a.title = 'WS ' + breakdown(tally[0]) + '\nRTC ' + breakdown(tally[1]);
    a.append(node('b', 'WS　' + wsValue), node('small', 'RTC　' + rtcValue));
    rates.append(a);
  }
  el('timing').textContent =
    `收 / 发（包每秒） WS ${recent.rx / 10} / ${recent.tx / 10}　RTC ${direct.rx / 10} / ${direct.tx / 10}　·　WS RTT 中位 ${rtt ?? '—'} ms　·　逻辑帧 P95 / P99　${p95 ?? '—'} / ${p99 ?? '—'} ms　·　单连接积压峰值 ${format(peak)} B`;
}

type OpenMatch = (id: string, online: boolean) => void;
const modeLabel = (mode: string) => isMode(mode) ? modeNames[mode] : mode || '未知模式';
const amount = (bytes: number) => {
  if (bytes < 1000) return format(bytes) + ' B';
  if (bytes < 1e6) return format(bytes / 1000) + ' KB';
  return format(bytes / 1e6) + ' MB';
};
const breakdown = (t: TrafficTotals) =>
  `收 ${format(t.up)} B / ${format(t.rx)} 包，发 ${format(t.down)} B / ${format(t.tx)} 包`;

export function renderTraffic(data: Data, openMatch: OpenMatch) {
  const wsButton = el('showWs'), rtcButton = el('showRtc');
  function select(isRtc: boolean) {
    wsButton.setAttribute('aria-pressed', String(!isRtc));
    rtcButton.setAttribute('aria-pressed', String(isRtc));
    renderBreakdown(isRtc ? data.rtc : data, openMatch);
  }
  wsButton.onclick = () => select(false);
  rtcButton.onclick = () => select(true);
  select(rtcButton.getAttribute('aria-pressed') === 'true');
}

function renderBreakdown(data: Data['rtc'], openMatch: OpenMatch) {
  const graph = el('trafficTrend'),
    max = Math.max(1, ...data.hours.map((t) => t.up + t.down));
  graph.replaceChildren();
  for (const t of data.hours) {
    const bar = node('div', '');
    bar.title = stamp(t.hour * 3600000).slice(5, 16) + ' · ' + breakdown(t);
    for (const bytes of [t.down, t.up]) {
      const i = node('i', '');
      i.style.height = (bytes / max) * 100 + 'px';
      bar.append(i);
    }
    bar.append(node('small', String((t.hour + 8) % 24).padStart(2, '0')));
    graph.append(bar);
  }
  function list<T extends TrafficTotals>(
    id: string, labels: string[], values: T[], cells: (value: T) => (string | HTMLElement)[],
  ) {
    const table = document.createElement('table');
    const head = table.createTHead().insertRow();
    for (const label of [...labels, '流量', '包数']) head.append(node('th', label));
    const body = table.createTBody();
    for (const t of values) {
      const row = body.insertRow();
      row.title = breakdown(t);
      for (const v of [...cells(t), amount(t.up + t.down), format(t.rx + t.tx)])
        row.insertCell().append(v);
    }
    if (!values.length) {
      const empty = body.insertRow().insertCell();
      empty.colSpan = head.cells.length;
      empty.textContent = '本月暂无数据';
    }
    el(id).replaceChildren(table);
  }
  list('usage', ['本月分类'], data.kinds, (t) => [t.name.replace(/^(WS|RTC) /, '')]);
  list('byMode', ['本月模式'], data.modes, (t) => [modeLabel(t.name)]);
  list('byRoom', ['对局 · 前 50', '时间'], data.rooms, (t) => {
    const label = modeLabel(t.mode);
    const time = t.ended !== null
      ? stamp(t.ended).slice(5)
      : (t.status ?? '计量') + ' · ' + stamp(t.firstHour * 3600000).slice(5, 13) + '时';
    if (t.ended === null && !t.status) return [label, time];
    const link = node('button', label + ' ↗');
    link.setAttribute('aria-label', '查看' + label + '对局 ' + time);
    link.title = (t.status ? '在线对局' : '历史对局') + ' · ' + t.room;
    link.onclick = () => openMatch(t.room, !!t.status);
    return [link, time];
  });
}
