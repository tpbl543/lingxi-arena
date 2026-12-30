import { distance, type Fighter, type Point, closest } from '../battle.ts';
import { focusTarget, objectiveTier, screenTarget } from '../objective-ai.ts';
import { floor, local, offices, offset, pos, rules as R } from './map.ts';
import { navigable } from './path.ts';
import { carried, type Dispatch } from './match.ts';
import { courierRoutes, type Job } from './routes.ts';

type Routes = ReturnType<typeof courierRoutes>;
export type Plan = { target: Point; gate: number; exit?: number; job: Job; until: number };
type Intent = { target: Point; job: Job };

// A handler keeps the interaction until interrupted. A human already working always takes priority.
function handler(b: Dispatch, team: number) {
  const q = b.bomb;
  const available = b.fighters.filter(
    (v) => v.team === team && !v.dead && !v.stun && !v.windup && !v.interrupted && distance(v, q) <= R.office,
  );
  const busy = available.find((v) => v.human && (v.interact || v.action)) ?? available.find((v) => v.action > 0);
  if (busy) return busy;
  return available
    .filter((v) => !v.human)
    .sort((v, w) => Number(!!w.gear[13]) - Number(!!v.gear[13]) || w.hp - v.hp || v.id - w.id)[0];
}
function chooseSite(b: Dispatch, f: Fighter, real: boolean, routes: Routes) {
  const tier = objectiveTier(b),
    seat = b.post.players[f.id];
  const sites = offices.filter((o) => o.team !== f.team);
  const short = b.post.seconds < 11;
  const varied = Math.floor(seat.fakeAt * 17) % sites.length;
  const threats = tier >= 3 ? b.targets(f).filter((v) => distance(v, f) < 720 && b.clearLine(f, v)) : [];
  let best = sites[0],
    cost = Infinity;
  for (const [i, site] of sites.entries()) {
    const route = routes(site, 'carry');
    let value = route.cost;
    if (!short) {
      if (tier >= 1 && i === varied) value -= tier === 1 ? 280 : 680;
      if (!real && b.post.players[b.bomb.owner ?? -1]?.plan?.target.y === site.y) value += 1100;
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

function strategy(b: Dispatch, f: Fighter, routes: Routes): Intent {
  const { parcels, players } = b.post,
    s = players[f.id],
    q = b.bomb,
    tier = objectiveTier(b);
  const wing = f.id >> 1,
    held = carried(b, f);
  if (q.site >= 0) {
    if (q.team === f.team) return { target: q, job: 'cover' };
    const worker = handler(b, f.team);
    if (worker && worker !== f) return { target: q, job: 'cover' };
    return { target: q, job: 'rescue' };
  }
  if (held) return { target: chooseSite(b, f, held.real, routes), job: 'carry' };
  if (q.team === f.team) {
    if (q.transit) return { target: q, job: 'escort' };
    if (q.owner === null) return { target: q, job: 'get' };
    const carrier = b.fighters[q.owner];
    const mates = freeRunners(b, f.team);
    const escort = closest(carrier, mates);
    if (
      tier >= 2 &&
      !s.used &&
      b.time >= s.fakeAt &&
      b.post.seconds > 16 &&
      !parcels.some((p) => !p.real && p.team === f.team) &&
      (tier >= 3 || b.round % 2 === 0) &&
      f !== escort &&
      !b.targets(f).some((v) => distance(v, f) < 330)
    ) {
      if (b.fake(f)) return { target: chooseSite(b, f, false, routes), job: 'carry' };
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
    return { target: q, job: 'escort' };
  }
  // Never use enemy identity, floor, or insertion order for routing. One scout checks below.
  const signals = parcels
    .filter((p) => p.team !== f.team)
    .map((p) => ({ x: local(p), y: p.y }))
    .sort((a, z) => a.x - z.x || a.y - z.y);
  const signal = signals[(wing + b.round) % signals.length];
  const home = offices.filter((o) => o.team === f.team);
  const near = closest(f, home)!;
  if (!signal) return { target: near, job: 'guard' };
  const age = b.time - b.roundStart;
  const guard = closest(signal, home)!;
  // Reserve a ground pursuer before assigning the sentry and tunnel scout.
  const free = freeRunners(b, f.team);
  const pursuer = free.find((v) => (v.id >> 1) !== 1 && (v.id >> 1) !== 2) ?? free[0];
  if (tier >= 2 && wing === 1 && f !== pursuer && age < 10 && distance(signal, guard) > 620)
    return { target: guard, job: 'guard' };
  const scout = tier >= 1 && wing === 2 && f !== pursuer && age > (tier >= 3 ? 5 : 8) && b.post.seconds > 10;
  const layer = scout && distance(signal, guard) > 480 ? 1 : 0;
  const target = { x: signal.x + layer * offset, y: signal.y };
  if (tier === 4 && !scout && wing === 0 && distance(signal, guard) < 740 && distance(f, guard) < 450)
    return { target: guard, job: 'ambush' };
  return { target: navigable(target) ?? near, job: 'search' };
}

export function runCourier(b: Dispatch, f: Fighter) {
  const { pairs, players } = b.post,
    s = players[f.id],
    q = b.bomb,
    tier = objectiveTier(b);
  if (f.stun) {
    f.interact = false;
    return;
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
  const held = carried(b, f);
  if (
    held &&
    !held.real &&
    (q.site >= 0 || q.transit || (q.team === f.team && q.owner === null && distance(f, q) < 240))
  ) {
    b.dropBomb(f);
  }
  if (
    q.transit &&
    q.team === f.team &&
    distance(f, q) < 85 &&
    tier >= 3 &&
    b.post.seconds > 9 &&
    !carried(b, f) &&
    b.targets(f).some((v) => distance(v, q) < 390 && b.clearLine(v, q))
  )
    s.manual = true;
  const layer = floor(f);
  if (
    !s.plan ||
    s.plan.until <= b.time ||
    (s.plan.job === 'carry' && !carried(b, f)) ||
    (!!carried(b, f) && s.plan.job !== 'carry' && q.site < 0) ||
    (q.site >= 0 && !['rescue', 'cover'].includes(s.plan.job))
  ) {
    const routes = courierRoutes(b, f);
    const { target, job } = strategy(b, f, routes);
    const { gate, exit } = routes(target, job);
    s.plan = { gate, exit, target: pos(target), job, until: b.time + [0.85, 0.63, 0.43, 0.29, 0.18][tier] };
  }
  const { target, job, gate } = s.plan;
  const next = gate >= 0 ? pairs[gate][layer] : target;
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
  const threat = focusTarget(b, f, next, (v) => b.carriesObjective(v.owner ?? v.id));
  if (threat && !f.windup) {
    b.botAttack(f, threat);
    if (!['carry', 'get', 'rescue'].includes(job) && gate < 0 && screenTarget(b, f, threat, target)) return;
  }
  const radius =
    job === 'escort'
      ? 105
      : job === 'cover'
        ? 125
        : job === 'search'
          ? 35
          : job === 'guard' || job === 'ambush'
            ? 75
            : 10;
  if (gate < 0 && distance(f, target) < radius) {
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
