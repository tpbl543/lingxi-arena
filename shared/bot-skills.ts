import { angle, closest, distance, offset, towerRange, type Battle, type Entity, type Fighter, type Point } from './battle.ts';
import { placementRange } from './ballistics.ts';
import { marked, pack } from './beasts.ts';
import { carryingCity } from './city/objectives.ts';
import { fieldRisk, inCombatView, incomingShot } from './combat-movement.ts';
import { copies, reach as exchangeRange, UDON } from './doubles.ts';
import { CENTER } from './maps.ts';
import { roundMode } from './modes.ts';
import { basicRange, CHARLOTTE, MIRROR, needsEnemyTarget, POWERS, skillTargetRange } from './powers.ts';
import { windupSeconds } from './tactics.ts';
import { arenaLeft, worldSize } from './world.ts';

const busy = (f: Fighter) => f.dead || f.stun || f.windup || f.interact || f.action || f.owner != null;
const cost = (f: Fighter, i: number) => POWERS[f.p].skills[i][2] * (f.awake ? 0.65 : 1);
const ready = (f: Fighter, i: number) => !f.cd[i] && f.energy >= cost(f, i);
const shifts = [4, 7, 12, 15, 17, 30, 42, 43, 45, 48, 50, 52, 58, 63, 70, 71];
const invulnerable = [13, 14, 25, 34];

function onDuty(b: Battle, f: Fighter) {
  return !!((b.city && carryingCity(b, f)) || b.gifts?.bags[f.id] ||
    b.freight?.parcels.some(q => q.owner === f.id) || b.caseFile?.pack?.owner === f.id ||
    (roundMode(b.mode) && (b.carriesObjective(f.id) || (b.bomb.site >= 0 && f.team !== b.attacking))));
}

function cast(b: Battle, f: Fighter, slot: number, aim: Point) {
  if (!b.cast(f, slot, aim)) return false;
  f.nextSkill = b.time + (0.55 - 0.085 * b.strategy) / b.ai.rate;
  return true;
}

// 无可见对手时只消耗有实际恢复收益的技能，保留体力用于赶路和下一轮交火。
export function tryRecoverSkill(b: Battle, f: Fighter): boolean {
  if (!b.strategy || busy(f) || f.over || f.nextSkill > b.time || f.max - f.hp < 30 || f.energy < 42) return false;
  const recover = (source: Fighter) => {
    const slot = source.p === 16 ? 0 : 1;
    if (!ready(f, slot)) return false;
    switch (source.p) {
      case 3: break;
      case 12: if (f.regenTime) return false; break;
      case 16: {
        const then = f.history[0];
        if (f.retreat || onDuty(b, f) || !then || then.hp - f.hp < 35 || !safe(b, f, then)) return false;
        break;
      }
      case 18: {
        const item = closest(f, b.items.filter(o => inCombatView(b, f, o)), 370);
        if (item && item.kind !== 'hp') return false;
        break;
      }
      default: return false;
    }
    if (f.p === MIRROR && b.aimInfo(f, source).source !== source) return false;
    return cast(b, f, slot, source);
  };
  return f.p !== MIRROR ? recover(f) : b.fighters.some(a => a !== f && !a.dead && a.team === f.team &&
    distance(f, a) <= skillTargetRange && inCombatView(b, f, a) && b.visible(a, f) && recover(a));
}

// 自己的位移不能越界、越层、跳进火区或脱离兵线强冲塔。
function safe(b: Battle, f: Fighter, p: Point) {
  const left = arenaLeft(f.x);
  if (p.x < left + 20 || p.x > left + worldSize - 20 || p.y < 20 || p.y > worldSize - 20) return false;
  if (b.combatAI.arena && distance(p, CENTER) > b.radius - 16) return false;
  if (fieldRisk(b, f, p) > 0) return false;
  return b.mode !== 'tower' || !b.towers.some(t => t.hp && t.team !== f.team && distance(t, p) < towerRange + 15 &&
    !b.minions.some(m => m.team === f.team && m.hp && distance(m, t) < towerRange));
}

