import { closest, distance, type Battle, type Fighter, type Point } from './battle.ts';
import { fieldRisk, inCombatView } from './combat-movement.ts';
import { depot, depotRadius } from './gifts.ts';
import { HALF } from './maps.ts';
import { canWalk } from './navigation.ts';
import { basicRange } from './powers.ts';

export type GiftPlan = {
  kind: 'collect' | 'recover' | 'deliver' | 'escort' | 'intercept' | 'guard';
  goal: Point;
  seat?: number;
  detour?: Point | null;
};

function toward(a: Point, p: Point, length: number) {
  const t = Math.min(1, length / Math.max(1, distance(a, p)));
  return { x: a.x + (p.x - a.x) * t, y: a.y + (p.y - a.y) * t };
}

function ahead(b: Battle, from: Point, to: Point, length: number) {
  const p = toward(from, to, length);
  return canWalk(b, from, p) ? p : { x: from.x, y: from.y };
}

function seen(b: Battle, side: number, v: Fighter) {
  return b.fighters.some(a => a.team === side && !a.dead && inCombatView(b, a, v) && b.visible(v, a) && b.targetable(v, a));
}

// 地面金币全图公开。补给和敌人按存活队友的视野判断，不读不可见者的携带状态。
function assign(b: Battle, side: number) {
  const { bags, ground } = b.gifts!;
  const home = depot(side), away = depot(1 - side);
  const team = b.fighters.filter(a => a.team === side && !a.dead);
  const bots = team.filter(a => !a.human);
  const free = bots.filter(a => !bags[a.id] && !a.stun && !a.root);
  const foes = b.enemies(team[0]).filter(v => seen(b, side, v));
  const supplies = free.some(a => a.hp < a.max * 0.52)
    ? b.items.filter(p => p.kind === 'hp' && team.some(a => inCombatView(b, a, p)))
    : [];
  const choices: { f: Fighter; plan: GiftPlan; cost: number }[] = [];
  const close = b.timer <= 8 && Math.abs(b.score[0] - b.score[1]) <= 10;
  function offer(f: Fighter, plan: GiftPlan, cost: number) {
    const last = f.giftPlan;
    const keeping = last?.kind === plan.kind &&
      (plan.seat != null ? last.seat === plan.seat : last.goal === plan.goal);
    choices.push({ f, plan, cost: cost - (keeping ? 145 : 0) });
  }

  // 先比较去程和送回的代价。给正向金币移动的真人留路。
  for (const p of ground) {
    if (team.some(a => {
      if (!a.human || a.ghost) return false;
      const d = distance(a, p);
      return d < 215 && (p.x - a.x) * a.vx + (p.y - a.y) * a.vy > 100 * d;
    })) continue;
    const back = Math.max(0, distance(p, home) - depotRadius);
    const rival = closest(p, foes, 420);
    for (const f of free) {
      const d = distance(f, p);
      const lane = Math.abs(p.y - HALF - ((f.id >> 1) - 1.5) * 255);
      const risk = rival && distance(p, rival) + 50 < d ? 230 + (1 - f.hp / f.max) * 270 : 0;
      const value = Math.min(6, p.value) * (close && b.score[side] >= b.score[1 - side] ? 42 : 110);
      offer(f, { kind: 'collect', goal: p }, d + lane * 0.2 + back * (close ? 0.75 : 0.23) + risk - value);
    }
  }

  for (const f of free) {
    const hp = f.hp / f.max;
    if (hp < 0.52) for (const p of supplies) {
      const d = distance(f, p);
      if (d < 480 && !closest(p, foes, 155) && !fieldRisk(b, f, p))
        offer(f, { kind: 'recover', goal: p }, d - (1 - hp) * 610);
    }
    if (hp < 0.22) continue;
    for (const a of team) {
      if (!bags[a.id] || distance(a, home) < depotRadius + 110) continue;
      const threat = closest(a, foes, 425);
      const d = distance(f, a);
      if ((!threat && bags[a.id] < 5) || d > 630 || d > distance(a, home) + 80) continue;
      const goal = threat ? ahead(b, a, threat, 110) : ahead(b, a, away, 135);
      const value = Math.min(5, bags[a.id]) * 70 + (threat ? 180 : 0) + (1 - a.hp / a.max) * 175;
      offer(f, { kind: 'escort', goal, seat: a.id }, d - value);
    }
    for (const v of foes) {
      if (!bags[v.id]) continue;
      const left = distance(v, away) - depotRadius;
      if (left <= 0) continue;
      const reach = basicRange(f.p);
      const goal = ahead(b, v, away, Math.min(left, 65 + b.strategy * 45));
      const d = distance(f, goal);
      if (d > 700 || d > left + reach - 35) continue;
      const value = Math.min(6, bags[v.id]) * 95 + (close ? 330 : 0);
      offer(f, { kind: 'intercept', goal, seat: v.id }, d - reach * 0.32 - value);
    }
  }

  // 同一目标或相邻掉落物只派一人，没分到任务的队员分守河道和两翼。
  const taken: GiftPlan[] = [];
  const assigned = new Set<Fighter>();
  for (const { f, plan } of choices.sort((a, z) => a.cost - z.cost || a.f.id - z.f.id)) {
    if (assigned.has(f) || taken.some(p => p.kind === plan.kind &&
      (plan.seat != null ? p.seat === plan.seat : distance(p.goal, plan.goal) < 90))) continue;
    f.giftPlan = plan;
    assigned.add(f);
    taken.push(plan);
    if (assigned.size === free.length) break;
  }
  for (const f of bots) {
    f.nextPlan = b.time + b.ai.think;
    if (assigned.has(f)) continue;
    const row = (f.id >> 1) - 1.5;
    const wait = { x: HALF + (side ? 1 : -1) * (Math.abs(row) > 1 ? 265 : 165), y: HALF + row * 250 };
    f.giftPlan = bags[f.id] ? { kind: 'deliver', goal: home } : { kind: 'guard', goal: wait };
  }
}

