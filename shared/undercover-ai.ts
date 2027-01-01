import { angle, closest, distance, offset, type Battle, type Entity, type Fighter, type Point } from './battle.ts';
import { basicReach, boltRadius, melee, projectileContact, punchHalfAngle } from './ballistics.ts';
import { fieldRisk, inCombatView } from './combat-movement.ts';
import { tryCombatSkill, tryRecoverSkill } from './bot-combat.ts';
import { basicInterval, basicRange } from './powers.ts';
import { walkRadius } from './world.ts';
import * as sim from './simulation/math.ts';

// 证据归席位。分身与本体共用姓名，但瞄准、跟随和判断射线都只用眼前这个对象。
export const seat = (o: Fighter): number => o.owner ?? o.id;

export function evidence(b: Battle, f: Fighter, id: number) {
  const s = b.secret!;
  const known = s.investigated[f.id]?.[id];
  if (known !== undefined) return known ? 10 : -10;
  const danger = s.anger[f.id];
  return s.suspicion[id] + (danger?.id === id && danger.until > b.time ? 1.6 : 0);
}

export function observeCase(b: Battle, f: Fighter) {
  const c = b.caseFile!, s = b.secret!, q = c.pack;
  const agent = s.spies.includes(f.id);
  const partner = (id: number) => agent && s.spies.includes(id);
  const seen = (p: Point) => inCombatView(b, f, p);
  const visible = b.targets(f).filter(seen);
  // 与分席快照相同，别人取件后只知道运输状态、封签和目的地。不能用包裹反查持有人。
  const ground: Point | null = q.owner == null ? { x: q.x, y: q.y } : null;
  const down = Object.entries<Point & { until: number }>(c.down)
    .filter(([id, p]) => seen(p) && b.visible(b.fighters[+id], f))
    .map(([id, p]) => ({ ...p, id: +id }));
  return {
    b, f, agent, partner, ground, down, visible, smart: b.strategy > 0,
    holding: q.owner === f.id, checked: !!q.checked, altered: agent && !!s.fake,
    station: c.meeting as Point, to: c.to as Point,
    bodies: (c.bodies as Entity[]).filter(seen),
    monsters: (c.monsters as Entity[]).filter(o => o.hp > 0 && seen(o) && b.visible(o, f)),
  };
}
export type CaseView = ReturnType<typeof observeCase>;

// 取件后分守验货和签收路线。只根据公开站点分工，封签后再去终点接应。
export function guardPost(v: CaseView) {
  const { b, f, agent, checked, to, station, smart, partner } = v;
  if (!smart) return to;
  const central = !checked && (agent ? !b.fighters.some(o => !o.dead && o.id < f.id && partner(o.id)) :
    (f.id + b.caseFile!.serial) % 3 !== 0);
  const point = central ? station : to;
  const post = offset(point, angle(point, central ? to : station) + (f.id % 2 ? 1 : -1) * (0.35 + (f.id % 5) * 0.52),
    agent && !checked ? 70 : 150 + (f.id % 3) * 36);
  return b.clearLine(point, post, 20) ? post : point;
}

export function rescue(v: CaseView) {
  const { b, f, visible, agent, partner, smart, down } = v;
  const c = b.caseFile!, s = b.secret!;
  let best, cost = Infinity;
  for (const p of down) {
    const d = distance(f, p);
    if (agent ? !partner(p.id) : smart && evidence(b, f, p.id) >= 3) continue;
    const ongoing = s.held[f.id] === '救援 P' + (p.id + 1) && c.progress[f.id] > 0;
    const need = 2 * (ongoing ? 1 - c.progress[f.id] : 1) +
      Math.max(0, d - 90) / Math.max(1, b.walkSpeed(f) * 0.88);
    const margin = p.until - b.time - need;
    if (margin <= 0 || (!smart && d > 700)) continue;
    // 只能看到有人已在救援点停步，看不到别人的互动进度。临近超时时不再让位。
    if (!ongoing && margin > 3 && visible.some(o => !o.beast && distance(o, p) < 100 &&
        (agent ? partner(seat(o)) : evidence(b, f, seat(o)) < 2) &&
        (distance(o, p) + 15 < d || (distance(o, p) <= d && seat(o) < f.id)) &&
        sim.hypot(o.vx, o.vy) < 35 && b.clearLine(o, p))) continue;
    const score = ongoing ? -1 : d + Math.min(5, margin) * 42;
    if (score < cost) { best = p; cost = score; }
  }
  return best;
}

export function adversary(v: CaseView, decisive: boolean) {
  const { b, f, visible, ground, agent, partner, smart, holding, checked, altered, station, to } = v;
  const c = b.caseFile!, s = b.secret!, danger = s.anger[f.id];
  let best: Fighter | undefined, cost = Infinity;
  for (const o of visible) {
    const id = seat(o), d = distance(f, o);
    if (partner(id) || o.ghost || d > Math.max(545, basicReach(f.p))) continue;
    const attacked = danger?.id === id && danger.until > b.time;
    const atPost = distance(o, to) < 290 || (!checked && distance(o, station) < 270);
    const attacking = !!(o.attack || o.windup || o.combo);
    const proof = agent ? 0 : evidence(b, f, id);
    if (agent) {
      if (!attacked) {
        if (holding || o.beast || !b.clearLine(f, o) || b.time < (b.size <= 7 ? 48 : 30)) continue;
        // 优先暗中破坏。真件即将获胜才冒险迎击人群，假件前往签收站时避免误杀送件人。
        const intercept = smart && !ground && decisive && checked && distance(o, to) < 300;
        const isolated = !visible.some(a => a !== o && !a.beast && !partner(seat(a)) && distance(o, a) < 430);
        if (altered && (ground || distance(o, station) > 250)) continue;
        if (!intercept && (!isolated || (!checked && c.black <= b.time))) continue;
        if (c.black <= b.time && distance(o, station) < 350) continue;
      }
    } else {
      // 不因一次伪造痕迹围攻同伴，也不把调查确认的快递员当成袭击者。
      if (proof < 0 || (!attacked && proof < 3 && !(smart && proof >= 2 && attacking && atPost))) continue;
    }
    if (!smart && d > (agent ? 380 : 440)) continue;
    const score = d + (b.clearLine(f, o) ? 0 : 350) - (attacked ? 130 : 0) +
      (smart ? (o.hp / o.max) * 95 - (attacking ? 100 : 0) - (atPost ? 100 : 0) - (proof === 10 ? 180 : 0) : 0);
    if (score < cost) { best = o; cost = score; }
  }
  return best;
}

