import { distance, type Fighter, type Point, closest } from '../battle.ts';
import { melee } from '../ballistics.ts';
import { inCombatView } from '../combat-movement.ts';
import { focusTarget, objectiveTier, screenTarget } from '../objective-ai.ts';
import { floor, local, offices, offset, pos, rules as R } from './map.ts';
import { navigable } from './path.ts';
import { carried, type Dispatch } from './match.ts';
import { courierRoutes, sightings, type Job } from './routes.ts';
import { relayUnderFire, relief, screenPoint, useUtility } from './support.ts';

type Routes = ReturnType<typeof courierRoutes>;
export type Plan = { target: Point; gate: number; exit?: number; job: Job; until: number };
type Intent = { target: Point; job: Job };

// A handler keeps the interaction until interrupted. A human already working always takes priority.
function handler(b: Dispatch, team: number) {
  const q = b.bomb;
  const available = b.fighters.filter(
    (v) => v.team === team && !v.dead && !v.stun && !v.windup && !v.interrupted && distance(v, q) <= R.office,
  );
  const busy =
    available.find((v) => v.human && (v.action || (v.interact && v.mx ** 2 + v.my ** 2 <= 0.12 ** 2))) ??
    available.find((v) => v.action > 0);
  if (busy) return busy;
  return available
    .filter((v) => !v.human)
    .sort((v, w) => Number(!!w.gear[13]) - Number(!!v.gear[13]) || w.hp - v.hp || v.id - w.id)[0];
}
function chooseSite(b: Dispatch, f: Fighter, real: boolean, routes: Routes, reports: Fighter[]) {
  const tier = objectiveTier(b),
    seat = b.post.players[f.id];
  const sites = offices.filter((o) => o.team !== f.team);
  const short = b.post.seconds < 11;
  const varied = Math.floor(seat.fakeAt * 17) % sites.length;
  const threats = tier >= 3 ? reports : [];
  let best = sites[0],
    cost = Infinity;
  for (const [i, site] of sites.entries()) {
    const route = routes(site, 'carry');
    let value = route.cost;
    if (!short) {
      if (tier >= 1 && i === varied) value -= tier === 1 ? 280 : 680;
      if (!real && b.bomb.team === f.team && b.post.players[b.bomb.owner ?? -1]?.plan?.target.y === site.y)
        value += 1100;
      for (const v of threats) if (distance(v, site) < 880) value += real ? (tier === 4 ? 1000 : 510) : -400;
      if (seat.plan?.job === 'carry' && seat.plan.target.y === site.y) value -= 340;
    }
    if (value < cost) {
      cost = value;
      best = site;
    }
  }
  return best;
}
function freeRunners(b: Dispatch, team: number) {
  return b.fighters.filter((v) => v.team === team && !v.dead && !v.human && !v.stun && !carried(b, v));
}

