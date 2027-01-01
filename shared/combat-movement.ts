import type { Battle, Entity, Fighter, Point } from './battle.ts';
import { boltRadius, muzzle, projectileContact, trace, turretReach } from './ballistics.ts';
import { CENTER, WORLD } from './maps.ts';
import { inFrame, viewCenter } from './sight.ts';
import { atan2, hypot } from './simulation/math.ts';
import { arenaLeft, walkRadius } from './world.ts';

// 只检查观察者本人的画面，人物仍须经 visible / targetable 过滤。
export function inCombatView(b: Battle, f: Fighter, p: Point) {
  return inFrame(viewCenter(f), p) &&
    (!b.caseFile || b.caseFile.black <= b.time || hypot(f.x - p.x, f.y - p.y) <= 200);
}

// 调用方已用 targets(f) 核对本人的锁定资格。超出本席画面时只接受存活队友的实际视野。
export function inTeamView(b: Battle, f: Fighter, v: Fighter) {
  return inCombatView(b, f, v) || (b.teamGame && b.fighters.some(a =>
    a !== f && !a.dead && a.team === f.team && inCombatView(b, a, v) && b.visible(v, a)));
}

// 按出膛点到预计交会点的飞行时间迭代。只使用当前可见的速度和控制状态。
export function leadPoint(b: Battle, f: Fighter, v: Fighter, speed: number, delay: number): Point {
  const velocity = hypot(v.vx, v.vy);
  if (!velocity) return { x: v.x, y: v.y };
  const lead = (1 + b.ai.lead) * 0.5;
  const stop = Math.max(v.stun, v.root);
  let x = v.x, y = v.y, travel = 0;
  for (let i = 0; i < 3; ++i) {
    const flight = Math.max(0, hypot(x - f.x, y - f.y) - muzzle) / speed;
    travel = Math.max(0, Math.min(1.2, delay + flight) - stop) * lead;
    x = v.x + v.vx * travel;
    y = v.y + v.vy * travel;
  }
  // 跑向墙时保留撞墙前的提前量，贴地图边界时保持沿墙分量。
  const left = arenaLeft(v.x);
  const limit = trace(b.blocks, v, v.vx / velocity, v.vy / velocity, travel * velocity, walkRadius);
  if (limit.wall) travel = limit.distance / velocity;
  const p = {
    x: Math.max(left + 20, Math.min(left + WORLD - 20, v.x + v.vx * travel)),
    y: Math.max(20, Math.min(WORLD - 20, v.y + v.vy * travel)),
  };
  // 敌人即将绕到掩体后时瞄最后能打到的位置，不把射线直接移进墙里。
  if (Number.isFinite(speed) && !b.clearLine(f, p, boltRadius) && b.clearLine(f, v, boltRadius)) {
    let low = 0, high = 1;
    for (let i = 0; i < 4; i++) {
      const t = (low + high) * 0.5;
      if (b.clearLine(f, { x: v.x + t * (p.x - v.x), y: v.y + t * (p.y - v.y) }, boltRadius)) low = t;
      else high = t;
    }
    p.x = v.x + low * (p.x - v.x);
    p.y = v.y + low * (p.y - v.y);
  }
  return p;
}

export function fieldRisk(b: Battle, f: Fighter, p: Point) {
  let risk = 0;
  for (const z of b.fields) {
    if (z.life <= 0 || z.f.team === f.team || !inCombatView(b, f, z)) continue;
    const radius = z.type === 'turret' ? turretReach : z.r + 10;
    const d = hypot(p.x - z.x, p.y - z.y);
    if (d < radius) risk += 2 - d / radius;
  }
  return risk;
}

type Incoming = { shot: Entity; time: number };

function noticed(b: Battle, f: Fighter, shot: Entity) {
  return shot.f.team !== f.team && shot.life > 0 && shot.firedAt != null &&
    b.time - shot.firedAt >= b.combatAI.reaction && !shot.hitTargets?.includes(f) && inCombatView(b, f, shot);
}