// 仅对玩法已经选中的兵、塔或运输车使用能命中单位的招式，保留英雄交战的体力和冷却。
export function trySiegeSkill(b: Battle, f: Fighter, u: Entity) {
  if (!b.strategy || busy(f) || f.over || f.retreat || f.nextSkill > b.time || f.energy < 58 ||
      !u.hp || u.team === f.team || !inCombatView(b, f, u) || !b.clearLine(f, u, 10)) return false;
  if (b.mode === 'tower' && (u.core !== undefined ? b.locked(u) : b.concealed(u, f))) return false;
  const d = distance(f, u);
  let i = 0;
  switch (f.p) {
    case 0: case 16: case CHARLOTTE:
      if (d > placementRange + 65) return false;
      if (f.p === 16) i = 1;
      break;
    case 1: case 2: case 3: case 8: case 9: case 11: case 12: case 22:
      if (d > 575) return false;
      break;
    case 6: case 13:
      if (d > 250 || f.stock) return false;
      if (f.p === 6) i = 1;
      break;
    case 4: case 5: {
      const length = f.p === 4 ? 255 : 155;
      const dest = offset(f, angle(f, u), length);
      if (f.root || !u.minion || d > length || !safe(b, f, dest) || !b.clearLine(f, dest, 16)) return false;
      break;
    }
    case 20: case 21:
      if (d > 150 + u.r) return false;
      if (f.p === 21) i = 1;
      break;
    default: return false;
  }
  if (!ready(f, i) || b.targets(f).some(v => inCombatView(b, f, v) && distance(f, v) <= skillTargetRange)) return false;
  if (!b.cast(f, i, u)) return false;
  f.nextSkill = b.time + 1 / b.ai.rate;
  return true;
}

type Choice = { slot: number; priority: number; aim: Point };

