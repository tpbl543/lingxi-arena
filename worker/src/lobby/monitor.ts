import type { SyncKvStorage } from '@cloudflare/workers-types';
import type { GameHeartbeat } from '../../../shared/cloud';
import { historyMs, memoryPercent, type MonitorReport, type ResourcePoint } from '../../../shared/monitor';

const step = 30000;
const slots = historyMs / step;

// Keep bounded samples separate from expiring room leases. The history contains
// no room metadata and is read only when an administrator opens the monitor.
export class ResourceHistory {
  private bucket = -1;
  constructor(private kv: Pick<SyncKvStorage, 'put' | 'list'>, private prefix = 'monitor:') {}

  record(beat: GameHeartbeat, at: number) {
    const m = beat.resources;
    const bucket = Math.floor(at / step);
    if (!m || bucket === this.bucket) return;
    const point: ResourcePoint = {
      at,
      cpu: m.cpu,
      loop: m.loop,
      memory: Math.round(memoryPercent(m) * 10) / 10,
    };
    this.kv.put(this.prefix + (bucket % slots), point);
    this.bucket = bucket;
  }

  report(home: GameHeartbeat | undefined, received: number | null, now: number): MonitorReport {
    const history = [...this.kv.list<ResourcePoint>({ prefix: this.prefix })]
      .map(([, point]) => point)
      .filter((p) => p.at > now - historyMs && p.at <= now)
      .sort((a, b) => a.at - b.at);
    const current = home
      ? {
          resources: home.resources,
          uptime: home.uptime,
          rooms: home.rooms.length,
          seats: home.rooms.reduce((sum, r) => sum + r.online, 0),
          p95: home.traffic?.p95 ?? null,
          p99: home.traffic?.p99 ?? null,
          rtt: home.traffic?.rtt ?? null,
        }
      : null;
    return { now, received, history, current };
  }
}
