import type { GameHeartbeat, TrafficTotals } from '../../../shared/cloud';
import type { Database } from './db';

export const hour = 3600000;
export const zero = () => ({ up: 0, down: 0, rx: 0, tx: 0 });
function add(total: TrafficTotals, delta: TrafficTotals) {
  total.up += delta.up;
  total.down += delta.down;
  total.rx += delta.rx;
  total.tx += delta.tx;
}

const sums = 'sum(up) up, sum(down) down, sum(rx) rx, sum(tx) tx';
type Named = TrafficTotals & { name: string };
type Match = TrafficTotals & { room: string; mode: string; firstHour: number; ended: number | null };

// Group on the first word only. "WS RTC 协商" travels through the WS tunnel.
const source = `WITH samples AS (
  SELECT *, kind GLOB 'RTC *' AS rtc FROM network_hour
  WHERE server=? AND hour BETWEEN ? AND ? AND (kind GLOB 'WS *' OR kind GLOB 'RTC *')
)`;
function report(current: number) {
  return {
    today: zero(),
    total: zero(),
    hours: Array.from({ length: 24 }, (_, i) => ({ hour: current + i - 23, ...zero() })),
    kinds: [] as Named[],
    modes: [] as Named[],
    rooms: [] as (Match & { status: string | null })[],
  };
}
export async function trafficReport(db: Database, now: number, rooms: GameHeartbeat['rooms'], server: number) {
  const current = Math.floor(now / hour);
  const day = Math.floor((current + 8) / 24) * 24 - 8;
  const date = new Date(now + 8 * hour);
  const month = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / hour - 8;
  const paths = [report(current), report(current)];
  const buckets = await db.many<TrafficTotals & { hour: number; rtc: number }>(
    source + ` SELECT rtc, hour, ${sums} FROM samples GROUP BY rtc, hour`,
    server,
    current - 23,
    current,
  );
  for (const row of buckets) {
    const path = paths[row.rtc];
    add(path.hours[row.hour - current + 23], row);
    if (row.hour >= day) add(path.today, row);
  }
  async function monthly(key: 'kinds' | 'modes', group: 'kind' | 'mode') {
    const filter = key === 'kinds' ? '' : "WHERE room<>''";
    const rows = await db.many<Named & { rtc: number }>(
      source + ` SELECT rtc, ${group} AS name, ${sums} FROM samples ${filter}
        GROUP BY rtc, name ORDER BY sum(up+down) DESC, name`,
      server,
      month,
      current,
    );
    for (const { rtc, ...row } of rows) paths[rtc][key].push(row);
  }
  await monthly('kinds', 'kind');
  await monthly('modes', 'mode');
  // Limit each transport before looking up history. Older anonymous buckets only
  // have a first observation hour and must never be linked by time or room code.
  const matches = await db.many<Match & { rtc: number }>(
    source + `, ranked AS (
      SELECT rtc, room, mode, min(hour) firstHour, ${sums},
        row_number() OVER (PARTITION BY rtc ORDER BY sum(up+down) DESC, mode, room) AS place
      FROM samples WHERE room<>'' GROUP BY rtc, mode, room
    )
    SELECT r.rtc, r.room, r.mode, r.firstHour, r.up, r.down, r.rx, r.tx, h.ended
    FROM ranked r LEFT JOIN game_history h ON h.uuid=r.room AND h.mode=r.mode
    WHERE r.place <= 50 ORDER BY r.rtc, r.place`,
    server,
    month,
    current,
  );
  const active = new Map(rooms.map((r) => [r.matchId, r]));
  for (const { rtc, ...row } of matches) {
    const room = active.get(row.room);
    const status = row.ended === null && room?.mode === row.mode ? room.status : null;
    paths[rtc].rooms.push({ ...row, status });
  }
  for (const path of paths) for (const row of path.kinds) add(path.total, row);
  return {
    ...paths[0],
    rtc: paths[1],
    budget: (await db.one<{ mb: number }>('SELECT mb FROM network_budget WHERE id=?',server))?.mb ?? 1000,
  };
}
