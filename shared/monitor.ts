// Private home-server telemetry. Bytes for memory, milliseconds for durations.
// CPU and event-loop percentages need two readings, unlike point-in-time memory.
export type Resources = {
  cores: number;
  cpu: number | null;
  processCpu: number | null;
  loop: number | null;
  stall: number | null;
  interval: number;
  total: number;
  available: number;
  estimated: boolean;
  rss: number;
  heap: number;
  heapLimit: number;
};

export type ResourcePoint = Pick<Resources, 'cpu' | 'loop'> & { at: number; memory: number };
export type MonitorReport = {
  now: number;
  received: number | null;
  history: ResourcePoint[];
  current: null | {
    resources?: Resources;
    uptime: number;
    rooms: number;
    seats: number;
    p95: number | null;
    p99: number | null;
    rtt: number | null;
  };
};

export const historyMs = 30 * 60000;
export const memoryPercent = (m: Resources) => 100 * (1 - m.available / m.total);

export function validResources(m: Resources) {
  const nonnegative = (n: number) => Number.isFinite(n) && n >= 0;
  const percent = (n: number | null) => n === null || (nonnegative(n) && n <= 100);
  return (
    !!m &&
    Number.isSafeInteger(m.cores) &&
    m.cores >= 0 &&
    percent(m.cpu) &&
    percent(m.loop) &&
    (m.processCpu === null || nonnegative(m.processCpu)) &&
    (m.stall === null || nonnegative(m.stall)) &&
    [m.interval, m.total, m.available, m.rss, m.heap, m.heapLimit].every(nonnegative) &&
    m.total > 0 &&
    m.available <= m.total &&
    m.heapLimit > 0 &&
    typeof m.estimated === 'boolean'
  );
}
