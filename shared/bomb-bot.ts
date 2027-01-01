import { angle, bombRules, clamp, closest, distance, offset, type Battle, type Fighter, type Point } from './battle.ts';
import { fieldRisk, inCombatView } from './combat-movement.ts';
import { canWalk } from './navigation.ts';
import { baseMoveSpeed, basicRange } from './powers.ts';

export function bombContact(b: Battle, a: Fighter, v: Fighter) {
  return inCombatView(b, a, v) && b.visible(v, a) && b.targetable(v, a) && b.clearLine(a, v);
}

// 只按本队的位置和公开的装置估算。直线被挡时计入绕行，不能让隔墙最近的人一直抢占任务。
function arrival(b: Battle, a: Fighter, pickup: boolean) {
  const q = b.bomb;
  const d = distance(a, q);
  const readyHere = pickup ? d < 112 && b.clearLine(a, q) : !!b.bombAction(a);
  const blocked = !readyHere && !canWalk(b, a, q);
  const route = a.route && distance(a.route.goal, q) < 90 && b.time < a.route.until ? a.route : null;
  const extra = blocked ? Math.max(150, route ? distance(a, route) + distance(route, q) - d : 0) : 0;
  const walk = Math.max(0, d + extra - (pickup ? 112 : 88)) / (b.walkSpeed(a) || baseMoveSpeed(a.p));
  const ready = Math.max(a.stun, walk ? a.root : 0) + walk;
  if (pickup) return ready;
  return Math.max(ready, a.interrupted, a.windup?.left ?? 0) + (a.gear[13] ? 2 : bombRules.defuse);
}

// 读条一旦开始就保留进度。真人只站在附近时 AI 仍会拆包，主拆被控、阵亡则由队友接替。
export function bombRole(b: Battle, f: Fighter) {
  if (b.mode !== 'bomb' || !b.strategy) return null;
  const q = b.bomb, attack = f.team === b.attacking;
  const team = b.fighters.filter(a => a.team === f.team && !a.dead);
  const pickup = attack && q.site < 0 && q.owner == null;
  const defuse = !attack && q.site >= 0;
  let actor: Fighter | undefined = attack ? b.fighters[q.owner] : undefined;
  if (defuse) {
    const active = team.filter(a => b.bombAction(a) && !a.stun && !a.interrupted && !a.windup &&
      (a.action > 0 || (a.interact && a.mx * a.mx + a.my * a.my <= 0.12 ** 2)));
    const viable = active.filter(a => b.bombAction(a)!.duration - a.action < b.timer);
    actor = viable.find(a => a.human) ?? viable[0];
  }
  let eta = 0;
  if (!actor && (pickup || defuse)) {
    eta = Infinity;
    for (const a of team) {
      if (a.human || (pickup && q.from === a.id && b.time < q.unlock)) continue;
      const cost = arrival(b, a, pickup) - (defuse ? a.action : 0);
      if (cost < eta) {
        actor = a;
        eta = cost;
      }
    }
  }
  const take = pickup && actor === f && distance(f, q) < 112 && b.clearLine(f, q);
  const rush = actor === f && b.timer < (defuse ? eta + 1.5 : 11);
  return { team, actor, take, rush };
}

type Role = NonNullable<ReturnType<typeof bombRole>>;

