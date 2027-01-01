import { angle, closest, distance, offset, type Fighter, type Point } from '../battle.ts';
import { fieldRisk, inCombatView } from '../combat-movement.ts';
import { canWalk } from '../navigation.ts';
import { basicRange } from '../powers.ts';
import { equipment } from '../tactics.ts';
import type { Dispatch } from './match.ts';

// Form a screen between the objective and a reported attacker. If a wall cuts off a flank,
// try the opposite side first, then fall back to the ally's actual position.
export function screenPoint(b: Dispatch, f: Fighter, anchor: Point, reports: Fighter[]) {
  const threat = closest(anchor, reports, 640);
  const heading = threat ? angle(anchor, threat) : f.team ? Math.PI : 0;
  const side = (f.id >> 1) % 2 ? -1 : 1;
  for (const turn of [side, -side, 0]) {
    const target = offset(anchor, heading + turn * 0.75, 96);
    if (canWalk(b, anchor, target) && !fieldRisk(b, f, target) && (!threat || b.clearLine(target, threat)))
      return target;
  }
  return anchor;
}

// Only an extra runner breaks formation to help. The closest free teammate responds.
export function relief(b: Dispatch, f: Fighter, extras: Fighter[], reports: Fighter[]) {
  if (!reports.length || !extras.includes(f)) return;
  const ally = b.fighters.find((v) =>
    v.team === f.team && !v.dead && (v.stun || v.hp < v.max * 0.4) &&
    reports.some((enemy) => distance(v, enemy) < basicRange(enemy.p) + 65 && b.clearLine(v, enemy)),
  );
  if (ally && closest(ally, extras.filter((v) => v !== ally), 650) === f)
    return screenPoint(b, f, ally, reports);
}

// A wounded courier can pass to a healthier bot using the same nearest-teammate, distance
// and visibility checks as the pass key. Never force an item into a human player's hands.
export function relayUnderFire(b: Dispatch, f: Fighter, reports: Fighter[]) {
  const q = b.bomb;
  if (q.team !== f.team || q.owner !== f.id || f.hp > f.max * 0.32 || f.windup || b.pauseRound) return;
  if (!reports.some((v) => distance(f, v) < basicRange(v.p) + 60 && b.clearLine(f, v))) return;
  const mate = b.relay(f);
  if (!mate || mate.human || mate.windup || mate.hp < mate.max * 0.65) return;
  if (b.dropBomb(f)) b.pickup(mate, q);
}

// Run on tactical decisions, never during a channel. The normal throw handles stock, range
// and cooldown. Avoid spending multiple grenades on the same effect before the first lands.
export function useUtility(b: Dispatch, f: Fighter, reports: Fighter[]) {
  if (f.action || f.windup || f.toss || f.ghost || b.time < f.nextUtility || !reports.length) return;
  if (!f.gear[4] && !f.gear[5] && !f.gear[6]) return;
  const toss = (index: number, point: Point) => {
    const radius = equipment[index].r!;
    if (!f.gear[index] || distance(f, point) > 520 || !b.clearLine(f, point)) return false;
    if (b.grenades.some((g) => g.i === index && inCombatView(b, f, g) &&
      b.fighters[g.owner].team === f.team && distance(g, point) < radius)) return false;
    if (index === 4 && b.clouds.some((z) => inCombatView(b, f, z) && distance(z, point) < z.r)) return false;
    if (index === 6 && b.fields.some((z) =>
      z.type === 'fire' && inCombatView(b, f, z) && z.f.team === f.team && distance(z, point) < z.r))
      return false;
    if (!b.throwItem(f, index, point)) return false;
    f.nextUtility = b.time + 4;
    return true;
  };
  const targets = reports.filter((v) =>
    !v.ghost && inCombatView(b, f, v) && b.visible(v, f) && b.targetable(v, f) && b.clearLine(f, v),
  );
  const busy = closest(f, targets.filter((v) => v.action || v.windup), 520);
  if (busy && (toss(5, busy) || toss(6, busy))) return;
  const exposed = b.fighters.filter((v) => v.team === f.team && !v.dead &&
    (v.action || v.hp < v.max * 0.4 || (b.bomb.team === v.team && b.bomb.owner === v.id)) &&
    reports.some((enemy) => distance(v, enemy) < basicRange(enemy.p) + 50 && b.clearLine(v, enemy)),
  );
  const cover = exposed.find((v) => v.action) ?? closest(f, exposed, 520);
  if (cover && (b.bomb.site < 0 || b.bomb.team !== f.team) && toss(4, cover)) return;
  const foe = closest(f, targets.filter((v) => b.priorityCarrier(f, v)), 520) ?? closest(f, targets, 480);
  if (!foe) return;
  const aim = b.intercept(f, foe, Infinity, 0.66);
  if (!toss(6, aim)) toss(5, aim);
}
