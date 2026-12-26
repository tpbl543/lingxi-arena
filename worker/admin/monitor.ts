import { historyMs, memoryPercent, type MonitorReport, type ResourcePoint } from '../../shared/monitor';

const el = (id: string) => document.getElementById('health' + id)!;
const pct = (v?: number | null) => (v == null ? '—' : v.toFixed(1) + '%');
const ms = (v?: number | null) => (v == null ? '—' : +v.toFixed(2) + ' ms');
const size = (bytes: number) =>
  bytes >= 2 ** 30 ? (bytes / 2 ** 30).toFixed(2) + ' GiB' : Math.round(bytes / 2 ** 20) + ' MiB';
const time = (at: number) => new Date(at).toLocaleTimeString('zh-CN', { hour12: false });
const colors = ['#4653cd', '#008775', '#bb6000'];

function trend() {
  const canvas = el('Chart') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  let points: ResourcePoint[] = [],
    selected = -1,
    start = 0;
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w) return;
    canvas.width = w * devicePixelRatio;
    canvas.height = h * devicePixelRatio;
    ctx.scale(devicePixelRatio, devicePixelRatio);
    const x = (at: number) => 44 + ((w - 68) * (at - start)) / historyMs;
    const y = (v: number) => 12 + ((h - 42) * (100 - v)) / 100;
    ctx.font = '12px system-ui';
    ctx.fillStyle = '#66758f';
    ctx.textAlign = 'right';
    for (const n of [0, 25, 50, 75, 100]) {
      ctx.fillText(n + '%', 37, y(n) + 4);
      ctx.strokeStyle = '#e4e9f4';
      ctx.beginPath();
      ctx.moveTo(44, y(n));
      ctx.lineTo(w - 24, y(n));
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    for (let i = 0; i <= 6; i++) {
      const at = start + (i * historyMs) / 6;
      ctx.fillText(time(at).slice(0, 5), x(at), h - 6);
    }
    const active = points[selected] ?? points.at(-1);
    if (active) {
      ctx.fillStyle = '#d7e0f0';
      ctx.fillRect(x(active.at), 12, 1, h - 42);
    }
    (['cpu', 'memory', 'loop'] as const).forEach((key, i) => {
      ctx.strokeStyle = ctx.fillStyle = colors[i];
      ctx.lineWidth = 2;
      let last = 0;
      ctx.beginPath();
      for (const p of points) {
        const n = p[key];
        if (n === null) {
          last = 0;
          continue;
        }
        if (last && p.at - last < 75000) ctx.lineTo(x(p.at), y(n));
        else ctx.moveTo(x(p.at), y(n));
        last = p.at;
      }
      ctx.stroke();
      for (const p of points) {
        const n = p[key];
        if (n === null) continue;
        ctx.beginPath();
        ctx.arc(x(p.at), y(n), p === active ? 4 : 2, 0, Math.PI * 2);
        ctx.fill();
      }
    });
    el('Point').textContent = active
      ? [
          time(active.at),
          '整机 CPU ' + pct(active.cpu),
          '内存 ' + pct(active.memory),
          '事件循环 ' + pct(active.loop),
        ].join('　')
      : '暂无采样记录';
  }
  canvas.onpointermove = (e) => {
    if (!points.length) return;
    const at = start + (historyMs * (e.offsetX - 44)) / (canvas.clientWidth - 68);
    selected = points.reduce(
      (best, p, i) => (Math.abs(p.at - at) < Math.abs(points[best].at - at) ? i : best),
      0,
    );
    draw();
  };
  canvas.onpointerleave = () => {
    selected = -1;
    draw();
  };
  canvas.onkeydown = (e) => {
    if (!points.length || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    selected = Math.max(
      0,
      Math.min(
        points.length - 1,
        (selected < 0 ? points.length - 1 : selected) + (e.key === 'ArrowLeft' ? -1 : 1),
      ),
    );
    draw();
  };
  new ResizeObserver(draw).observe(canvas);
  return (data: MonitorReport) => {
    start = data.now - historyMs;
    points = data.history;
    selected = -1;
    draw();
  };
}

