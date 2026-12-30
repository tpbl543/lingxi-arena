import { Battle, bombRules, distance, type Point, type Fighter, type Entity } from '../battle.ts';
import type { Input } from '../input.ts';
import { floor, offset, gates, offices, pos, presets, rules as R, starts, terrain } from './map.ts';
import { path } from './path.ts';
import { runCourier, type Plan } from './runners.ts';

// Local shortcuts are normalized to the same events as confirmed room inputs.
export interface DispatchInput extends Partial<Input> {
  fake?: boolean;
  refuse?: boolean;
  use?: boolean;
  pass?: boolean;
}
export type Parcel = Point & {
  real: boolean;
  owner: number | null;
  team: number;
  site: number;
  label: string;
  transit: boolean;
  // While returning, trail is the remaining route, back is the completed leg for a second refusal.
  trail: Point[];
  back: Point[];
  wait: number;
  blocked: number;
  release: number;
};
function parcel(p: Point, team: number, real = true): Parcel {
  return {
    ...pos(p),
    team,
    real,
    owner: null,
    site: -1,
    label: '',
    transit: false,
    trail: [pos(p)],
    back: [],
    wait: 0,
    blocked: -1,
    release: 0,
  };
}
export const stationAt = (p: Point) => offices.findIndex((x) => distance(x, p) <= R.office);
export const carried = (b: Dispatch, f: Fighter) => b.post.parcels.find((p) => p.owner === f.id);
type Seat = {
  used: boolean;
  gateAt: number;
  protectedUntil: number;
  refuse: boolean;
  latch: boolean;
  act: string;
  mark: Point;
  fakeAt: number;
  plan?: Plan;
  manual: boolean;
  skip: boolean;
  rewarded: boolean;
};
export type State = {
  parcels: Parcel[];
  players: Seat[];
  pairs: Point[][];
  initial: number;
  fuse: number;
  seconds: number;
};
export class Dispatch extends Battle {
  declare post: State;
  declare bomb: Entity & Parcel;
  override initTeams(openingCarrier?: number) {
    const old = this.post;
    super.initTeams(openingCarrier);
    this.storyEnabled = false;
    this.radius = 20000;
    this.delivery.done = true;
    this.stations = [];
    this.camps = [];
    this.items = [];
    this.brush = [];
    this.blocks = terrain();
    this.sites = offices;
    const table = presets[this.size === 3 ? 0 : 1];
    let pick = Math.floor(this.rng.next() * table.length);
    if (old && old.pairs.every((g, i) => distance(g[1], gates(table[pick])[i][1]) === 0))
      pick = (pick + 1) % table.length;
    const initial = 3 * this.attacking + Math.floor(this.rng.next() * 3);
    this.bomb = parcel(offices[initial], this.attacking);
    const players = this.fighters.map((f, i) => {
      const s = starts[f.team];
      Object.assign(f, {
        x: s.x,
        y: s.y + (Math.floor(i / 2) - (this.size - 1) / 2) * 82,
        angle: f.team ? Math.PI : 0,
      });
      this.free(f);
      return {
        used: old?.players[i].used ?? false,
        gateAt: 0,
        protectedUntil: 0,
        refuse: false,
        latch: false,
        act: '',
        mark: pos(f),
        fakeAt: this.time + 3 + this.rng.next('bot') * 8,
        manual: false,
        skip: false,
        rewarded: false,
      };
    });
    this.post = {
      parcels: [this.bomb],
      players,
      pairs: gates(table[pick]),
      initial,
      fuse: 0,
      seconds: this.timer,
    };
  }
  override get overtime() {
    return false;
  }
  override endRound(team: number, reason: string) {
    super.endRound(team, reason);
    if (this.score[team] >= bombRules.wins) {
      this.pauseRound = 0;
      this.winner = team;
      this.rank = team === this.me.team ? 1 : 2;
    }
  }
  override tickStory() {}
  override visible(v: Entity, f: Fighter) {
    return floor(v) === floor(f) && super.visible(v, f);
  }
  override waypoint(f: Fighter, goal: Point) {
    if (floor(f) !== floor(goal)) return f;
    if (this.clearLine(f, goal, 17)) return goal;
    if (f.route && f.route.until > this.time && distance(f, f.route) > 14 && distance(goal, f.route.goal) < 140)
      return f.route;
    const points = path(f, goal);
    let next = points.find((p) => distance(p, f) > 16) ?? goal;
    for (let i = points.length - 1; i >= 0; i--)
      if (this.clearLine(f, points[i], 18)) {
        next = points[i];
        break;
      }
    f.route = { ...pos(next), goal: pos(goal), until: this.time + 0.3 };
    return next;
  }
  override carriesObjective(id: number) {
    return this.post.parcels.some((p) => p.owner === id);
  }
  override teamAI(f: Fighter) {
    runCourier(this, f);
  }
  private endProtection(f: Fighter) {
    const s = this.post?.players[f.id];
    if (s?.protectedUntil > this.time) {
      f.ghost = 0;
      s.protectedUntil = 0;
    }
  }
  override fire(f: Fighter, a: number) {
    this.endProtection(f);
    return super.fire(f, a);
  }
  override cast(f: Fighter, i: number, aim: Entity, released: number | null = null) {
    this.endProtection(f);
    return super.cast(f, i, aim, released);
  }
  override throwItem(f: Fighter, i: number, aim: Point) {
    this.endProtection(f);
    return super.throwItem(f, i, aim);
  }
  override control(f: Fighter, input: DispatchInput, dt = 1 / 60) {
    const s = this.post.players[f.id];
    const keys = input.keys ?? [];
    const refuse =
      !!input.refuse || (!!input.interact && (keys.includes('postRefuse') || (s.refuse && f.interact)));
    s.refuse = refuse;
    s.manual = !!input.use || keys.includes('postUse') || (!refuse && !!input.interact && !f.interact);
    s.skip = !!input.keys?.some((k) => 'qert123 '.includes(k));
    // Aim points travel in floor-local coordinates so the existing signed input fields remain valid.
    if (floor(f)) {
      const lift = (p: Point | null) => (p && p.x < offset * 0.75 ? { x: p.x + offset, y: p.y } : p);
      const casts = Object.fromEntries(
        Object.entries(input.casts ?? {}).map(([k, p]) => [k, k === 'strike' ? p : lift(p)]),
      );
      input = { ...input, aim: lift(input.aim ?? null), casts };
    }
    super.control(f, { ...input, interact: !!(input.interact || refuse) }, dt);
    if (input.fake || keys.includes('postFake')) this.fake(f);
    if ((input.pass || keys.includes('postPass')) && !this.pauseRound && !f.dead && !f.stun && !f.windup) {
      const mate = this.relay(f);
      if (!mate) return;
      const [from, to] = carried(this, f) ? [f, mate] : [mate, f];
      const q = carried(this, from)!;
      this.dropBomb(from);
      this.pickup(to, q);
      if (from === this.me) this.hint('已交给 ' + to.name);
    }
  }
  relay(f: Fighter) {
    const held = carried(this, f);
    return this.fighters
      .filter(
        (v) =>
          v !== f &&
          v.team === f.team &&
          !v.dead &&
          !v.action &&
          !v.stun &&
          (held ? !carried(this, v) : !v.human && carried(this, v)) &&
          distance(v, f) <= R.pass &&
          this.clearLine(f, v, 5),
      )
      .sort((a, b) => distance(a, f) - distance(b, f))[0];
  }
  fake(f: Fighter) {
    const s = this.post.players[f.id];
    if (this.pauseRound || !this.post.seconds || f.dead || f.stun || s.used || carried(this, f)) return false;
    s.used = true;
    this.post.parcels.push({ ...parcel(f, f.team, false), owner: f.id });
    if (f === this.me) this.hint('假件已生成 · 本场次数已用完');
    return true;
  }
  override dropBomb(f: Fighter) {
    const q = carried(this, f);
    if (!q) return false;
    this.record(q, f);
    q.owner = null;
    q.blocked = f.id;
    q.release = this.time + 1.4;
    f.action = 0;
    return true;
  }
  door(f: Fighter) {
    return this.post.pairs.findIndex((pair) => distance(f, pair[floor(f)]) <= R.gate);
  }
  cross(f: Fighter, i: number) {
    const s = this.post.players[f.id];
    if (f.dead || f.stun || f.windup || s.gateAt > this.time || i < 0 || i !== this.door(f)) return;
    const exit = this.post.pairs[i][1 - floor(f)];
    const q = carried(this, f);
    if (q) this.record(q, this.post.pairs[i][floor(f)]);
    Object.assign(f, pos(exit), {
      action: 0,
      kx: 0,
      ky: 0,
      history: [],
      route: null,
      ghost: Math.max(f.ghost, R.protection),
    });
    this.free(f);
    if (q) this.record(q, f);
    s.gateAt = this.time + R.cooldown;
    s.protectedUntil = this.time + R.protection;
    this.ring(f, '#a8f8ff', 95);
    if (f === this.me) this.play('pick');
  }
  private record(q: Parcel, p: Point) {
    const last = q.trail.at(-1)!;
    const shift = floor(last) !== floor(p);
    if (q.real && (shift || distance(last, p) >= 9)) {
      if (!shift && distance(last, p) > 38 && !this.clearLine(last, p, 5)) {
        q.trail.push(...path(last, p));
      } else q.trail.push(pos(p));
    }
    Object.assign(q, pos(p));
  }
  pickup(f: Fighter, q: Parcel) {
    const s = this.post.players[f.id];
    if (f.dead || carried(this, f) || q.owner !== null || q.site >= 0) return;
    const moving = q.transit;
    if (q.team !== f.team || moving) {
      q.trail = moving && q.team === f.team ? [...q.back, pos(q)] : [pos(q)];
      q.back = [];
      q.team = f.team;
    }
    q.owner = f.id;
    q.transit = false;
    q.wait = 0;
    q.blocked = -1;
    this.record(q, f);
    s.plan = undefined;
    if (f === this.me) {
      this.play('pick');
      this.hint(q.real ? (moving ? '已接住退件' : '拿到真件') : '拿到假件 · 可模拟投递', 1.6);
    }
  }
  available(f: Fighter, manual = false) {
    if (f.dead || carried(this, f)) return [];
    return this.post.parcels
      .filter(
        (q) =>
          q.site < 0 &&
          q.owner === null &&
          (q.transit ? manual || q.team !== f.team : q.blocked !== f.id || this.time >= q.release) &&
          distance(q, f) <= (manual ? R.use : q.transit ? R.intercept : R.pickup) &&
          this.clearLine(f, q),
      )
      .sort((a, b) => distance(f, a) - distance(f, b));
  }
  override bombAction(f: Fighter) {
    if (!f || f.dead || this.pauseRound || f.owner != null || !this.post) return null;
    const q = this.bomb;
    if (q.site >= 0 && offices[q.site].team === f.team && distance(f, q) <= R.office) {
      return this.post.players[f.id].refuse && this.post.seconds > 0
        ? { name: '拒收', duration: R.refuse }
        : { name: '拆除', duration: f.gear[13] ? 2 : R.defuse };
    }
    const held = carried(this, f);
    if (held && this.post.seconds > 0) {
      const site = stationAt(f);
      if (site >= 0 && offices[site].team !== f.team) return { name: '投递', duration: R.post, site };
    }
    return null;
  }
  private arm(site: number, seconds: number) {
    const q = this.bomb,
      office = offices[site];
    Object.assign(q, pos(office), {
      site,
      label: office.label,
      owner: null,
      transit: false,
      team: 1 - office.team,
    });
    this.post.fuse = seconds;
    this.ring(office, '#ff7964', R.office);
    this.play('start');
    this.hint(office.label + ' 站收到真件 · ' + seconds + ' 秒后爆炸');
  }
  private resolve(f: Fighter, action: string, site?: number) {
    const s = this.post.players[f.id],
      q = this.bomb;
    if (action === '投递' && !carried(this, f)?.real) {
      if (f === this.me) this.hint('佯投完成 · 仍持有假件', 1);
      return;
    }
    if (action === '拆除') {
      // Disarming transfers possession. Only the normal clock and elimination rules can end play here.
      q.site = -1;
      q.label = '';
      this.post.fuse = 0;
      this.dropBomb(f);
      this.pickup(f, q);
      this.hint('引爆已解除 · 真件由拆除者携带');
      return;
    }
    if (!s.rewarded) {
      f.objectives += 2;
      this.reward(f, 280, 55);
      s.rewarded = true;
    }
    if (site !== undefined) {
      this.record(q, f);
      q.trail.push(pos(f));
      this.arm(site, R.fuse);
      return;
    }
    q.site = -1;
    this.post.fuse = 0;
    if (action === '拒收') {
      q.team = f.team;
      q.transit = true;
      q.back = [pos(q)];
      q.wait = 0;
      this.hint('拒收成功 · 快递正原路返回');
      return;
    }
  }
  private returning(dt: number) {
    const q = this.bomb;
    let budget = dt * R.speed;
    while (q.trail.length) {
      const goal = q.trail.at(-1)!;
      if (floor(q) !== floor(goal)) {
        if (!q.wait) q.wait = R.transit;
        q.wait -= dt;
        if (q.wait > 1e-8) return;
        q.wait = 0;
      } else {
        const d = distance(q, goal);
        if (d > budget) {
          q.x += ((goal.x - q.x) * budget) / d;
          q.y += ((goal.y - q.y) * budget) / d;
          return;
        }
        budget -= d;
      }
      q.back.push(pos(goal));
      Object.assign(q, q.trail.pop()!);
    }
    const site = stationAt(q);
    if (site >= 0) {
      q.trail = q.back;
      q.back = [];
      this.arm(site, R.returnFuse);
    } else {
      q.transit = false;
      q.back = [];
      q.trail = [pos(q)];
      this.hint('退件落地 · 可重新拾取');
    }
  }
  private interact(f: Fighter, dt: number) {
    const s = this.post.players[f.id];
    const use = s.manual && !s.skip && !f.stun && !f.windup;
    s.manual = false;
    if (!f.interact) s.latch = false;
    if (use) {
      const choices = this.available(f, true);
      const q = choices[0];
      if (q) this.pickup(f, q);
      else if (f.human && this.door(f) >= 0) this.cross(f, this.door(f));
    }
    const task = this.bombAction(f);
    const id = task?.name ?? '';
    if (
      !task ||
      s.latch ||
      s.skip ||
      !f.interact ||
      f.stun ||
      f.interrupted ||
      f.windup ||
      Math.hypot(f.mx, f.my) > 0.12 ||
      Math.hypot(f.kx, f.ky) > 16
    ) {
      f.action = 0;
      s.act = '';
      return;
    }
    if (s.act !== id || distance(f, s.mark) > 12) {
      f.action = 0;
      s.act = id;
      s.mark = pos(f);
    }
    f.action += dt;
    if (f.action + 1e-8 < task.duration) return;
    f.action = 0;
    s.latch = true;
    this.resolve(f, id, task.site);
  }
  override tickBomb(dt: number) {
    const p = this.post,
      q = this.bomb,
      def = 1 - this.attacking;
    p.seconds = Math.max(0, p.seconds - dt);
    if (p.seconds < 1e-8) p.seconds = 0;
    if (q.site >= 0) {
      p.fuse = Math.max(0, p.fuse - dt);
      if (p.fuse <= 1e-8) return this.endRound(q.team, q.label + ' 站爆炸');
    }
    const live = this.fighters.filter((f) => !f.dead);
    if (q.transit) {
      if (live.length && !live.some((f) => f.team !== q.team)) return this.endRound(q.team, '拦截方全灭');
      this.returning(dt);
    }
    for (const f of live) {
      const item = carried(this, f);
      if (item) this.record(item, f);
      else if (!this.post.players[f.id].manual) {
        const packets = this.available(f);
        if (packets.length) this.pickup(f, packets[0]);
      }
      this.interact(f, dt);
      if (this.pauseRound || this.rank) return;
    }
    this.timer = q.site >= 0 ? p.fuse : p.seconds;
    if (q.transit) return;
    if (q.site >= 0) {
      if (!live.some((f) => f.team !== q.team)) this.endRound(q.team, '收件方全灭');
      return;
    }
    if (!live.length) return this.endRound(def, '双方全灭 · 防守成功');
    if (!p.seconds) return this.endRound(def, '超时 · 防守成功');
    for (const side of [0, 1]) if (!live.some((f) => f.team === side)) return this.endRound(1 - side, '对方全灭');
  }
}