// 射线上有无辜者或同伴时先换位，不能让守点的人互相误伤。
function screened(v: CaseView, target: Entity, aim: Point) {
  const { f, b, visible, agent, partner } = v;
  const d = distance(f, aim);
  if (!d) return false;
  const x = (aim.x - f.x) / d, y = (aim.y - f.y) / d;
  return visible.some(o => {
    if (o === target || (agent ? !partner(seat(o)) : evidence(b, f, seat(o)) >= 3)) return false;
    if (melee(f.p)) return distance(f, o) <= basicRange(f.p) && b.clearLine(f, o) &&
      sim.cos(angle(f, o) - f.angle) >= sim.cos(punchHalfAngle);
    const along = (o.x - f.x) * x + (o.y - f.y) * y;
    return along > 0 && along < d && projectileContact(o, { x: f.x + along * x, y: f.y + along * y }, boltRadius);
  });
}

export function engage(v: CaseView, enemy: Fighter | undefined) {
  const { b, f, smart, monsters } = v;
  const target = enemy || closest(f, monsters.filter(o => b.clearLine(f, o)), 370);
  if (!target) {
    if (smart) tryRecoverSkill(b, f);
    return null;
  }
  const s = b.secret!, t = b.time, d = distance(f, target);
  const reach = smart ? basicReach(f.p) : basicRange(f.p);
  if (d > Math.max(455, reach) || !b.clearLine(f, target, smart && !melee(f.p) ? boltRadius : 0)) return target;
  const aim = enemy && !melee(f.p) ? b.intercept(f, enemy) : target;
  f.aim = { x: aim.x, y: aim.y };
  f.angle = angle(f, aim);
  if (smart && screened(v, target, aim)) return target;
  if (!(s.nextShoot[f.id] > t) && d <= reach && !f.attack && !f.stun && !f.windup) {
    b.fire(f, f.angle + ((b.rng.next('bot') - 0.5) * b.ai.error) / 180);
    s.nextShoot[f.id] = t + basicInterval(f.p) / 0.3 * (0.63 - 0.21 * b.combatAI.offense) / b.ai.rate;
  }
  if (enemy && !enemy.dead) {
    if (smart) tryCombatSkill(b, f, f.aim, enemy);
    else if (!(s.nextAttack[f.id] > t)) {
      const used = tryCombatSkill(b, f, f.aim);
      s.nextAttack[f.id] = t + (used ? 3 - b.combatAI.offense : 0.5) / b.ai.rate;
    }
  }
  return target;
}

function firingPosition(v: CaseView, target: Point, anchor: Point) {
  const { b, f } = v;
  const d = distance(f, target), range = basicReach(f.p);
  if (!b.clearLine(f, target) || d > range * 0.9 || melee(f.p)) return target;
  const away = angle(target, f);
  const radius = Math.max(range * 0.62, Math.min(d, range * 0.8));
  const turn = (f.id % 2 ? 1 : -1) * (Math.floor(b.time / 1.6) % 2 ? 1 : -1);
  let best: Point = anchor, cost = Infinity;
  for (const side of [turn, -turn, 0]) {
    const p = offset(target, away + side * 0.42, radius);
    b.free(p);
    if (!b.clearLine(f, p, walkRadius) || !b.clearLine(p, target, boltRadius)) continue;
    const score = fieldRisk(b, f, p) * 500 + distance(p, anchor) * 0.15 + (!side ? 65 : 0);
    if (score < cost) { best = p; cost = score; }
  }
  return best;
}

export function moveTo(v: CaseView, destination: Point, target: Point | null, urgent: boolean) {
  const { b, f, smart, holding } = v;
  let goal = destination;
  if (target && !holding && !urgent) goal = smart ? firingPosition(v, target, goal) : target;
  if (smart && !urgent && !holding && f.hp < f.max * 0.46) {
    const heal = closest(f, b.items.filter(o => o.kind === 'hp' && inCombatView(b, f, o) &&
      !fieldRisk(b, f, o) && b.clearLine(f, o, walkRadius)), 320);
    if (heal) goal = heal;
  }
  const avoid = (smart || (target && !holding && b.caseFile!.black <= b.time)) ? b.evade(f, goal) : null;
  const next = avoid || b.waypoint(f, goal);
  const d = distance(f, goal);
  const stop = target === goal ? 35 : 27;
  const move = distance(f, next) > 1e-7 && (avoid || d > stop || !b.clearLine(f, goal)) ? (smart ? 1 : 0.88) : 0;
  const dir = angle(f, next);
  f.mx = sim.cos(dir) * move;
  f.my = sim.sin(dir) * move;
  f.sprint = !!move && (d > 650 || (urgent && d > 150)) && f.energy > (urgent ? 30 : 55);
}