// 护送和拦截只保留决策当时的坐标。失去视野、交付、被抢或自己刚拾取时立即重排。
function current(b: Battle, f: Fighter, plan: GiftPlan) {
  const { bags, ground } = b.gifts!;
  if (!!bags[f.id] !== (plan.kind === 'deliver')) return false;
  if (plan.kind === 'collect') return ground.some(p => p === plan.goal);
  if (plan.kind === 'recover') return b.fighters.some(a => !a.dead && a.team === f.team && inCombatView(b, a, plan.goal)) &&
    b.items.some(p => p === plan.goal);
  if (plan.seat == null) return true;
  const v = b.fighters[plan.seat];
  return !v.dead && (v.team === f.team || seen(b, f.team, v)) && !!bags[v.id];
}

// 在下一个路点前横移，仍保留回站方向。临近交付圈或能直接拾取时不为闪避绕远。
function detour(b: Battle, f: Fighter, plan: GiftPlan) {
  const gap = distance(f, plan.goal) - (plan.kind === 'deliver' ? depotRadius : 0);
  if (gap < 85 && (plan.kind === 'deliver' || plan.kind === 'collect' || plan.kind === 'recover')) return;
  const dodge = b.evade(f, plan.goal);
  if (dodge) return dodge;
  if (plan.kind !== 'deliver' && !b.fields.length) return;
  const next = b.waypoint(f, plan.goal);
  const d = distance(f, next);
  // 已经到达防守位置时也能走出火区，不在短路点前随意拐弯。
  if (d < 80 && !fieldRisk(b, f, f)) return;
  const dx = d ? (next.x - f.x) / d : (f.team ? 1 : -1), dy = d ? (next.y - f.y) / d : 0;
  const foe = plan.kind === 'deliver' &&
    closest(f, b.targets(f).filter(v => inCombatView(b, f, v) && b.clearLine(f, v)), 280);
  const risk = (p: Point) => fieldRisk(b, f, p) * 300 + (foe ? Math.max(0, 165 - distance(p, foe)) : 0);
  let best = risk(toward(f, next, 118));
  if (best <= 0) return;
  let step: Point | undefined;
  for (const side of [-1, 1]) {
    const p = { x: f.x + dx * 76 - dy * side * 92, y: f.y + dy * 76 + dx * side * 92 };
    const cost = risk(p);
    if (cost < best && canWalk(b, f, p)) {
      best = cost;
      step = p;
    }
  }
  return step;
}

export function runGiftPlan(b: Battle, f: Fighter) {
  if (f.dead || f.human) return;
  if (!f.giftPlan || b.time >= f.nextPlan || !current(b, f, f.giftPlan)) assign(b, f.team);
  const plan = f.giftPlan!;
  if (plan.detour === undefined) plan.detour = detour(b, f, plan) ?? null;
  if (plan.detour && distance(f, plan.detour) < 18) plan.detour = null;
  const goal = plan.detour ?? plan.goal;
  const d = distance(f, goal);
  if (d < 18 || f.stun || f.root) {
    f.mx = f.my = 0;
    f.sprint = false;
    return;
  }
  const next = b.waypoint(f, goal), length = Math.max(1, distance(f, next));
  f.mx = (next.x - f.x) / length;
  f.my = (next.y - f.y) / length;
  const urgent = plan.kind === 'deliver' || plan.kind === 'intercept' || b.timer <= 8;
  const reserve = urgent ? 22 : 50;
  f.sprint = !plan.detour && !f.over && d > (urgent ? 100 : 230) && f.energy > reserve + (f.sprint ? 0 : 18);
}
