import { distance, type Fighter, type Point } from '../battle.ts';
import { inCombatView } from '../combat-movement.ts';
import { objectiveTier } from '../objective-ai.ts';
import { basicRange } from '../powers.ts';
import { cos, sin } from '../simulation/math.ts';
import { floor, rules } from './map.ts';
import type { Dispatch } from './match.ts';
import { streetDistance } from './path.ts';

export type Job = 'carry' | 'get' | 'escort' | 'guard' | 'cover' | 'rescue' | 'search' | 'ambush';
const maxDetour = 1250;
type Route = { cost: number; gate: number; exit?: number };

// Only teammates with a clear view can report an enemy. Parcel signals never reveal a floor.
export function sightings(b: Dispatch, f: Fighter) {
  const eyes = b.fighters.filter((a) => !a.dead && a.team === f.team);
  return b
    .enemies(f)
    .filter((v) =>
      eyes.some(
        (a) =>
          inCombatView(b, a, v) &&
          b.visible(v, a) &&
          b.targetable(v, a) &&
          b.clearLine(a, v),
      ),
    );
}

// Score the exposed portion of a leg, including a defended portal at either end.
function exposure(a: Point, z: Point, v: Fighter) {
  if (floor(a) !== floor(v)) return 0;
  const dx = z.x - a.x,
    dy = z.y - a.y;
  const t = Math.max(0, Math.min(1, ((v.x - a.x) * dx + (v.y - a.y) * dy) / Math.max(1, dx * dx + dy * dy)));
  const d = distance(v, { x: a.x + t * dx, y: a.y + t * dy });
  return Math.max(0, 1 - d / (basicRange(v.p) + 130));
}

// Share observations between station selection and the route to that station for this decision only.
export function courierRoutes(b: Dispatch, f: Fighter, reports?: Fighter[]) {
  const tier = objectiveTier(b),
    l = floor(f),
    { pairs, players } = b.post;
  const seat = players[f.id],
    previous = seat.plan;
  const threats = reports ?? (tier ? sightings(b, f) : []);
  // Only use the static street graph to compare routes. Actual walking still checks temporary walls.
  const leg = tier >= 2 && b.blocks[0]?.postKind ? streetDistance : distance;
  const danger = (a: Point, z: Point) => threats.reduce((sum, v) => sum + exposure(a, z, v), 0);
  // Coming out next to a defender is riskier than approaching the same point on foot.
  const camp = (exit: Point) => danger(exit, exit);
  return (target: Point, job: Job): Route => {
    const cross = floor(target) !== l;
    const direct = cross ? Infinity : leg(f, target);
    const remaining = b.bomb.site >= 0 ? b.post.fuse : b.post.seconds;
    const urgent = remaining < (job === 'rescue' ? rules.defuse + 5 : 9);
    const weight = urgent ? 0 : (690 + tier * 140) * (job === 'carry' || f.hp < f.max * 0.5 ? 1.45 : 1);
    const same = previous?.job === job && distance(previous.target, target) < 420;
    let best: Route = { cost: cross ? Infinity : direct + weight * danger(f, target), gate: -1 };
    if (!cross && (!tier || l || seat.gateAt > b.time || direct < 540)) return best;
    const last = pairs.map(pair => leg(target, pair[floor(target)]));
    for (const [i, pair] of pairs.entries()) {
      const enter = pair[l],
        through = pair[1 - l];
      const start = leg(f, enter);
      const risk = danger(f, enter);
      if (cross) {
        // Keep the planned exit after descending, unless a new threat or deadline outweighs it.
        const keep = same && previous.gate === i && !urgent && camp(through) < 0.25;
        const cost =
          Math.max(start, tier >= 2 ? (seat.gateAt - b.time) * b.walkSpeed(f) : 0) +
          last[i] +
          weight * (risk + danger(through, target) + camp(through)) -
          (keep ? (l ? maxDetour : tier >= 2 ? 160 : 0) : 0);
        if (cost < best.cost) best = { cost, gate: i };
        continue;
      }
      for (const [j, [exit, below]] of pairs.entries()) {
        if (i === j) continue;
        const length = start + leg(through, below) + last[j] + 95;
        if (length > direct + (urgent ? 0 : maxDetour)) continue;
        let flank = 0;
        if (!urgent)
          for (const v of threats) {
            if (exposure(f, target, v) < 0.25 || distance(v, exit) < basicRange(v.p) + 85) continue;
            const dx = exit.x - v.x,
              dy = exit.y - v.y;
            // A rear exit must pass the blocker and land outside their reach.
            if (dx * (target.x - f.x) + dy * (target.y - f.y) > 0 && dx * cos(v.angle) + dy * sin(v.angle) < 0)
              flank = Math.max(flank, (job === 'ambush' || job === 'search' ? 460 : 230) + tier * 45);
          }
        const keep = same && previous.gate === i && previous.exit === j && !urgent;
        const cost =
          length +
          weight * (risk + danger(through, below) + danger(exit, target) + camp(through) + camp(exit)) -
          flank -
          (keep ? 180 : 0);
        if (cost < best.cost) best = { cost, gate: i, exit: j };
      }
    }
    return best;
  };
}