function strategy(b: Dispatch, f: Fighter, routes: Routes, reports: Fighter[]): Intent {
  const { parcels, players } = b.post,
    s = players[f.id],
    q = b.bomb,
    tier = objectiveTier(b);
  const wing = f.id >> 1,
    held = carried(b, f);
  if (q.site >= 0) {
    const worker = handler(b, f.team) ?? (tier >= 2 && closest(q, freeRunners(b, f.team)));
    if (q.team === f.team || (worker && worker !== f))
      return { target: tier >= 2 ? screenPoint(b, f, q, reports) : q, job: 'cover' };
    return { target: q, job: 'rescue' };
  }
  if (held) return { target: chooseSite(b, f, held.real, routes, reports), job: 'carry' };
  if (q.team === f.team) {
    if (q.transit) return { target: q, job: 'escort' };
    const mates = freeRunners(b, f.team);
    if (q.owner === null) {
      const runner = closest(q, mates.filter((v) => q.blocked !== v.id || b.time >= q.release));
      if (tier >= 2 && runner && runner !== f)
        return { target: screenPoint(b, f, q, reports), job: 'escort' };
      return { target: q, job: 'get' };
    }
    const carrier = b.fighters[q.owner];
    const escort = closest(carrier, mates);
    if (tier >= 2 && f !== escort) {
      const aid = relief(b, f, mates.filter((v) => v !== escort), reports);
      if (aid) return { target: aid, job: 'escort' };
    }
    if (
      tier >= 2 &&
      !s.used &&
      b.time >= s.fakeAt &&
      b.post.seconds > 16 &&
      !parcels.some((p) => !p.real && p.team === f.team) &&
      (tier >= 3 || b.round % 2 === 0) &&
      f !== escort &&
      !reports.some((v) => distance(v, f) < 330)
    ) {
      if (b.fake(f)) return { target: chooseSite(b, f, false, routes, reports), job: 'carry' };
    }
    if (tier >= 3 && escort !== f) {
      const plan = players[carrier.id].plan;
      if (carrier.human) {
        // Project a short distance along the courier's movement, using the ground map for both floors.
        const ahead = { x: local(carrier) + carrier.mx * 180, y: carrier.y + carrier.my * 180 };
        const site = closest(ahead, offices.filter((o) => o.team !== f.team))!;
        if (closest(site, mates.filter((v) => v !== escort)) === f) return { target: site, job: 'ambush' };
      } else if (plan?.job === 'carry' && wing % 2 === 0) return { target: plan.target, job: 'ambush' };
    }
    return { target: tier >= 2 ? screenPoint(b, f, carrier, reports) : q, job: 'escort' };
  }
  // Never use enemy identity, floor, or insertion order for routing. One scout checks below.
  const home = offices.filter((o) => o.team === f.team);
  const urgency = (p: Point) => distance(p, closest(p, home)!);
  const signals = parcels
    .filter((p) => p.team !== f.team)
    .map((p) => ({ x: local(p), y: p.y }))
    .sort((a, z) => (tier >= 2 && urgency(a) - urgency(z)) || a.x - z.x || a.y - z.y);
  const near = closest(f, home)!;
  if (!signals.length) return { target: near, job: 'guard' };
  const age = b.time - b.roundStart;
  // Keep a pursuer on the most urgent signal even if the previous runner was eliminated.
  const free = freeRunners(b, f.team);
  const urgent = tier >= 2 && urgency(signals[0]) < 620;
  const pursuer = urgent
    ? closest(signals[0], free)
    : free.find((v) => (v.id >> 1) !== 1 && (v.id >> 1) !== 2) ?? free[0];
  const extras = free.filter((v) => v !== pursuer);
  const index = tier >= 2 ? (f === pursuer ? 0 : 1 + extras.indexOf(f)) : wing + b.round;
  const signal = signals[index % signals.length];
  const guard = closest(signal, home)!;
  if (tier >= 2 && !urgent) {
    const aid = relief(b, f, extras, reports);
    if (aid) return { target: aid, job: 'guard' };
  }
  if (tier >= 2 && wing === 1 && f !== pursuer && age < 10 && distance(signal, guard) > 620)
    return { target: guard, job: 'guard' };
  const scout = tier >= 1 && wing === 2 && f !== pursuer && age > (tier >= 3 ? 5 : 8) && b.post.seconds > 10;
  const layer = scout && distance(signal, guard) > 480 ? 1 : 0;
  const target = { x: signal.x + layer * offset, y: signal.y };
  if (tier === 4 && !scout && f !== pursuer && distance(signal, guard) < 740 && distance(f, guard) < 450)
    return { target: guard, job: 'ambush' };
  if (tier >= 3 && floor(f) === layer) {
    const suspect = closest(target, reports, 32);
    if (suspect && distance(f, suspect) < 520) return { target: b.intercept(f, suspect), job: 'search' };
  }
  return { target: navigable(target) ?? near, job: 'search' };
}

