import type { Battle, Entity, Fighter, Point } from './battle.ts';
import { UDON } from './doubles.ts';
import { CENTER, WORLD } from './maps.ts';

export const factions = ['快递员', '盗贼', '灰色超市'];
export const routeNames = ['北线', '南线'];
export const services = [
  ['快递保险', '极速配送', '安全路线'],
  ['清除追踪', '地下通道', '黑市武装'],
];
export const rules = {
  goal: 5,
  samples: 3,
  seconds: 720,
  revive: 12,
  steal: 1,
  reach: 155,
  scan: 3,
  truckHP: 2400,
  escape: 30,
  tradeRadius: 280,
  refresh: 11,
  protect: 2,
  rush: 1.4,
};
// 队伍由席位决定，首席可选，交换两席的阵营仍保留 4/4/2。阵营向全场公开。
const seats = [0, 1, 2, 0, 1, 2, 0, 1, 0, 1];
export function freightSide(slot: number, first = 0) {
  return seats[slot === 0 ? first : slot === first ? 0 : slot];
}
type Parcel = Point & {
  lane: number;
  serial: number;
  from: Point;
  to: Point;
  owner: number | null;
  stolen: boolean;
  sampled: boolean;
  ready: number;
  lock: number;
  insured: boolean;
  safeUntil: number;
  nextPing: number;
  hiddenUntil: number;
  lastPing: Point | null;
  dropped: number;
};
type Driver = {
  job: string;
  burst: number;
  radar: number;
  rush: number;
  pass: number;
  stall: number;
  sales: number;
  thefts: number;
  runs: number;
  attempts: number;
  scans: number;
};
export type Freight = {
  parcels: Parcel[];
  market: Point;
  garage: Point;
  truck: (Entity & { hp: number; max: number; until: number }) | null;
  people: Driver[];
  notice: string;
  until: number;
  launches: number;
  extra: boolean;
};
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const pos = (f: Point) => ({ x: f.x, y: f.y });
function closest<T extends Point>(f: Point, items: T[]) {
  let found: T | undefined,
    best = Infinity;
  for (const x of items) {
    const d = dist(f, x);
    if (d < best) {
      found = x;
      best = d;
    }
  }
  return found;
}
export function route(lane: number, map: number) {
  if (map === 8) {
    const y = lane ? WORLD - 680 : 680;
    return { from: { x: 470, y }, to: { x: WORLD - 470, y: lane ? WORLD - 680 : 680 } };
  }
  const dy = lane ? 1 : -1;
  return {
    from: { x: 580, y: CENTER.y + dy * (820 + (map % 3) * 105) },
    to: { x: WORLD - 425, y: CENTER.y + dy * (880 - (map % 3) * 95) },
  };
}
export function marketAt(map: number) {
  return map === 8 ? { x: 3260, y: CENTER.y } : market;
}
export function garageAt(map: number) {
  return map === 8 ? { x: CENTER.x, y: 3430 } : garage;
}
function fresh(lane: number, map: number, serial: number, ready: number): Parcel {
  const path = route(lane, map);
  return {
    ...path,
    ...path.from,
    lane,
    serial,
    owner: null,
    stolen: false,
    sampled: false,
    ready,
    lock: 0,
    insured: false,
    safeUntil: 0,
    nextPing: 0,
    hiddenUntil: 0,
    lastPing: null,
    dropped: 0,
  };
}
function notify(b: Battle, text: string) {
  const s = b.freight!;
  s.notice = text;
  s.until = b.time + 2.8;
}
function laneOf(b: Battle, f: Fighter) {
  return b.fighters.filter((p) => p.team === f.team && p.id < f.id).length % 2;
}
export function spawnFreight(b: Battle, f: Fighter) {
  const lane = laneOf(b, f);
  const p = b.freight!.parcels[lane].from;
  f.x = f.team === 0 ? 310 : f.team === 1 ? 2160 : 1380;
  f.y = f.team === 2 ? CENTER.y + (lane ? 390 : -390) : p.y + (f.id < 5 ? -78 : 78);
}
export const market = { x: 2870, y: CENTER.y };
export const garage = { x: 1770, y: CENTER.y };
export function initFreight(b: Battle) {
  const s: Freight = {
    parcels: [fresh(0, b.map, 0, 0), fresh(1, b.map, 1, 0)],
    market: { ...marketAt(b.map) },
    garage: { ...garageAt(b.map) },
    truck: null,
    notice: '',
    until: 0,
    extra: false,
    launches: 0,
    people: b.fighters.map(() => ({
      job: '',
      burst: 0,
      radar: 0,
      rush: 0,
      pass: 0,
      stall: 0,
      sales: 0,
      thefts: 0,
      runs: 0,
      attempts: 0,
      scans: 0,
    })),
  };
  b.freight = s;
  b.score = [0, 0, 0];
  b.timer = rules.seconds;
  b.storyEnabled = false;
  b.delivery.done = true;
  b.camps = [];
  for (const f of b.fighters) spawnFreight(b, f);
  const clear = [s.market, s.garage, ...s.parcels.flatMap((q) => [q.from, q.to]), ...b.fighters];
  b.blocks = b.blocks.filter(
    (o) => !clear.some((p) => Math.abs(p.x - o.x) < o.w / 2 + 125 && Math.abs(p.y - o.y) < o.h / 2 + 125),
  );
  b.grid = null;
}
export function cargo(b: Battle, f: Fighter) {
  return b.freight!.parcels.find((q) => q.owner === f.id);
}
export function travelScale(b: Battle, f: Fighter) {
  const state = b.freight!.people[f.id];
  return (cargo(b, f) ? 0.9 : f.team === 1 ? 1.12 : 1) * (state.rush > b.time ? rules.rush : 1);
}
function assign(b: Battle, q: Parcel, f: Fighter) {
  Object.assign(q, pos(f), {
    owner: f.id,
    stolen: f.team === 1,
    lock: b.time + rules.protect,
    dropped: 0,
    nextPing: b.time + 8,
    lastPing: null,
    safeUntil: 0,
  });
}
export function dropFreight(b: Battle, f: Fighter) {
  const q = cargo(b, f);
  if (q) {
    Object.assign(q, pos(f), {
      owner: null,
      dropped: b.time,
      safeUntil: q.insured && !q.stolen ? b.time + 5 : 0,
      insured: false,
      lastPing: null,
    });
    notify(b, routeNames[q.lane] + '包裹掉落');
  }
  b.freight!.people[f.id].job = '';
}
type Job = { kind: '取件' | '追回' | '偷盗' | '送达' | '销赃' | '采样'; duration: number; q: Parcel };
export function job(b: Battle, f: Fighter): Job | null {
  if (f.dead || f.owner != null) return null;
  const s = b.freight!,
    held = cargo(b, f);
  const near = (p: Point, reach = 116) => dist(f, p) <= reach && b.clearLine(f, p);
  if (held) {
    if (!near(held.stolen ? s.market : held.to, 130)) return null;
    return { kind: held.stolen ? '销赃' : '送达', duration: 0.75, q: held };
  }
  for (const q of s.parcels) {
    if (q.ready > b.time) continue;
    if (q.owner == null) {
      if (!near(q)) continue;
      // 正在采样的掉件暂被封存。打断采样就能抢回包裹。
      if (
        f.team !== 2 &&
        q.dropped &&
        b.fighters.some((p) => p.team === 2 && p.action > 0 && s.people[p.id].job === q.serial + '/采样/null')
      )
        continue;
      if (f.team === 0) return { kind: q.stolen ? '追回' : '取件', duration: 0.42, q };
      if (q.safeUntil > b.time) continue;
      if (f.team === 1 && q.stolen) return { kind: '取件', duration: 0.55, q };
      if (f.team === 2 && b.time < rules.seconds + 60 && q.dropped && !q.sampled && !s.truck)
        return { kind: '采样', duration: rules.scan, q };
    } else if (f.team === 1 && !q.stolen && b.time >= q.lock && near(b.fighters[q.owner], rules.reach)) {
      const v = b.fighters[q.owner];
      const behind = (f.x - v.x) * Math.cos(v.angle) + (f.y - v.y) * Math.sin(v.angle) < -0.4 * dist(v, f);
      return { kind: '偷盗', duration: rules.steal * (behind ? 0.75 : 1), q };
    }
  }
  return null;
}
function sample(b: Battle, q: Parcel, clerk: Fighter) {
  const s = b.freight!;
  q.sampled = true;
  clerk.objectives++;
  b.reward(clerk, 140, 55);
  b.score[2]++;
  if (b.score[2] >= rules.samples) {
    s.truck = { ...s.garage, team: 2, r: 64, hp: rules.truckHP, max: rules.truckHP, until: b.time + rules.escape };
    s.launches++;
    notify(b, '运输车出现 · 超市保护，其他阵营可拦截');
  } else notify(b, '超市取得货样 · ' + b.score[2] + '/' + rules.samples);
}
export function vendor(b: Battle, f: Fighter) {
  const s = b.freight!,
    q = cargo(b, f);
  if (!q || q.sampled || s.truck || f.dead || b.time >= rules.seconds + 60) return;
  return closest(
    f,
    b.fighters.filter(
      (p) =>
        p.team === 2 &&
        !p.dead &&
        !p.stun &&
        dist(p, f) < (s.people[p.id].stall > b.time ? 480 : rules.tradeRadius) &&
        b.clearLine(p, f),
    ),
  );
}
function teammate(b: Battle, f: Fighter) {
  return closest(
    f,
    b.fighters.filter(
      (v) => v.team === 0 && !v.dead && v !== f && !cargo(b, v) && dist(v, f) < 270 && b.clearLine(f, v),
    ),
  );
}
export function threatened(b: Battle, f: Fighter) {
  return b.fighters.some(
    (o) => o.team === 1 && !o.dead && o.action > 0.32 && b.freight!.people[o.id].job.endsWith('/偷盗/' + f.id),
  );
}
// 失窃包裹仅在近处、侦察时或定时信号中可定位。AI 和雷达共用这条规则。
export function beacon(b: Battle, viewer: Fighter, q: Parcel): Point | null {
  if (
    !q.stolen ||
    q.owner == null ||
    viewer.team === 1 ||
    viewer.scan ||
    (dist(viewer, q) < 540 && b.visible(b.fighters[q.owner], viewer))
  )
    return q;
  return q.hiddenUntil > b.time ? null : q.lastPing;
}
export function freightKey(b: Battle, f: Fighter, key: string) {
  if (b.rank || f.dead || f.stun || f.windup) return;
  const s = b.freight!,
    a = s.people[f.id],
    t = b.time;
  if (key === '1' && t >= a.burst) {
    a.burst = t + 20;
    if (f.team === 1) f.invis = Math.max(f.invis, 3);
    else a.rush = t + 4;
  }
  if (key === '2' && t >= a.radar) {
    a.radar = t + 26;
    f.scan = Math.max(f.scan, 6);
  }
  if (key === 'g' && t >= a.pass) {
    if (f.team === 2) {
      a.stall = t + 9;
      a.pass = t + 22;
      return;
    }
    const q = cargo(b, f);
    if (!q || f.team !== 0) return;
    const receiver = teammate(b, f);
    if (!receiver) return;
    assign(b, q, receiver);
    a.pass = s.people[receiver.id].pass = t + 10;
    b.ring(receiver, '#6afaff', 45);
    return;
  }
  if (!['3', 'deal1', 'deal2'].includes(key)) return;
  const clerk = vendor(b, f);
  if (!clerk) return;
  const q = cargo(b, f)!;
  if (!f.team) {
    if (key === '3') q.insured = true;
    if (key === 'deal1') a.rush = t + 12;
    if (key === 'deal2') f.scan = Math.max(f.scan, 14);
  } else {
    if (key === '3') {
      q.hiddenUntil = t + 15;
      q.lastPing = null;
      f.invis = Math.max(f.invis, 3);
    }
    if (key === 'deal1') {
      const k = Math.min(0.6, 510 / Math.max(1, dist(f, s.market)));
      f.x += (s.market.x - f.x) * k;
      f.y += (s.market.y - f.y) * k;
      b.free(f);
    }
    if (key === 'deal2') f.red = Math.max(f.red, 12);
  }
  s.people[clerk.id].sales++;
  b.ring(f, '#d5a1ff', 62);
  sample(b, q, clerk);
}
function end(b: Battle, side: number, reason: string) {
  b.winner = side;
  b.reason = factions[side] + ' · ' + reason;
  for (const f of b.fighters) f.rank = f.team === side ? 1 : 2;
  b.rank = b.me.rank;
}
function interact(b: Battle, f: Fighter, dt: number) {
  const s = b.freight!,
    a = s.people[f.id];
  const task = f.interact && !f.stun && !f.windup && !f.interrupted && !f.ghost ? job(b, f) : null;
  if (!task) {
    a.job = '';
    f.action = 0;
    return;
  }
  const { kind, duration, q } = task;
  const token = [q.serial, kind, q.owner].join('/');
  if (a.job !== token) {
    if (kind === '偷盗') a.attempts++;
    a.job = token;
    f.action = 0;
  }
  if (kind === '偷盗' && f.attack) {
    f.action = 0;
    return;
  }
  if (kind === '采样' && (f.lastHurt ?? -1) > b.time - 0.22) {
    f.action = 0;
    return;
  }
  f.action += dt;
  if (f.action + 1e-8 < duration) return;
  f.action = 0;
  a.job = '';
  if (kind === '采样') {
    a.scans++;
    sample(b, q, f);
  } else if (kind === '送达' || kind === '销赃') {
    a.runs++;
    f.objectives += 2;
    for (const ally of b.fighters) if (ally.team === f.team) b.reward(ally, 120, 40);
    b.score[f.team]++;
    notify(b, routeNames[q.lane] + ' · ' + kind + '成功');
    s.parcels[q.lane] = fresh(q.lane, b.map, q.serial + 2, b.time + rules.refresh);
    if (s.extra || b.score[f.team] >= rules.goal) end(b, f.team, s.extra ? '加时率先得分' : kind + '达标');
  } else {
    if (kind === '偷盗') {
      a.thefts++;
      f.objectives++;
      b.reward(f, 70, 25);
      notify(b, routeNames[q.lane] + '被盗 · 拦截黑市');
    } else if (kind === '追回') {
      f.objectives++;
      b.reward(f, 65, 25);
    }
    assign(b, q, f);
    b.ring(f, f.team === 1 ? '#ff8192' : '#6acfff', 55);
  }
}
export function tickFreight(b: Battle, dt: number) {
  const s = b.freight!;
  b.timer = Math.max(0, rules.seconds - b.time);
  if (s.truck) {
    if (!s.truck.hp) {
      s.truck = null;
      b.score[2]--;
      notify(b, '运输车被摧毁 · 损失 1 份货样');
    } else if (b.time >= s.truck.until) return end(b, 2, '运输车撤离');
  }
  for (const f of b.fighters) {
    if (f.dead) {
      if ((f.respawn -= dt) <= 0) {
        b.revive(f);
        spawnFreight(b, f);
      }
    } else if (f.interact || f.action || s.people[f.id].job) interact(b, f, dt);
    if (b.rank) return;
  }
  for (const q of s.parcels) {
    if (q.owner != null) {
      const f = b.fighters[q.owner];
      Object.assign(q, pos(f));
      if (q.stolen && b.time >= q.nextPing && b.time >= q.hiddenUntil) {
        q.lastPing = pos(f);
        q.nextPing = b.time + 8;
      }
    } else if (q.dropped && b.time - q.dropped >= 28) {
      Object.assign(q, q.from, { dropped: 0, stolen: false, safeUntil: 0 });
    }
  }
  if (!b.timer && !s.truck) {
    const [c, t, g] = b.score;
    const progress = [c / rules.goal, t / rules.goal, g / (rules.samples + 1)];
    const best = Math.max(...progress);
    const side = progress.indexOf(best);
    if (!s.extra && side !== 2 && best > 0 && progress.lastIndexOf(best) === side) return end(b, side, '超时领先');
    s.extra = true;
    // 平分加赛期间，任何一方率先取得新的送达分即可打破僵局。
    if (b.time >= rules.seconds + 60) {
      const finalists = [0, 1].filter((i) => b.score[i] === Math.max(c, t));
      const points = finalists.map((i) =>
        b.fighters.filter((f) => f.team === i).reduce((n, f) => n + f.objectives, 0),
      );
      const tied = finalists.length > 1 && points[0] === points[1];
      const winner = tied ? Math.floor(Math.random() * 2) : finalists[points.indexOf(Math.max(...points))];
      end(b, winner, tied ? '加时仍同分，抽签决胜' : '加时按送件分、目标贡献决胜');
    }
  }
}
// 分线护送、截件、交易和回防都走玩家使用的交互与伤害判定。
export function freightBot(b: Battle, f: Fighter, dt: number) {
  f.think -= dt;
  if (f.think > 0) return;
  // 交互距离在一秒内即可穿过，所有难度都按 6 Hz 更新走位，难度影响预判、闪避与战斗。
  f.think = 0.16;
  const s = b.freight!,
    q = cargo(b, f);
  const home = laneOf(b, f),
    main = s.parcels[home],
    other = s.parcels[1 - home];
  const task = job(b, f);
  const defend =
    s.truck && !q && (f.team === 2 || f.id >= 5 || dist(s.truck, f) < 640 || s.truck.until - b.time < 9);
  const spare = f.id >= 5;
  const switchLane = main.ready > b.time + 4 && other.ready <= b.time && other.owner != null;
  const target =
    f.team === 2
      ? (main.sampled || main.ready > b.time) && !other.sampled
        ? other
        : main
      : spare && switchLane
        ? other
        : main;
  const owner = target.owner == null ? null : b.fighters[target.owner];
  if (owner && owner.team !== f.team && (target.stolen || dist(f, target) < 400)) freightKey(b, f, '2');
  let goal: Point = beacon(b, f, target) ?? s.market;
  if (q) goal = q.stolen ? s.market : q.to;
  else if (defend) goal = s.truck!;
  else if (f.team === 1 && target.owner == null && !target.stolen)
    goal = { x: target.from.x + 550, y: target.from.y };
  else if (f.team === 0 && target.stolen && owner && spare) goal = s.market;
  else if (owner && !target.stolen && f.team === 1 && spare && dist(f, owner) > rules.reach) {
    // 一人贴身，另一人沿配送路线包抄，避免两名盗贼同时在后面追。
    const ahead = { x: owner.x + owner.vx * 0.72 * b.ai.lead, y: owner.y + owner.vy * 0.72 * b.ai.lead };
    if (b.clearLine(owner, ahead, 25)) goal = ahead;
  } else if (owner && f.team === 0 && !target.stolen && dist(owner, target.to) > 400) {
    const escort = { x: owner.x + 115, y: owner.y + (target.lane ? -55 : 55) };
    if (b.clearLine(owner, escort, 25)) goal = escort;
  }
  if (!q && !defend && owner && f.team === 1 && !target.stolen && b.doubles.some(v => v.owner === owner.id)) {
    const carrier = closest(f, b.targets(f).filter(v => (v.owner ?? v.id) === owner.id && dist(f, v) < 540));
    if (carrier) goal = carrier;
  }
  if (!task && f.p === UDON && f.energy >= 40 && !f.cd[0]) {
    if (q && threatened(b, f)) b.cast(f, 0, goal);
    else if (!q && f.team === 1 && owner && dist(f, goal) < 420) b.cast(f, 0, goal);
  }
  if (task && !defend) goal = task.kind === '偷盗' ? b.fighters[task.q.owner!] : f;
  f.interact = !!task && !defend;
  const gap = dist(f, goal);
  if (f.team === 2 && !defend && gap < 490) freightKey(b, f, 'g');
  if (q && !q.sampled && !s.truck && f.considered !== q.serial && vendor(b, f)) {
    f.considered = q.serial;
    if (Math.random() < (b.score[2] === rules.samples - 1 ? 0.26 : 0.75))
      freightKey(b, f, Math.random() < 0.65 ? 'deal1' : '3');
  }
  if (q && f.team === 0 && gap > 160) {
    const danger = threatened(b, f);
    const next = (danger && f.energy < 44) || f.hp < f.max * 0.35 ? teammate(b, f) : null;
    if (next && next.hp > f.hp * 0.7 && dist(next, goal) < gap) freightKey(b, f, 'g');
    else if (gap > 350 || danger) freightKey(b, f, '1');
  }
  if (f.team === 1 && !q && gap < 380 && target.owner != null) freightKey(b, f, '1');
  const nearTruck = defend && f.team !== 2 && dist(f, s.truck!) < 390 && b.clearLine(f, s.truck!);
  const foe = closest(
    defend ? s.truck! : f,
    b
      .targets(f)
      .filter(
        (v) =>
          dist(f, v) < 440 &&
          b.clearLine(f, v) &&
          (defend ||
            (f.team === 2 ? !target.sampled && target.owner === (v.owner ?? v.id) : v.team !== 2 || v.lastHurt > b.time - 2)),
      ),
  );
  const aim = nearTruck ? s.truck : foe;
  if (aim && !f.interact && !(f.team === 1 && !q && !defend)) {
    f.aim = aim === foe ? pos(b.intercept(f, foe)) : pos(aim);
    f.angle = Math.atan2(f.aim.y - f.y, f.aim.x - f.x);
    if (b.time >= f.nextShot) {
      b.fire(f, f.angle);
      // 与思考周期解耦，避免新手和极限相差整轮射击。
      f.nextShot = b.time + (f.rapid ? 0.22 : 0.43) / (0.85 + 0.15 * b.ai.rate);
    }
    if (!q && f.nextSkill < b.time && f.energy > 24 && !f.windup) {
      b.cast(f, Math.floor(Math.random() * 3), f.aim);
      f.nextSkill = b.time + 2.6 / b.ai.rate;
    }
  }
  const stop = nearTruck ? (f.p === 21 ? 80 : 230) : defend ? 70 : f.team === 2 && !target.dropped ? 100 : 26;
  f.sprint = gap > 175 && f.energy > 20;
  if (gap < stop && b.clearLine(f, goal)) {
    f.mx = f.my = 0;
    return;
  }
  const point = (!f.interact && q && f.hp < 0.45 * f.max && b.evade(f, goal)) || b.waypoint(f, goal);
  const angle = Math.atan2(point.y - f.y, point.x - f.x);
  f.mx = Math.cos(angle) * 0.97;
  f.my = Math.sin(angle) * 0.97;
}

export function validFreight(s: Freight | undefined) {
  const point = (p: Point) => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
  return (
    !!s &&
    Array.isArray(s.parcels) &&
    s.parcels.length === 2 &&
    Array.isArray(s.people) &&
    s.people.length === 10 &&
    point(s.garage) &&
    point(s.market) &&
    s.parcels.every(
      (q, i) =>
        point(q) &&
        point(q.from) &&
        point(q.to) &&
        q.lane === i &&
        (q.owner === null || (Number.isInteger(q.owner) && q.owner >= 0 && q.owner < 10)) &&
        (!q.lastPing || point(q.lastPing)) &&
        Number.isFinite(q.ready),
    ) &&
    s.people.every((a) => a && typeof a.job === 'string' && Number.isFinite(a.rush) && Number.isFinite(a.radar)) &&
    (s.truck === null || (point(s.truck) && Number.isFinite(s.truck.hp) && Number.isFinite(s.truck.until)))
  );
}
