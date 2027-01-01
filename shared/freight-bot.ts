import type { Battle, Fighter, Point } from './battle.ts';
import { basicReach, boltRadius, melee } from './ballistics.ts';
import { beacon, cargo, rules, type Freight } from './freight.ts';
import { fieldRisk, inCombatView } from './combat-movement.ts';
import { teammateFocus } from './objective-ai.ts';
import { hypot } from './simulation/math.ts';
import { canWalk } from './navigation.ts';

type Parcel = Freight['parcels'][number];
const dist = (a: Point, b: Point) => hypot(a.x - b.x, a.y - b.y);

// 只用同队视野确认持件者。失窃信号可能是过期坐标，不能据此锁定真人或读取移动方向。
export function seenCarrier(b: Battle, f: Fighter, q: Parcel) {
  if (q.owner == null || q.owner < 0) return;
  const carrier = b.fighters[q.owner];
  if (carrier.team === f.team) return carrier;
  if (beacon(b, f, q) !== q) return;
  const seen = (v: Fighter) => b.fighters.some(a =>
    a.team === f.team && !a.dead && inCombatView(b, a, v) && b.visible(v, a) && b.targetable(v, a));
  if (!seen(carrier)) return;
  let nearest = carrier;
  for (const v of b.doubles) {
    if (!v.dead && v.owner === carrier.id && seen(v) && dist(f, v) < dist(f, nearest)) nearest = v;
  }
  return nearest;
}

// 在可通行的一侧站位。优先沿队友实际移动方向向前接应，停步时看签收站或黑市。
function flank(b: Battle, anchor: Point, toward: Point, ahead: number, side: number) {
  const d = Math.max(1, dist(anchor, toward));
  const dx = (toward.x - anchor.x) / d, dy = (toward.y - anchor.y) / d;
  for (const offset of [side, -side, 0]) {
    const p = { x: anchor.x + dx * ahead - dy * offset, y: anchor.y + dy * ahead + dx * offset };
    if (canWalk(b, anchor, p)) return p;
  }
  return anchor;
}

function rendezvous(b: Battle, f: Fighter, q: Parcel, owner?: Fighter): Point {
  const s = b.freight!;
  if (owner) return owner;
  if (q.stolen && q.owner != null) {
    const signal = beacon(b, f, q);
    return signal && signal !== q ? signal : s.market;
  }
  if (q.owner == null && (f.team !== 1 || q.stolen)) return q;
  // 未看见快递员时只能从公开路线推测拦截点，不能跟随其真实坐标。
  const track = q.owner == null ? 0.2 : Math.min(1, 0.25 + (b.time - q.ready) / 16);
  // 盗贼守在路线后段，缩短偷到货后暴露在追击中的路程。
  const fraction = f.team === 1 ? Math.max(0.7, track) : track;
  return { x: q.from.x + (q.to.x - q.from.x) * fraction, y: q.from.y + (q.to.y - q.from.y) * fraction };
}