// 在候选速度下求交会位置。按实际弹道查遮挡，不能将射手与角色间的连线当作弹道。
function encounter(b: Battle, f: Fighter, shot: Entity, mx: number, my: number, horizon: number) {
  const x = f.x - shot.x, y = f.y - shot.y;
  const vx = shot.vx - mx, vy = shot.vy - my;
  const nearest = (x * vx + y * vy) / (vx * vx + vy * vy || 1);
  const time = Math.min(nearest, shot.life);
  if (time <= 0 || time > horizon || Math.max(f.counter, f.absorb, f.ghost) > time) return;
  // 最后不足一步的弹道也可以擦到碰撞体，不要求弹心能飞到角色中心。
  if (nearest > time && !projectileContact({ x, y }, { x: time * vx, y: time * vy }, shot.r)) return;
  const margin = 31 + shot.r - hypot(x - time * vx, y - time * vy);
  if (margin <= 0) return;
  const speed = hypot(shot.vx, shot.vy);
  if (!speed || trace(b.blocks, shot, shot.vx / speed, shot.vy / speed, speed * time, shot.r).blocked) return;
  return { time, margin };
}

export function incomingShot(b: Battle, f: Fighter, horizon = 0.45) {
  let first: Incoming | undefined;
  for (const shot of b.shots) {
    if (!noticed(b, f, shot)) continue;
    const pass = encounter(b, f, shot, f.vx, f.vy, first?.time ?? horizon);
    if (pass && (!first || pass.time < first.time)) first = { shot, time: pass.time };
  }
  return first;
}

// 只在发现威胁且决定闪避时比较两侧、斜前和斜后，保留贴墙短步的选择。
export function sidestep(b: Battle, f: Fighter, goal: Point, towerRange: number) {
  if (f.interact || b.time < (f.nextEvade ?? 0)) return null;
  const first = incomingShot(b, f);
  if (!first) return null;
  const { arena, avoid, pause, pace } = b.combatAI;
  // 失败也占用一次反应，避免队伍模式每帧调用时重复抽取。
  f.nextEvade = b.time + (arena ? pause : b.ai.think);
  if (b.rng.next('bot') >= (arena ? avoid : b.ai.dodge)) return null;
  const { shot, time } = first;
  const speed = hypot(shot.vx, shot.vy);
  const ux = shot.vx / speed, uy = shot.vy / speed;
  const walk = b.walkSpeed(f) * (arena ? pace : 0.6 + b.ai.rate * 0.4);
  const left = arenaLeft(f.x);
  const shots = b.shots.filter(s => noticed(b, f, s));
  const risk = fieldRisk(b, f, f);
  let best: Point | null = null, cost = Infinity, canDash = false, exposed = false;
  for (const side of [-1, 1]) {
    for (const along of [0, -0.6, 0.6]) {
      const across = side * (along ? 0.8 : 1);
      const dx = ux * along - uy * across, dy = uy * along + ux * across;
      const route = trace(b.blocks, f, dx, dy, 130, walkRadius);
      const length = route.distance - (route.blocked ? 1 : 0);
      if (length < 40) continue;
      const p = { x: f.x + dx * length, y: f.y + dy * length };
      if (p.x < left + 20 || p.x > left + WORLD - 20 || p.y < 20 || p.y > WORLD - 20) continue;
      if (arena && hypot(p.x - CENTER.x, p.y - CENTER.y) > b.radius - 12) continue;
      if (b.mode === 'tower' && b.towers.some(u => u.hp && u.team !== f.team &&
          hypot(p.x - u.x, p.y - u.y) < Math.min(towerRange, hypot(f.x - u.x, f.y - u.y)))) continue;
      const hazard = fieldRisk(b, f, p);
      if (hazard > risk) continue;
      let danger = 0;
      for (const s of shots) {
        const pass = encounter(b, f, s, dx * walk, dy * walk, 0.45);
        if (pass) danger += 80 + pass.margin * (s.type === 'bolt' ? 4 : 7);
      }
      const score = danger + 100 * hazard + 0.2 * hypot(p.x - goal.x, p.y - goal.y) +
        (along ? 12 : 0) + 0.35 * (130 - length);
      if (score < cost) {
        cost = score;
        best = p;
        canDash = length >= 120;
        exposed = danger > 0;
      }
    }
  }
  if (best && canDash && exposed && time < 0.21 && !f.dash && !f.over && f.energy >= 34) {
    const severe = shot.type !== 'bolt' || f.hp < f.max * 0.3;
    if (!arena || b.rng.next('bot') < avoid * (severe ? 1 : 0.3))
      b.dodge(f, atan2(best.y - f.y, best.x - f.x));
  }
  return best;
}