// 同一次思考中比较可用的技能，选定后只提交一次 cast。局部候选不进战局、检查点或分席视图。
export function useCombatSkills(b: Battle, f: Fighter, v: Fighter): boolean {
  if (!b.strategy || busy(f) || v.dead || v.team === f.team || !inCombatView(b, f, v) ||
      !b.visible(v, f) || !b.targetable(v, f)) return false;
  const d = distance(f, v);
  const channel = !!(v.windup || v.action || v.combo || v.rapidAim);
  const hurt = f.hp < f.max * 0.4;
  if (f.charge >= 100 && d <= Math.max(390, basicRange(f.p)) &&
      (f.over || f.energy < 60 || f.cd.some(t => t > 1) || hurt || channel)) b.awaken(f);
  if (f.over || (b.time < f.nextSkill && !(channel && b.strategy === 3)) ||
      !(ready(f, 0) || ready(f, 1) || ready(f, 2))) return false;

  const carrying = b.city && carryingCity(b, f);
  const protect = onDuty(b, f);
  const line = b.clearLine(f, v);
  const threat = incomingShot(b, f);
  const danger = !!threat || d < 165 || (hurt && (channel || b.time - (f.lastHurt ?? -10) < 1.5));
  const wounded = f.max - f.hp;
  const finish = v.hp <= v.max * 0.4;
  const pinned = v.root > 0.25 || v.stun > 0.25 || v.action;
  const canHit = !v.ghost;
  // 卧底和亡命快递只考虑玩法传入的交战对象，不能根据其他人的身份或任务决定攻击。
  const others = b.targets(f).filter(o => o !== v && inCombatView(b, f, o));
  const nearby = b.caseFile || b.freight ? [] : others.filter(o => !o.ghost && distance(v, o) < 220);
  const crowded = nearby.length > 0;
  const push = canHit && (!hurt || finish) && (!crowded || f.hp > f.max * 0.6);
  const canClose = (at: Point) => safe(b, f, at) && b.clearLine(f, at, 16);
  const now = channel ? 110 : 72;
  const future = b.intercept(f, v, Infinity, windupSeconds);
  const after = distance(f, future);
  const picks: Choice[] = [];

  function consider(p: number, source: Point) {
    // 定向技能按实际准星复核借招来源。无方向的护盾、治疗等可以直接瞄准队友。
    function offer(slot: number, priority: number, aim: Point = source) {
      const code = p * 3 + slot;
      if (!ready(f, slot) || (protect && slot === 2) || (carrying && invulnerable.includes(code))) return;
      if (shifts.includes(code) && (protect || (f.root && code !== 48 && code !== 50))) return;
      // 重拳和夏天的自动锁定取本人最近目标。冲向别人会使落点检查失效，卧底中还会误伤路人。
      if ((code === 15 || code === 17) && others.some(o => distance(f, o) <= d)) return;
      if ((b.caseFile || b.freight) && (code === 66 || code === 67) &&
          others.some(o => distance(f, o) <= d && b.clearLine(f, o))) return;
      if (slot === 2 && (f.energy - cost(f, slot) < 12 && priority < 85 && !finish ||
          (threat && hurt && !f.ghost) || v.ghost > windupSeconds)) return;
      if (f.p === MIRROR) {
        const lock = b.aimInfo(f, aim);
        if (lock.power !== p || (needsEnemyTarget(code) && lock.target !== v)) return;
      }
      picks.push({ slot, priority, aim });
    }
    function shot(slot: number, priority: number, speed: number) {
      const delay = slot === 2 ? windupSeconds : 0;
      const at = b.intercept(f, v, speed, delay);
      const flight = delay + distance(f, at) / speed;
      if (distance(f, at) > 610 || v.counter > flight || v.absorb > flight || v.ghost > flight ||
          !b.clearLine(f, at, p === 1 ? 12 : 9)) return;
      offer(slot, priority, at);
    }
    function area(slot: number, priority: number, radius: number) {
      const primary = slot === 2 ? future : v;
      if (distance(f, primary) > placementRange + radius * 0.78 || (!canHit && slot !== 2)) return;
      const other = closest(primary, nearby, radius * 1.55);
      const at = other ? { x: (primary.x + other.x) / 2, y: (primary.y + other.y) / 2 } : primary;
      const center = offset(f, angle(f, at), Math.min(placementRange, distance(f, at)));
      offer(slot, priority + (other ? 9 : 0), distance(center, primary) < radius * 0.85 ? center : primary);
    }
    function dash(slot: number, priority: number, length: number) {
      if (!push || d > length + 38 || !line || !canClose(offset(f, angle(f, v), length))) return;
      offer(slot, priority, v);
    }
    switch (p) {
      case 0: // 重力先减速，再把人留在重压区；近身用失重打断。
        area(0, 76, 126);
        if (canHit && d < 192) offer(1, channel || hurt ? 110 : 55);
        area(2, v.slow || pinned ? 88 : 65, 186);
        break;
      case 1:
        shot(0, 78, 770);
        dash(1, 65, 206);
        area(2, pinned || crowded ? 82 : 54, 159);
        break;
      case 2:
        if (canHit && d < 410) offer(0, crowded ? 96 : 77, v);
        else shot(0, channel ? 90 : 55, 820);
        if (push && d < 285 && canClose(offset(f, angle(f, v), Math.min(d, 220)))) offer(1, now, v);
        area(2, channel || pinned ? 84 : 66, 150);
        break;
      case 3:
        shot(0, 80, 680);
        if (wounded >= 30) offer(1, hurt ? 103 : 77);
        area(2, pinned ? 96 : 56, 168);
        break;
      case 4:
        dash(0, channel ? 100 : 78, 255);
        if (!f.rapid && !f.ghost && (danger || (line && d < 360))) offer(1, threat ? 95 : 65);
        if (!f.combo && after < 275) offer(2, finish || crowded ? 90 : 70);
        break;
      case 5:
        dash(0, now, Math.min(175, Math.max(90, d - 24)));
        if (!f.block && (threat || (canHit && d < 160))) offer(1, channel || hurt ? 106 : 65);
        if (line && after < 270 && canClose(offset(f, angle(f, v), Math.min(135, d)))) offer(2, finish ? 84 : 66);
        break;
      case 6:
        if (threat && !f.absorb && !f.ghost && f.stock < 6) offer(0, 103);
        if (d < 250 || finish || f.stock >= 4) shot(1, f.stock || d < 105 ? 85 : 48, 575);
        if (!f.absorb) area(2, hurt || crowded ? 82 : 63, 176);
        break;
      case 8:
        shot(0, channel || threat ? 109 : 80, 820);
        if (!f.boost && !f.ghost && danger) offer(1, hurt ? 105 : 65);
        area(2, pinned ? 87 : 63, 164);
        break;
      case 9:
        shot(0, now, 815);
        if (line && danger && (hurt || threat) && d > 150) offer(1, hurt ? 91 : 52, offset(f, angle(f, v), d / 2));
        if (v.p !== 4 || crowded) area(2, pinned || v.slow ? 87 : 61, 154);
        break;
      case 10:
        dash(0, now, 170);
        if (threat && !f.counter && !f.ghost) offer(1, 108);
        if (after < 195 && !f.block && !f.counter) offer(2, 80);
        break;
      case 11:
        if (line) shot(0, 80, 980);
        if (danger && !f.scan && !f.ghost) offer(1, threat || hurt ? 97 : 58);
        if (line && after < 485 && !f.rapidAim) offer(2, 66);
        break;
      case 12:
        shot(0, 80, 740);
        if (wounded >= 24 && !f.regenTime) offer(1, 83);
        if (wounded >= 44 || f.root || (f.burn && hurt)) offer(2, hurt || f.root ? 105 : 72);
        break;
      case 13:
        if (d < 315 || finish) shot(0, d < 135 ? 92 : 65, 670);
        if (d < 555) offer(1, 79, offset(f, angle(f, v), Math.min(placementRange, d * 0.68)));
        if (after < 200) offer(2, crowded ? 94 : 72, future);
        break;
      case 14: {
        if (canHit && d <= skillTargetRange && !crowded && safe(b, f, v)) offer(0, finish ? 92 : 66);
        if (danger) {
          const supply = closest(f, b.items.filter(o => inCombatView(b, f, o) && distance(o, v) > d + 90 && safe(b, f, o)), 700);
          if (supply) offer(1, 94, supply);
        }
        if (d <= skillTargetRange) area(2, crowded ? 88 : 67, 150);
        break;
      }
      case 15:
        dash(0, finish ? 96 : 82, 188);
        if (!f.invis && (danger || (line && d < 390 && d > 215))) offer(1, hurt ? 99 : 74);
        if (!f.invis) area(2, crowded ? 84 : 60, 164);
        break;
      case 16: {
        const then = f.history[0];
        if (then && safe(b, f, then) && (then.hp - f.hp > 23 || f.root)) {
          offer(0, hurt || f.root ? 101 : 78);
          offer(2, f.cd[0] && f.cd[1] ? 97 : 58);
        }
        area(1, now, 148);
        break;
      }
      case 17:
        if (canHit && d <= skillTargetRange) {
          if (!pinned) offer(0, 80);
          if (push && safe(b, f, offset(v, v.angle + Math.PI, 45))) offer(1, finish || pinned ? 88 : 62);
          area(2, pinned ? 89 : 65, 158);
        }
        break;
      case 18: {
        if (threat && distance(f, threat.shot) < 225 || canHit && d < 225) offer(0, threat ? 106 : now, v);
        const item = closest(f, b.items.filter(o => inCombatView(b, f, o)), 370);
        if (item ? (item.kind === 'hp' ? wounded >= 22 : f.energy < 58) : wounded >= 16) offer(1, hurt ? 91 : 48);
        area(2, channel ? 88 : 66, 148);
        break;
      }
      case 19:
        if (canHit && d <= skillTargetRange && (channel || finish || basicRange(v.p) >= 210)) offer(0, now);
        dash(1, finish ? 88 : 60, Math.min(d, 242));
        area(2, v.slow || crowded ? 82 : 62, 176);
        break;
      case 20:
        if (canHit && d < 175) offer(0, channel ? 110 : 70);
        if (!f.block && (threat || (line && d < 355))) offer(1, hurt || d > 220 ? 84 : 59);
        if (!f.fury && after < 225 && line) offer(2, 81);
        break;
      case 21:
        if (d > 102 || finish) dash(0, 79, Math.min(205, Math.max(9, d - 32)));
        if (canHit && line && d <= 152) offer(1, crowded ? 92 : 76);
        if (line && after < 204 && (finish || pinned || crowded)) offer(2, finish ? 102 : 80, future);
        break;
      case 22:
        shot(0, 81, 900);
        if (line && d < 520 && !v.counter && !v.absorb && canHit) offer(1, 75);
        if (!danger || pinned) shot(2, pinned || channel ? 90 : 63, 1050);
        break;
      case UDON: {
        const active = copies(b, f);
        if (!active.length && d < 465) {
          offer(0, 74, v);
          offer(2, 83, v);
        }
        if (!danger) break;
        const away = offset(f, angle(v, f), 120);
        if (!active.length && canClose(away)) offer(1, hurt ? 101 : 66, away);
        const cover = closest(away, active.filter(o => distance(f, o) <= exchangeRange && safe(b, f, o) && distance(o, v) > d));
        if (cover) offer(1, 98, cover);
        break;
      }
      case CHARLOTTE: {
        const wolf = b.beasts.find(o => o.owner === f.id && o.beast === 'wolf');
        const hunted = marked(b, v.id, f.team);
        area(0, hunted ? 70 : 95, pack.radius);
        if (!wolf && d < pack.chase) offer(1, hunted ? 96 : 80, v);
        if (line && after < pack.reach) offer(2, wolf && wolf.hp < wolf.max ? 90 : 70, future);
        break;
      }
    }
  }

  if (f.p === MIRROR) {
    const borrow = (source: Fighter) => consider(source.p === MIRROR ? 0 : source.p, source);
    if (d <= skillTargetRange) borrow(v);
    for (const ally of b.fighters) {
      if (ally !== f && !ally.dead && ally.team === f.team && distance(f, ally) <= skillTargetRange &&
          inCombatView(b, f, ally) && b.visible(ally, f)) borrow(ally);
    }
  } else consider(f.p, v);
  const best = picks.sort((a, c) => c.priority - a.priority)[0];
  return !!best && cast(b, f, best.slot, best.aim);
}
