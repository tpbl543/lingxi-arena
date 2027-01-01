import type { GameHeartbeat, TrafficTotals } from '../../../shared/cloud';
import type { HomeStatus } from '../../../shared/releases';

type Sample = { id: string; beat: GameHeartbeat };
function sum(a: TrafficTotals, b: TrafficTotals) {
  a.rx += b.rx;
  a.tx += b.tx;
  a.up += b.up;
  a.down += b.down;
}

// One physical server, one fleet heartbeat. Delta buckets and incident reports
// must be included only once, even when another generation changes its roster.
export function aggregate(active: Sample, others: Sample[], fresh: Set<string>, managed: HomeStatus) {
  const traffic = active.beat.traffic && structuredClone(active.beat.traffic);
  const result: GameHeartbeat = { ...active.beat, traffic, managed, rooms: [], incidents: [] };
  if (traffic) traffic.buckets = [];
  for (const { id, beat } of [active, ...others]) {
    result.rooms.push(...beat.rooms.map(r => ({ ...r, generation: id, rules: beat.rules })));
    if (fresh.has(id)) {
      result.incidents.push(...beat.incidents);
      if (traffic && beat.traffic) traffic.buckets.push(...beat.traffic.buckets);
    }
    if (id !== active.id && traffic && beat.traffic) {
      const from = beat.traffic;
      sum(traffic.recent, from.recent);
      if (from.recent.rtc)
        sum(traffic.recent.rtc ??= { up: 0, down: 0, rx: 0, tx: 0 }, from.recent.rtc);
      traffic.peak = Math.max(traffic.peak, from.peak);
    }
  }
  return result;
}
