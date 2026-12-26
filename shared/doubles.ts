import { summonHealth } from './traits.ts';
import * as sim from './simulation/math.ts';
import { type Battle, type Fighter, type Point, angle, closest, distance, offset, timers, touchRect } from './battle.ts';

import { basicRange } from './powers.ts';

export const UDON = 23;
export const reach = 450;
export const tint = '#32e1bd';
export type Double = Fighter & {
  owner: number;
  expires: number;
  style: 'flank' | 'bait' | 'decoy';
  feint: '' | '安放' | '拆除' | '取件' | '验货';
  heading: number;
  fireAt: number;
};

export function copies(b: Battle, f: Fighter) {
  return b.doubles.filter(v => !v.dead && v.owner === f.id);
}

export function exchange(b: Battle, f: Fighter, aim: Point) {
  return closest(aim, copies(b, f).filter(v => distance(f, v) <= reach));
}

export function shatter(b: Battle, v: Double) {
  if (v.dead) return;
  v.dead = true;
  for (const bot of b.fighters) bot.observed?.delete(v.id);
  b.effect('shards', v, tint, 58, 0.42);
  b.doubles = b.doubles.filter(x => x !== v);
}

export function dismiss(b: Battle, f: Fighter) {
  for (const v of copies(b, f)) shatter(b, v);
}

// Only combat and drawing see doubles. Their negative IDs can never be player slots.
function spawn(b: Battle, f: Fighter, at: Point, a: number, hp: number, seconds: number,
               style: Double['style'], side: number) {
  hp = summonHealth(f, hp);
  const v: Double = {
    skin: f.skin,
    ...b.newSummon(f, at), id: --b.summonId, owner: f.id, team: f.team, name: f.name,
    color: f.color, profile: f.profile, level: f.level, hp, max: hp, style, direction: side,
    angle: a, heading: a, expires: b.time + seconds, fireAt: b.time + 0.32,
    think: 0, feint: '', action: 0,
  };
  b.doubles.push(v);
  return v;
}

function spread(b: Battle, center: Point, dir: number, others: Point[]) {
  for (let i = 0; i < 36; i++) {
    const p = offset(center, dir + (i ? b.rng.next() * Math.PI * 2 : 0), 70 + b.rng.next() * 60);
    b.free(p);
    if (distance(center, p) <= 130 && !others.some(o => distance(p, o) < 52) &&
        !b.blocks.some(w => touchRect(p, w, 17)) && b.clearLine(center, p, 16)) return p;
  }
  return { ...center };
}

export function split(b: Battle, f: Fighter, i: number, aim: Point) {
  const a = angle(f, aim);
  const origin = { x: f.x, y: f.y };
  if (i === 0) {
    const side = b.rng.next() < 0.5 ? -1 : 1;
    const v = spawn(b, f, origin, a, 35, 5, side > 0 ? 'bait' : 'flank', side);
    b.lunge(v, a, 72, 0, tint, 0, false);
  } else if (i === 1) {
    const v = exchange(b, f, aim);
    if (v) {
      f.x = v.x;
      f.y = v.y;
      Object.assign(v, origin);
      f.ghost = Math.max(f.ghost, 0.25);
      f.swapSpeed = v.swapSpeed = 1.5;
      f.route = v.route = null;
      b.effect('line', origin, tint, 9, 0.18, { to: { x: f.x, y: f.y } });
    } else {
      spawn(b, f, origin, a, 35, 1.5, 'decoy', 1);
      b.lunge(f, a, 120, 0, tint, 0, false);
    }
  } else {
    dismiss(b, f);
    const spots: Point[] = [], start = b.rng.next() * Math.PI * 2;
    for (let j = 0; j < 3; j++) spots.push(spread(b, origin, start + j * Math.PI * 2 / 3, spots));
    Object.assign(f, spots.splice(Math.floor(b.rng.next() * 3), 1)[0]);
    f.route = null;
    for (const [j, p] of spots.entries()) {
      const v = spawn(b, f, p, angle(p, aim), 45, 6, 'flank', j ? 1 : -1);
      // 无人可追且准星靠近原点时，向外散开，不让三个头像挤在一起。
      if (distance(origin, aim) < 140 && !b.targets(v).some(o => distance(v, o) < 720))
        v.heading = angle(origin, p);
    }
    b.ring(origin, tint, 130);
  }
  for (const v of [f, ...copies(b, f)]) {
    b.ring(v, tint, 48);
    v.angle = angle(v, aim);
    if (i !== 0) {
      for (const bot of b.fighters) {
        if (bot.focus === v.id) bot.focus = undefined;
        bot.observed?.delete(v.id);
      }
    }
  }
}

function act(b: Battle, v: Double, f: Fighter): Double['feint'] {
  if (v.style === 'decoy' || v.stun || v.interrupted) return '';
  if (b.mode === 'bomb') {
    if (b.bomb.site >= 0 && f.team !== b.attacking && distance(v, b.bomb) <= 88) return '拆除';
    if (b.bomb.site < 0 && f.team === b.attacking && b.sites.some(p => distance(v, p) <= 108)) return '安放';
  }
  return stationPose(b, v);
}

