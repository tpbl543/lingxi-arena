import type { TrafficSource } from '../rooms/transport';
import type { GameHeartbeat, TrafficTotals as Totals } from '../../../shared/cloud';

type Traffic = NonNullable<GameHeartbeat['traffic']>;
type Bucket = Traffic['buckets'][number];
const hour = 3600000;
const zero = () => ({ up: 0, down: 0, rx: 0, tx: 0 });
function add(total: Totals, delta: Totals) {
  total.up += delta.up;
  total.down += delta.down;
  total.rx += delta.rx;
  total.tx += delta.tx;
}

function percentile(samples: number[], q: number) {
  const sorted = samples.slice().sort((a, b) => a - b);
  return sorted.length ? +sorted[Math.ceil(sorted.length * q) - 1].toFixed(3) : null;
}
export function meter() {
  const pending = new Map<string, Bucket>(),
    seconds = new Map<number, Traffic['recent']>();
  const frames: number[] = [],
    rtt: number[] = [];
  let cursor = 0,
    peak = 0;
  function count(kind: string, up: number, down: number, rx: number, tx: number, room?: TrafficSource) {
    const now = Date.now(),
      h = Math.floor(now / hour),
      s = Math.floor(now / 1000);
    // The server issues a new match ID for every round. Never meter by invitation code.
    const mode = room?.config.mode ?? '',
      id = room?.matchId ?? '',
      key = [h, kind, mode, id].join('/');
    const bucket = pending.get(key) ?? { hour: h, kind, mode, room: id, ...zero() };
    const delta = { up, down, rx, tx };
    add(bucket, delta);
    pending.set(key, bucket);
    const recent: Traffic['recent'] = seconds.get(s) ?? zero();
    if (kind.startsWith('RTC ')) add((recent.rtc ??= zero()), delta);
    else if (kind.startsWith('WS ')) add(recent, delta);
    seconds.set(s, recent);
  }
  function packet(kind: string, bytes: number, up: boolean, room?: TrafficSource) {
    if (up) count(kind, bytes, 0, 1, 0, room);
    else count(kind, 0, bytes, 0, 1, room);
  }
  function clear() {
    for (const s of seconds.keys()) if (s < Date.now() / 1000 - 15) seconds.delete(s);
    pending.clear();
  }
  function snapshot() {
    const now = Date.now();
    const second = Math.floor(now / 1000);
    const recent: Traffic['recent'] = zero();
    for (const [s, t] of seconds) {
      if (s < second - 10 || s >= second) continue;
      add(recent, t);
      if (t.rtc) add((recent.rtc ??= zero()), t.rtc);
    }
    return {
      recent,
      peak,
      p95: percentile(frames, 0.95),
      p99: percentile(frames, 0.99),
      rtt: percentile(rtt, 0.5),
    };
  }
  return {
    snapshot,
    packet,
    clear,
    pending,
    frame(ms: number) {
      frames[cursor++ % 4096] = ms;
    },
    pong(ms: number) {
      rtt.push(ms);
      if (rtt.length > 256) rtt.shift();
    },
    backlog(bytes: number) {
      peak = Math.max(peak, bytes);
    },
  };
}
