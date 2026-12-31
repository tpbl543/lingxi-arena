import type { D1Database, DurableObjectState } from '@cloudflare/workers-types';
import { inWindow, type Article } from '../../../shared/publications';
import { trackedRelease } from '../publications';
import { many } from '../profile/sql';

type Window = Pick<Article, 'from' | 'until'> & { version: string };
type Schedule = { windows: Window[]; active: string };

// Store just the public revision keys and boundaries. Hibernation, reconnects
// and timed changes need no D1 read or periodic wakeup.
export class PublicationSchedule {
  private state: Schedule;
  private serial = 0;
  private wakeAt = 0;
  constructor(private kv: DurableObjectState['storage']['kv']) {
    this.state = kv.get<Schedule>('noticeSchedule') ?? { windows: [], active: '' };
  }
  get active() {
    return this.state.active;
  }
  get nextWake() { return this.wakeAt; }
  private boundary(now: number) {
    let next = Infinity;
    for (const { from, until } of this.state.windows) {
      if (from && from > now) next = Math.min(next, from);
      if (until && until > now) next = Math.min(next, until);
    }
    return next;
  }
  async reload(db: D1Database) {
    const serial = ++this.serial;
    const windows = await many<Window>(db,
      `SELECT id || ':' || revision AS version, json_extract(content,'$.from') AS "from",
        json_extract(content,'$.until') AS "until" FROM publications p
        WHERE visible=1 AND ((kind='notice' AND json_extract(content,'$.priority') IN ('T0','T1'))
          OR (${trackedRelease}))
        ORDER BY kind,id`);
    if (serial === this.serial) this.state.windows = windows;
  }
  advance(now: number, save = false) {
    if (!save && now < this.wakeAt) return false;
    this.wakeAt = this.boundary(now);
    const windows = this.state.windows.filter(w => !w.until || w.until > now);
    const active = windows.filter(w => inWindow(w, now)).map(w => w.version).join(',');
    const changed = active !== this.active;
    if (save || changed || windows.length !== this.state.windows.length) {
      this.state = { windows, active };
      this.kv.put('noticeSchedule', this.state);
    }
    return changed;
  }
}