export function runCourier(b: Dispatch, f: Fighter) {
  const { pairs, players } = b.post,
    s = players[f.id],
    q = b.bomb,
    tier = objectiveTier(b);
  // A human's last ability key applies to that frame only, including at an AI takeover.
  s.skip = false;
  if (f.stun) {
    f.interact = false;
    return;
  }
  const own = q.team === f.team;
  const held = carried(b, f);
  if (
    held && !held.real &&
    (q.site >= 0 || (own ? q.transit || (q.owner === null && distance(f, q) < R.pass) : tier >= 2))
  ) {
    b.dropBomb(f);
  }
  const task = b.bombAction(f);
  const processing = task && task.name !== '投递';
  const handle = processing && handler(b, f.team) === f;
  if (handle || (!processing && task && q.site < 0)) {
    if (!f.action) {
      const defuse = f.gear[13] ? 2 : R.defuse;
      const underFire = tier >= 3 && b.targets(f).some((v) => distance(v, f) < 360 && b.clearLine(v, f));
      s.refuse =
        !!handle &&
        b.post.seconds > R.refuse &&
        (b.post.fuse < defuse + 0.25 ||
          f.team === b.attacking ||
          (tier >= 3 && underFire && defuse > R.refuse && b.post.seconds > 6));
    }
    f.interact = !s.latch;
    f.mx = f.my = 0;
    f.sprint = f.shooting = false;
    if (s.latch && !carried(b, f)?.real) b.dropBomb(f);
    return;
  }
  f.interact = false;
  s.refuse = false;
  const layer = floor(f);
  if (
    !s.plan ||
    s.plan.until <= b.time ||
    (s.plan.job === 'carry' && !carried(b, f)) ||
    (!!carried(b, f) && s.plan.job !== 'carry' && q.site < 0) ||
    (q.site >= 0) !== (s.plan.job === 'rescue' || s.plan.job === 'cover') ||
    (!own && (s.plan.job === 'get' || s.plan.job === 'escort')) ||
    (own && s.plan.job === 'search') ||
    (own && s.plan.job === 'get' && q.owner !== null)
  ) {
    const reports = tier ? sightings(b, f) : [];
    if (tier >= 2) {
      relayUnderFire(b, f, reports);
      useUtility(b, f, reports);
    }
    const routes = courierRoutes(b, f, reports);
    const { target, job } = strategy(b, f, routes, reports);
    const { gate, exit } = routes(target, job);
    s.plan = { gate, exit, target: pos(target), job, until: b.time + [0.85, 0.63, 0.43, 0.29, 0.18][tier] };
  }
  const { target, job, gate } = s.plan;
  const next = gate >= 0 ? pairs[gate][layer] : target;
  // Use the interaction key on a nearby signal. The ordinary pickup checks decide whether
  // a parcel is actually on this floor, unclaimed, unobstructed and outside its drop lock.
  if (tier >= 2 && q.site < 0 && !carried(b, f)) {
    if (own && q.owner === null && distance(f, q) < R.use - 6 && b.clearLine(f, q)) {
      s.manual = !q.transit || (b.post.seconds > 9 &&
        b.targets(f).some((v) => inCombatView(b, f, v) && distance(v, q) < 390 && b.clearLine(v, q)));
    } else if (!own && job === 'search' && gate < 0) {
      s.manual = b.post.parcels.some((p) => p.team !== f.team &&
        (local(p) - local(f)) ** 2 + (p.y - f.y) ** 2 < (R.use - 6) ** 2);
    }
  }
  if (gate >= 0 && distance(f, next) < R.gate) {
    if (b.time >= s.gateAt) {
      const exit = s.plan.exit;
      b.cross(f, gate);
      if (floor(f) !== layer) {
        s.plan = exit === undefined ? undefined : { target, job, gate: exit, until: b.time + 0.6 };
      }
    }
    f.mx = f.my = 0;
    return;
  }
  const threat = focusTarget(b, f, next, (v) => b.priorityCarrier(f, v));
  if (threat && !f.windup) {
    b.botAttack(f, melee(f.p) ? threat : b.intercept(f, threat));
    if (!['carry', 'get', 'rescue', 'search'].includes(job) && gate < 0 && screenTarget(b, f, threat, target))
      return;
  }
  const radius = job === 'escort' || job === 'cover'
    ? (tier >= 2 ? 45 : job === 'escort' ? 105 : 125)
    : job === 'search' ? 35 : job === 'guard' || job === 'ambush' ? 75 : 10;
  if (gate < 0 && distance(f, target) < radius && b.clearLine(f, target)) {
    f.mx = f.my = 0;
    f.sprint = false;
    return;
  }
  const step = b.waypoint(f, next);
  const d = Math.max(1, distance(step, f));
  f.mx = (step.x - f.x) / d;
  f.my = (step.y - f.y) / d;
  f.sprint = tier >= 1 && f.energy > [100, 85, 65, 45, 36][tier] && distance(f, next) > 300;
}