// 以短射程队员近守，其他人分守不同方向。射线被挡优先收近，再向两侧换位。
export function guardBomb(b: Battle, f: Fighter, q: Point, role: Role, foe: Fighter | null) {
  const guards = role.team.filter(a => (!a.human || a === f) && a !== role.actor)
    .sort((a, z) => basicRange(a.p) - basicRange(z.p) || a.id - z.id);
  const slot = guards.indexOf(f), attack = f.team === b.attacking;
  const reach = basicRange(f.p);
  const watching = attack && b.bomb.site >= 0;
  const threat = foe && distance(q, foe) < 410 && bombContact(b, f, foe) ? foe : null;
  const interrupt = watching && threat?.action;
  const anchor = interrupt ? threat : q;
  const smoke = watching && !slot && b.clouds.some(z => inCombatView(b, f, z) && distance(q, z) < z.r);
  const radius = watching ? clamp(reach - 48, 75, smoke ? 75 : !slot ? 135 : interrupt ? 185 : 265) : slot ? 178 : 130;
  const heading = (attack ? 0 : Math.PI) + (b.plan.style - 1) * 0.22 + slot * Math.PI * 2 / guards.length;
  // 主护卫插在可见敌人与读条队友之间。其余队员保持交叉射界，避免全队追出包点。
  if (!slot && role.actor?.action && threat) {
    const a = role.actor;
    const p = offset(a, angle(a, threat), Math.min(145, distance(a, threat) * 0.62));
    if (distance(p, q) > 96 && canWalk(b, q, p) && b.clearLine(p, threat) && !fieldRisk(b, f, p)) return p;
  }
  let best = q, cost = Infinity;
  for (const turn of [0, 0.36, -0.36, 0.82, -0.82, 1.6, -1.6, Math.PI]) {
    let p = offset(anchor, heading + turn, radius);
    if (!canWalk(b, q, p)) {
      p = offset(anchor, heading + turn, Math.min(radius, 123));
      if (!canWalk(b, q, p)) continue;
    }
    const risk = fieldRisk(b, f, p) * 3 +
      (role.team.some(a => a !== f && distance(a, p) < 62) ? 2 : 0) +
      (interrupt && !b.clearLine(p, threat) ? 4 : 0);
    if (!risk) return p;
    if (risk < cost) {
      cost = risk;
      best = p;
    }
  }
  return best;
}

// 行进中沿持包人的推进方向前后错开，墙边换侧；找不到侧翼时回到可达的跟随点。
export function escortBomb(b: Battle, f: Fighter, carrier: Fighter, site: Point, role: Role) {
  const guards = role.team.filter(a => (!a.human || a === f) && a !== carrier);
  const slot = guards.indexOf(f), side = slot % 2 ? -1 : 1;
  const heading = angle(carrier, !carrier.human && carrier.route && carrier.route.until > b.time ? carrier.route : site);
  const advance = slot < 2 ? 152 : -76;
  const spread = side * (slot < 2 ? 100 : 155);
  for (const [along, across] of [[advance, spread], [0, spread], [advance, 0], [advance, -spread], [-advance, spread]]) {
    const p = offset(offset(carrier, heading, along), heading + Math.PI / 2, across);
    if (canWalk(b, carrier, p) && !fieldRisk(b, f, p) && !guards.some(a => a !== f && distance(a, p) < 58)) return p;
  }
  return carrier;
}

export function bombUtility(b: Battle, f: Fighter, role: Role, foe: Fighter | null) {
  if (b.time < f.nextUtility || f.windup || f.toss) return;
  if (foe && !bombContact(b, f, foe)) foe = null;
  const watching = f.team === b.attacking && b.bomb.site >= 0;
  const actor = role.actor;
  const planting = actor && b.bomb.owner === actor.id && distance(actor, closest(actor, b.sites)!) < 350;
  const cover = actor && (planting || actor.action || b.bombAction(actor)) && distance(f, actor) < 490 ? actor : null;
  // 看包时不丢烟遮住拆除者。读条者优先吃闪光，烟雾也不重复覆盖同一位置。
  const smoke = !watching && f.gear[4] && (cover || (foe && f.hp < f.max * 0.4 && f));
  if (foe?.action && f.gear[5] && b.throwItem(f, 5, foe)) {
    f.nextUtility = b.time + 5;
    return;
  }
  if (smoke && !b.clouds.some(z => inCombatView(b, f, z) && distance(smoke, z) < z.r) &&
      !b.grenades.some(g => g.i === 4 && b.fighters[g.owner].team === f.team && distance(smoke, g) < 140) &&
      b.throwItem(f, 4, smoke)) {
    f.nextUtility = b.time + 5;
    return;
  }
  if (!foe) return;
  const item = (foe.windup || !f.gear[6]) && f.gear[5] ? 5 : 6;
  if (f.gear[item] && b.throwItem(f, item, b.intercept(f, foe))) f.nextUtility = b.time + 5;
}