function card(label: string, value: number | null | undefined, note: string, color: string) {
  const box = document.createElement('article');
  const number = document.createElement('b'),
    bar = document.createElement('progress'),
    desc = document.createElement('small');
  number.textContent = pct(value);
  bar.max = 100;
  bar.value = value ?? 0;
  bar.setAttribute('aria-label', label);
  bar.style.setProperty('--fill', (value ?? 0) >= 95 ? '#ce3046' : (value ?? 0) >= 85 ? '#cc7900' : color);
  desc.textContent = note;
  box.append(label, number, bar, desc);
  return box;
}

function render(data: MonitorReport, failed = false) {
  const c = data.current,
    m = c?.resources;
  const age = data.received === null ? null : Math.max(0, Math.floor((data.now - data.received) / 1000));
  const memory = m ? memoryPercent(m) : null;
  const pressure = Math.max(memory ?? 0, m?.cpu ?? 0, m?.loop ?? 0);
  const stale = age !== null && age >= 60;
  const state = el('State');
  state.textContent = failed
    ? '读取失败'
    : !c
      ? '游戏服离线'
      : stale
        ? '心跳延迟'
        : !m
          ? '未上报指标'
          : pressure >= 95
            ? '压力高'
            : pressure >= 85
              ? '压力偏高'
              : m.loop === null
                ? '首轮采样中'
                : '在线';
  state.dataset.level =
    failed || !c || pressure >= 95 ? 'high' : !m || stale || pressure >= 85 ? 'warn' : 'ok';
  el('Time').textContent =
    data.received && c ? '最近心跳 ' + time(data.received) + ' · ' + age + ' 秒前' : '';
  el('Cards').replaceChildren(
    card('整机 CPU', m?.cpu, m ? m.cores + ' 个逻辑核 · 进程 ' + pct(m.processCpu) : '—', colors[0]),
    card(
      '整机内存',
      memory,
      m ? (m.estimated ? '可用 ' : '空闲 ') + size(m.available) + ' / ' + size(m.total) : '—',
      colors[1],
    ),
    card('事件循环忙碌率', m?.loop, m ? '最大卡顿 ' + ms(m.stall) : '—', colors[2]),
    card(
      '游戏进程 JS 堆',
      m ? (100 * m.heap) / m.heapLimit : null,
      m ? size(m.heap) + ' / ' + size(m.heapLimit) : '—',
      '#8455bd',
    ),
  );
  const details = el('Details');
  details.replaceChildren();
  for (const [k, v] of [
    [
      '游戏服运行时间',
      c
        ? Math.floor(c.uptime / 3600) +
          ' 时 ' +
          (Math.floor(c.uptime / 60) % 60) +
          ' 分 ' +
          (Math.floor(c.uptime) % 60) +
          ' 秒'
        : '—',
    ],
    ['游戏房间 / 在线席位', c ? c.rooms + ' / ' + c.seats : '—'],
    ['进程常驻内存', m ? size(m.rss) : '—'],
    ['进程 CPU', pct(m?.processCpu)],
    ['逻辑帧 P95', ms(c?.p95)],
    ['逻辑帧 P99', ms(c?.p99)],
    ['玩家 RTT 中位数', ms(c?.rtt)],
    ['采样跨度', m?.interval ? (m.interval / 1000).toFixed(1) + ' 秒' : '—'],
    ['最近查询', time(data.now)],
  ]) {
    const dt = document.createElement('dt'),
      dd = document.createElement('dd');
    dt.textContent = k;
    dd.textContent = v;
    details.append(dt, dd);
  }
  el('Note').textContent = failed
    ? '暂时无法获取监控数据，请稍后刷新。'
    : !c
      ? '近 90 秒未收到有效心跳。历史曲线仅供回看。'
      : !m
        ? '已连接游戏服，等待资源数据。'
        : '整机 CPU、内存占用或事件循环忙碌率达到 85% 时提示压力偏高，达到 95% 时提示压力高。' +
          (m.estimated ? '内存可用量含可回收缓存。' : '内存按空闲量计算，缓存可能导致占用偏高。');
}

export function monitorPanel(request: <T>(route: string) => Promise<T>) {
  const chart = trend();
  let busy = false;
  return async () => {
    if (busy) return;
    busy = true;
    try {
      const data = await request<MonitorReport>('monitor');
      render(data);
      chart(data);
    } catch {
      const empty = { now: Date.now(), current: null, received: null, history: [] };
      render(empty, true);
      chart(empty);
    } finally {
      busy = false;
    }
  };
}