// 分工每次按存活、交互和队友位置派生，避免轮换阵营、掉线接管或减员后某一路无人处理。
export function freightPlan(b: Battle, f: Fighter, home: number) {
  const s = b.freight!, held = cargo(b, f);
  const team = b.fighters.filter(a => !a.dead && a.team === f.team);
  const lines = s.parcels.map(q => {
    const owner = seenCarrier(b, f, q);
    const at = rendezvous(b, f, q, owner);
    // 同帧抢到同一交互时，保留进度最高的人，进度相同则让真人继续。
    const channel = team.filter(a => a.action && s.people[a.id].job.startsWith(q.serial + '/'))
      .sort((a, c) => c.action - a.action || Number(c.human) - Number(a.human))[0];
    const covered = Number(!!channel || owner?.team === f.team);
    const priority = f.team === 2 && q.sampled ? -2 : q.ready > b.time + 4 ? -1 :
      q.dropped ? 3 : q.owner != null ? 2 : q.ready <= b.time ? 1 : 0;
    return { q, owner, at, channel, covered, priority };
  });
  const active = lines.find(l => l.q === held || l.channel === f);
  const free = team.filter(a => (a === f || !a.human) && !cargo(b, a) && !lines.some(l => l.channel === a) && !a.stun);
  const truck = s.truck;
  if (truck && !held && !active) {
    const left = truck.until - b.time;
    const urgent = left < 9 || (left < 18 && truck.hp > truck.max * 0.68);
    free.sort((a, c) => dist(a, truck) - dist(c, truck) || a.id - c.id);
    // 载货者继续冲线。留足时间抢最后一分时，让一名空手队员继续争件。
    const race = s.extra || b.score[f.team] + 1 >= rules.goal;
    const need = urgent ? free.length : race ? Math.min(2, free.length - 1) : Math.min(3, free.length);
    const guards = free.splice(0, Math.max(0, need));
    if (f.team === 2 || guards.includes(f)) {
      const goal = f.team === 2 ? flank(b, truck, s.market, 84, home ? -100 : 100) : truck;
      return { target: lines[home].q, owner: undefined, goal, defend: true, support: false };
    }
  }
  const available = lines.filter(l => l.priority > -2);
  const choices = available.length ? available : lines;
  let line = active ?? lines[home];
  if (!active) {
    // 先覆盖两线，第二人掩护或包抄。已经读条的真人同样算作主手。
    while (free.length) {
      let cost = Infinity, best = 0, pick = choices[0];
      for (const l of choices) for (let i = 0; i < free.length; i++) {
        const cooldown = Math.max(0, l.q.ready - b.time);
        const travel = dist(free[i], l.at);
        const value = Math.max(travel, cooldown * 210) + l.covered * 2200 - l.priority * 300;
        if (value < cost) {
          cost = value;
          best = i;
          pick = l;
        }
      }
      if (free.splice(best, 1)[0] === f) {
        line = pick;
        break;
      }
      pick.covered++;
    }
  }
  const { q: target, at, owner } = line;
  const support = !active && line.covered > 0;
  const end = target.stolen ? s.market : target.to;
  const side = (target.lane + line.covered) % 2 ? -65 : 65;
  let goal = at;
  if (held) goal = end;
  else if (f.team === 2 && target.sampled) goal = target.from;
  else if (owner) {
    const moving = hypot(owner.vx, owner.vy) > 20;
    const forward = moving ? { x: owner.x + owner.vx, y: owner.y + owner.vy } : end;
    if (owner.team === f.team) goal = flank(b, owner, forward, target.stolen ? -90 : 115, side);
    else if (support || f.team === 2 || f.team === 0)
      goal = flank(b, owner, forward, moving ? Math.min(200, dist(f, owner) * 0.5) * b.ai.lead : 0, support ? -side : 0);
    else if (moving && dist(f, owner) > rules.reach)
      goal = flank(b, owner, forward, Math.min(125, dist(f, owner) * 0.32) * b.ai.lead, 0);
  } else if (target.stolen && target.owner != null && (support || dist(f, at) < 125)) goal = s.market;
  else if (support) goal = flank(b, at, end, 100, side);
  return { target, owner, goal, defend: false, support };
}

export function freightFoe(b: Battle, f: Fighter, plan: ReturnType<typeof freightPlan>) {
  const { defend, target, owner } = plan;
  const s = b.freight!, protect = defend ? s.truck! : owner ?? plan.goal;
  let best: Fighter | undefined, cost = Infinity;
  for (const v of b.targets(f)) {
    if (!inCombatView(b, f, v) || v.ghost || (defend && f.team !== 2 && v.team !== 2)) continue;
    // 店员先争取交易，未成交才截货。已有样本时不追击过路玩家，采样时掩护同伴。
    if (f.team === 2 && !defend && (target.sampled || (v !== owner && !(target.dropped && plan.support)))) continue;
    const d = dist(f, v);
    if (d > Math.max(440, basicReach(f.p)) || !b.clearLine(f, v, melee(f.p) ? 0 : boltRadius)) continue;
    const job = s.people[v.id]?.job;
    const stealing = owner && v.action && job === target.serial + '/偷盗/' + owner.id;
    const sampling = v.action && job === target.serial + '/采样/null';
    const pressure = dist(v, protect) < 285;
    if (!defend && v.team === 2 && !sampling && !v.windup && !v.attack) continue;
    const focus = teammateFocus(b, f, v, 460);
    const score = d * 0.35 + v.hp / v.max * 85 - (pressure ? 80 : 0) - (focus ? 100 : 0) -
      (stealing || sampling ? 360 : 0) - (v === owner ? 210 : 0) - (v.windup ? 50 : 0) +
      (v.beast ? 125 : 0) + (!defend && v.team === 2 && !sampling ? 100 : 0);
    if (score < cost) {
      cost = score;
      best = v;
    }
  }
  return best;
}

// 近战护卫要能贴住威胁，但不能离开护送对象去追人。
export function coverThreat(b: Battle, f: Fighter, plan: ReturnType<typeof freightPlan>, foe: Fighter) {
  const anchor = plan.defend ? b.freight!.truck! : plan.owner ?? plan.goal;
  const reach = basicReach(f.p);
  if (dist(foe, anchor) > 290 || dist(f, foe) < reach * 0.85) return plan.goal;
  return flank(b, foe, anchor, Math.min(dist(foe, anchor), reach * 0.72), 0);
}

// 前方有持续伤害时，选一条仍在接近路标的安全斜线。两侧都堵住则保留全局寻路结果。
export function skirtField(b: Battle, f: Fighter, point: Point) {
  const d = dist(f, point);
  if (!b.fields.length || d < 115) return point;
  const risk = fieldRisk(b, f, { x: f.x + (point.x - f.x) * 110 / d, y: f.y + (point.y - f.y) * 110 / d });
  if (!risk) return point;
  for (const side of [1, -1]) {
    const p = flank(b, f, point, 65, side * 95);
    if (p !== f && fieldRisk(b, f, p) < risk) return p;
  }
  return point;
}
