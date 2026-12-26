import { performance } from 'node:perf_hooks';
import { cpus, freemem, totalmem, type CpuInfo } from 'node:os';
import { readFile } from 'node:fs/promises';
import { getHeapStatistics } from 'node:v8';
import { validResources, type Resources } from '../../../shared/monitor';

export function cpuTimes(rows: Pick<CpuInfo, 'times'>[]) {
  let idle = 0,
    total = 0;
  for (const { times: t } of rows) {
    idle += t.idle;
    total += t.idle + t.sys + t.user + t.nice + t.irq;
  }
  return { cores: rows.length, total, idle };
}
const round = (n: number) => Math.round(n * 10) / 10;
type Times = ReturnType<typeof cpuTimes>;
export function cpuPercent(prev: Times, next: Times) {
  const elapsed = next.total - prev.total;
  const idle = next.idle - prev.idle;
  if (!next.cores || prev.cores !== next.cores || elapsed <= 0 || idle < 0 || idle > elapsed) return null;
  return round((100 * (elapsed - idle)) / elapsed);
}

export function memoryInfo(total: number, free: number, info: string) {
  const kb = /^MemAvailable:\s+(\d+)\s+kB/m.exec(info);
  const available = kb ? Number(kb[1]) * 1024 : NaN;
  // Linux free pages exclude reclaimable caches. Prefer the kernel's estimate.
  return Number.isFinite(available) && available <= total
    ? { total, available, estimated: true }
    : { total, available: Math.min(total, free), estimated: false };
}

function counters() {
  return {
    time: performance.now(),
    cpu: cpuTimes(cpus()),
    usage: process.cpuUsage(),
    loop: performance.eventLoopUtilization(),
  };
}

export function resourceMonitor() {
  let prev: ReturnType<typeof counters> | undefined;
  let lastTick = 0,
    stall = 0;
  return {
    tick(now: number, period: number) {
      if (lastTick) stall = Math.max(stall, now - lastTick - period);
      lastTick = now;
    },
    async sample(): Promise<Resources | undefined> {
      try {
        const info =
          process.platform === 'linux'
            ? await readFile('/proc/meminfo', { encoding: 'utf8', signal: AbortSignal.timeout(250) }).catch(
                () => '',
              )
            : '';
        const now = counters(),
          prevSample = prev;
        const elapsed = prevSample ? now.time - prevSample.time : 0;
        const usage = prevSample
          ? now.usage.user + now.usage.system - prevSample.usage.user - prevSample.usage.system
          : 0;
        const mem = process.memoryUsage();
        const value: Resources = {
          cores: now.cpu.cores,
          cpu: prevSample ? cpuPercent(prevSample.cpu, now.cpu) : null,
          processCpu: elapsed > 0 && usage >= 0 ? round(usage / (elapsed * 10)) : null,
          loop: prevSample
            ? round(100 * performance.eventLoopUtilization(now.loop, prevSample.loop).utilization)
            : null,
          stall: prevSample ? round(stall) : null,
          interval: Math.round(elapsed),
          ...memoryInfo(totalmem(), freemem(), info),
          rss: mem.rss,
          heap: mem.heapUsed,
          heapLimit: getHeapStatistics().heap_size_limit,
        };
        prev = now;
        stall = 0;
        return validResources(value) ? value : undefined;
      } catch {
        // Missing OS metrics must never suppress a lobby heartbeat.
        return undefined;
      }
    },
  };
}