// 只用位置和公开站点判定动作，不读取任何人的持件身份、验货或任务进度。
export function stationPose(b: Battle, v: Fighter): Double['feint'] {
  const c = b.caseFile;
  if (c?.pack && c.pack.owner == null && distance(v, c.pack) <= 105) return '取件';
  if (c && distance(v, c.meeting) <= 160) return '验货';
  return '';
}

function plan(b: Battle, v: Double, f: Fighter) {
  v.think = 0.14;
  const spy = b.caseFile;
  const enemy = closest(v, b.targets(v).filter(t => !spy ||
    ((f.combatUntil ?? 0) > b.time && f.combatTarget === (t.owner ?? t.id))), 720);
  const cover = f.hp <= f.max * 0.35 && enemy;
  const cargo = b.freight?.parcels.find(q => q.owner === f.id);
  let goal = offset(v, v.heading, 180);
  if (enemy) {
    const dir = angle(enemy, f);
    const retreat = v.style === 'bait' && v.lastHurt != null;
    if (cover) goal = offset(f, angle(f, enemy), Math.min(distance(f, enemy) * 0.5, 80));
    else if (cargo || retreat) goal = offset(v, angle(enemy, v) + v.direction * 0.4, 240);
    else if (v.style === 'bait') goal = offset(enemy, angle(enemy, v), 65);
    else goal = offset(enemy, dir + v.direction * 1.85, 156);
    const predicted = b.intercept(v, enemy);
    v.angle = angle(v, predicted) + (b.rng.next('bot') - 0.5) * b.ai.error / 170;
    if (v.fireAt <= b.time + 1e-8 && distance(v, enemy) <= basicRange(v.p) && b.clearLine(v, enemy)) {
      b.shoot(v, v.angle, 10);
      v.attack = 0.3;
      v.fireAt = b.time + 0.6;
    }
  }
  if (spy && !enemy) {
    const station = spy.pack.owner == null ? spy.pack : spy.meeting;
    if (distance(v, station) < 480) goal = station;
  }
  const next = (!cover && b.evade(v, goal)) || b.waypoint(v, goal);
  const dir = angle(v, next);
  const move = distance(v, goal) > 10 ? 1 : 0;
  v.mx = sim.cos(dir) * move;
  v.my = sim.sin(dir) * move;
  if (!enemy) v.angle = dir;
}

export function tickDoubles(b: Battle, dt: number) {
  for (const v of b.doubles) {
    const f = b.fighters[v.owner];
    if (f.dead || b.time + 1e-8 >= v.expires) {
      shatter(b, v);
      continue;
    }
    for (const k of timers) v[k] = Math.max(0, v[k] - dt);
    v.level = f.level;
    v.windup = f.windup && !v.stun ? { ...f.windup } : null;
    v.feint = act(b, v, f);
    v.action = v.feint ? v.action + dt : 0;
    if (v.style === 'decoy' || v.feint || v.stun || v.windup) {
      v.mx = v.my = v.think = 0;
    } else if ((v.think -= dt) <= 0 || (v.fireAt <= b.time + 1e-8 && v.fireAt > b.time - dt - 1e-8)) plan(b, v, f);
    b.walk(v, dt);
  }
}

// Only transmit visible combat state. Neither the steering plan nor spy targets leave the simulation.
export function doubleView(v: Double) {
  const { id, owner, x, y, vx, vy, angle, hp, max, attack, flash, root, stun, slow, action, feint, swapSpeed } = v;
  return { id, owner, x, y, vx, vy, angle, hp, max, attack, flash, root, stun, slow, action, feint, swapSpeed };
}
export type DoubleView = ReturnType<typeof doubleView>;

export function readDoubles(b: Battle, rows: DoubleView[], moving: boolean) {
  if (!Array.isArray(rows) || rows.length > 2 * b.fighters.length) throw Error('Invalid doubles');
  const ids = new Set<number>(), counts = new Map<number, number>();
  b.doubles = rows.map(row => {
    const f = b.fighters[row.owner];
    const count = (counts.get(row.owner) ?? 0) + 1;
    if (!f || !Number.isInteger(row.owner) || !Number.isSafeInteger(row.id) || row.id >= 0 ||
        ids.has(row.id) || count > 2 || !['', '安放', '拆除', '取件', '验货'].includes(row.feint) ||
        ![35, 45].some(hp => summonHealth(f, hp) === row.max) || row.hp < 0 || row.hp > row.max ||
        ![row.hp, row.x, row.y, row.vx, row.vy, row.angle, row.attack, row.flash, row.root, row.stun,
          row.slow, row.action, row.swapSpeed].every(Number.isFinite)) throw Error('Invalid double');
    counts.set(row.owner, count);
    ids.add(row.id);
    const last = b.doubles.find(o => o.id === row.id);
    const from = moving && last && distance(last, row) < 100 ? { x: last.x, y: last.y } : null;
    return {
      ...b.newSummon(f, {x: row.x, y: row.y}), ...row, skin: f.skin, level: f.level, team: f.team, profile: f.profile,
      color: f.color, name: f.name, windup: f.windup, style: 'decoy', expires: 0, heading: 0, fireAt: 0,
      from, to: { x: row.x, y: row.y },
    };
  });
}
