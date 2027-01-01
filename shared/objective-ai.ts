import { distance, type Battle, type Fighter, type Point } from './battle.ts';
import { basicRange } from './powers.ts';
import { inCombatView, inTeamView } from './combat-movement.ts';

// Difficulty numbers are persistent room IDs. The last ID is the introductory tier.
export const objectiveTier = (b: Battle) => (b.level === 4 ? 0 : b.level + 1);
export const teamTactics = [
  ['沿路搬塔', '接力搬塔', '分路护送、回防', '变桥拦截、集火夺塔', '预判桥口、按比分抢点'],
  ['直送近站', '地道避敌、绕后', '分路包抄、假件诱敌', '跨层包抄、掩护拒收', '临场换站、预判截件'],
  ['守塔、残血回撤', '分路守塔、远程压塔', '掩护撤离、闪避集火', '分路增援、集火拆塔者', '预判兵线、极限射程压制'],
] as const;

// Reuse the battle's visibility and projectile tests. Only visible targets can be called out.
export function teammateFocus(b: Battle, f: Fighter, v: Fighter, radius: number) {
  return b.fighters.some((a) => {
    if (a.team !== f.team || a === f || a.dead) return false;
    // Human input has no bot focus ID. Use a recent confirmed hit, never the player's cursor.
    if (a.human) {
      const hit = v.contributors?.[a.id];
      if (v.owner != null || hit == null || b.time - hit > 1) return false;
      if (b.doubles.some(copy => !copy.dead && copy.owner === v.id &&
        b.visible(copy, a) && inTeamView(b, a, copy))) return false;
    } else if (a.focus !== v.id) return false;
    return distance(a, v) < radius && inCombatView(b, a, v) &&
      b.visible(v, a) && b.targetable(v, a) && b.clearLine(a, v) && b.clearLine(f, v);
  });
}

export function focusTarget(b: Battle, f: Fighter, protect: Point, priority: (v: Fighter) => boolean) {
  const tier = objectiveTier(b);
  if (tier < 2 || f.stun || f.windup || f.interact) return;
  let best: Fighter | undefined,
    cost = Infinity;
  const reach = basicRange(f.p);
  for (const v of b.targets(f)) {
    const d = distance(f, v);
    if (d > reach || !inTeamView(b, f, v) || !b.clearLine(f, v)) continue;
    const pressure = distance(v, protect) < 250;
    const marked = tier >= 3 && teammateFocus(b, f, v, 460);
    const score =
      d * 0.3 +
      (v.hp / v.max) * 100 -
      (priority(v) ? 200 : 0) -
      (pressure ? 60 : 0) -
      (v.action ? 160 : 0) -
      (marked ? 75 : 0) -
      (tier === 4 && v.windup ? 90 : 0);
    if (score < cost) {
      best = v;
      cost = score;
    }
  }
  if (best) f.focus = best.id;
  return best;
}

// Keep the firing lane open, with different flanks for successive escorts.
export function screenTarget(b: Battle, f: Fighter, foe: Fighter, anchor: Point) {
  if (objectiveTier(b) < 3 || distance(f, anchor) > 325 || f.stun || f.windup) return false;
  const d = Math.max(1, distance(f, foe)),
    dx = (foe.x - f.x) / d,
    dy = (foe.y - f.y) / d;
  const side = (f.id >> 1) % 2 ? 1 : -1;
  const approach = Math.max(-0.85, Math.min(0.85, (d - basicRange(f.p) * 0.73) / 60));
  for (const direction of [side, -side]) {
    const mx = dx * approach - dy * direction * 0.52,
      my = dy * approach + dx * direction * 0.52;
    const to = { x: f.x + mx * 74, y: f.y + my * 74 };
    if (distance(to, anchor) > 345 || !b.clearLine(f, to, 20) || !b.clearLine(to, foe)) continue;
    f.mx = mx;
    f.my = my;
    f.sprint = false;
    return true;
  }
  return false;
}
