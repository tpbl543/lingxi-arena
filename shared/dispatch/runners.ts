import { distance, type Fighter, type Point, closest } from '../battle.ts';
import { floor, local, offices, offset, pos, rules as R } from './map.ts';
import { carried, type Dispatch } from './match.ts';

export type Plan = { target: Point; gate: number; until: number; job: string };

function strategy(b: Dispatch, f: Fighter) {
  const { parcels, players } = b.post,
    s = players[f.id],
    q = b.bomb;
  const wing = Math.floor(f.id / 2),
    home = f.team * 3,
    enemy = 3 - home;
  const held = carried(b, f);
  const ally = f.team === q.team;
  const goal = offices[enemy + ((b.post.initial + b.round + wing) % 3)];
  if (held) return { target: held.real ? offices[enemy + ((b.post.initial + b.round) % 3)] : goal, job: 'carry' };
  if (q.site >= 0) return { target: q, job: ally ? 'cover' : 'rescue' };
  // Enemy parcels expose only their planar coordinates. Split the search between positions and layers.
  const signals = parcels.filter((p) => p.team !== f.team);
  const signal = signals[(b.round + wing) % signals.length];
  const foe = signal && { x: local(signal) + floor(f) * offset, y: signal.y };
  if (q.transit && ally) return { target: q, job: 'escort' };
  if (ally && q.owner == null) return { target: q, job: 'get' };
  if (ally && q.owner !== null) {
    if (wing === 1 && b.round % 4 === 2 && !s.used && b.time > s.fakeAt) b.fake(f);
    if (wing === 2 && b.size > 3)
      return { target: offices[enemy + ((b.post.initial + b.round) % 3)], job: 'advance' };
    return { target: q, job: 'escort' };
  }
  if (foe && distance(foe, f) < 450) return { target: foe, job: 'search' };
  if (wing === 1 && b.time - b.roundStart < 6)
    return { target: offices[home + ((b.post.initial + b.round) % 3)], job: 'guard' };
  return { target: foe ?? goal, job: 'search' };
}
export function runCourier(b: Dispatch, f: Fighter) {
  const { pairs, players } = b.post,
    s = players[f.id],
    q = b.bomb;
  const { target, job } = strategy(b, f);
  const layer = floor(f),
    wing = Math.floor(f.id / 2);
  if (f.stun) {
    f.interact = false;
    return;
  }
  if (!s.plan || s.plan.job !== job || s.plan.until < b.time || distance(target, s.plan.target) > 360) {
    const direct = distance(f, target);
    let cost = floor(target) !== layer ? Infinity : direct,
      gate = -1;
    for (let i = 0; i < pairs.length; i++) {
      const enter = distance(f, pairs[i][layer]);
      if (floor(target) !== layer) {
        const d = enter + distance(target, pairs[i][1 - layer]);
        if (d < cost) {
          cost = d;
          gate = i;
        }
      } else if (!layer && direct > 1350) {
        for (let j = 0; j < pairs.length; j++)
          if (i !== j) {
            const d = enter + distance(pairs[i][1], pairs[j][1]) + distance(pairs[j][0], target);
            if (d + (wing === 1 ? -120 : 240) < cost) {
              cost = d;
              gate = i;
            }
          }
      }
    }
    s.plan = { gate, target: pos(target), job, until: b.time + 0.8 };
  }
  const plan = s.plan;
  const task = b.bombAction(f);
  s.refuse = !!(
    task &&
    q.site >= 0 &&
    b.post.seconds > 0 &&
    (b.post.fuse < 5.3 || f.team === b.attacking || (b.round + f.id) % 3 === 0)
  );
  if (task) {
    f.interact = true;
    f.mx = f.my = 0;
    f.sprint = f.shooting = false;
    if (s.latch) {
      f.interact = false;
      if (!carried(b, f)?.real) b.dropBomb(f);
    }
    return;
  }
  f.interact = false;
  if (carried(b, f)?.real === false && q.site >= 0) b.dropBomb(f);
  if (job === 'escort' && q.transit && distance(f, q) < 85 && wing === 1 && b.post.seconds > 8 && !carried(b, f))
    s.manual = true;
  const next = plan.gate >= 0 ? pairs[plan.gate][layer] : target;
  if (plan.gate >= 0 && distance(f, next) < R.gate) {
    if (b.time >= s.gateAt) {
      b.cross(f, plan.gate);
      s.plan = undefined;
    }
    f.mx = f.my = 0;
    return;
  }
  const threat = closest(f, b.targets(f), 330);
  if (threat && b.clearLine(f, threat) && !f.windup) {
    b.botAttack(f, threat);
    if (!['carry', 'get', 'rescue'].includes(job) && distance(f, threat) < 225 && b.post.seconds > 9) return;
  }
  if (!['carry', 'get', 'rescue', 'search'].includes(job) && distance(f, next) < 108 && plan.gate < 0) {
    f.mx = f.my = 0;
    return;
  }
  const step = b.waypoint(f, next);
  const d = Math.max(1, distance(step, f));
  f.mx = (step.x - f.x) / d;
  f.my = (step.y - f.y) / d;
  f.sprint = b.strategy > 0 && f.energy > 66 && distance(f, next) > 420;
}
