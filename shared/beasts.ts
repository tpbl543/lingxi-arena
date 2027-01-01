import { summonHealth } from './traits.ts';
import * as sim from './simulation/math.ts';
import { type Battle, type Fighter, type Point, angle, closest, distance, offset, timers, touchRect } from './battle.ts';
import { CHARLOTTE, packStats, POWERS } from './powers.ts';

// 负编号只参加战斗。扑击次数、路线和锁定目标留在模拟端，绝不作为玩家席位。
export type Beast = Fighter & {
  owner: number;
  beast: 'wolf' | 'tame';
  expires: number;
  frenzy: number;
  pounced: boolean;
};
export type Hunt = { target: number; team: number; until: number };
export const pack = {
  radius: 145, reach: 750, width: 280, summon: 42, chase: 540,
  ...packStats, gold: POWERS[CHARLOTTE].color, green: '#38d799',
};
export function marked(b: Battle, target: number, team: number) {
  return b.hunts.some(m => m.target === target && m.team === team && m.until > b.time);
}
export function removeBeast(b: Battle, v: Fighter) {
  v.dead = true;
  b.beasts = b.beasts.filter(o => o !== v);
  b.effect('ring', v, v.color, 30, 0.23);
}
export function clearPack(b: Battle, f: Fighter) {
  for (const v of b.beasts) if (v.owner === f.id) removeBeast(b, v);
  b.hunts = b.hunts.filter(m => m.target !== f.id);
}
function packHealth(f: Fighter, kind: Beast['beast']) {
  return kind === 'wolf' ? summonHealth(f, pack.wolf) : pack.tame;
}
function summon(b: Battle, f: Fighter, beast: Beast['beast'], at: Point) {
  const wolf = beast === 'wolf';
  const active = b.beasts.filter(v => v.owner === f.id && v.beast === beast);
  if (!wolf && active.length >= 2) return;
  if (wolf && active.length) removeBeast(b, active[0]);
  const hp = packHealth(f, beast);
  const v: Beast = {
    ...b.newSummon(f, {x: at.x, y: at.y}), id: --b.summonId, team: f.team, owner: f.id,
    name: wolf ? '狼王' : '驯兽', beast, hp, max: hp, color: wolf ? pack.gold : pack.green,
    expires: b.time + (wolf ? pack.wolfLife : pack.tameLife), frenzy: 0, pounced: false, think: 0,
  };
  b.free(v);
  b.beasts.push(v);
  b.ring(v, v.color, 45);
}
export function tame(b: Battle, f: Fighter, at: Point) {
  if (f.p === CHARLOTTE && !f.dead && f.owner == null && b.rng.next() < 0.5) summon(b, f, 'tame', at);
}
export function scout(b: Battle, f: Fighter, at: Point) {
  b.effect('eagle', at, pack.gold, pack.radius, 0.62);
  const until = b.time + pack.markSeconds;
  for (const v of b.enemies(f)) {
    if (distance(v, at) > pack.radius || !b.hit(v, f, 27, 0, f, true) || v.dead) continue;
    const old = b.hunts.find(m => m.target === v.id && m.team === f.team);
    if (old) old.until = until;
    else b.hunts.push({ target: v.id, team: f.team, until });
  }
  for (const u of b.units(f)) if (distance(u, at) <= pack.radius) b.damageUnit(u, 27, f);
}
export function wolfPoint(b: Battle, f: Fighter, a: number) {
  const at = offset(f, a, pack.summon);
  return b.clearLine(f, at, 17) ? at : f;
}
export function callWolf(b: Battle, f: Fighter, a: number) {
  summon(b, f, 'wolf', wolfPoint(b, f, a));
}
export function stampede(b: Battle, f: Fighter, a: number) {
  const inside = (v: Point) => {
    const x = v.x - f.x, y = v.y - f.y, d = x * sim.cos(a) + y * sim.sin(a);
    return d >= 0 && d <= pack.reach && Math.abs(y * sim.cos(a) - x * sim.sin(a)) <= pack.width / 2;
  };
  b.effect('stampede', f, pack.gold, pack.reach, 0.42, { dx: a });
  const wolf = b.beasts.find(v => v.owner === f.id && v.beast === 'wolf');
  if (wolf) {
    wolf.hp = wolf.max;
    wolf.frenzy = 3;
    wolf.attack *= 0.5;
  }
  for (const v of b.enemies(f)) {
    if (!inside(v) || !b.clearLine(f, v) || !b.hit(v, f, 42, 0, f, true) || v.dead) continue;
    b.interrupt(v);
    for (let i = 0; i < 12; i++) {
      const next = offset(v, a, 8);
      if (b.blocks.some(o => touchRect(next, o, 17))) {
        b.hit(v, f, 17, 0, f, true);
        b.stagger(v, 0.75);
        break;
      }
      Object.assign(v, next);
    }
    b.free(v);
  }
  for (const u of b.units(f)) if (inside(u) && b.clearLine(f, u)) b.damageUnit(u, 42, f);
}
function track(b: Battle, v: Beast, f: Fighter) {
  // 只追主人已能看见的对手。卧底局只反击已交战目标，不读取身份或持件信息。
  const foes = b.targets(f).filter(o => distance(o, f) < pack.chase &&
    (!b.caseFile || ((f.combatUntil ?? 0) > b.time && f.combatTarget === (o.owner ?? o.id))));
  const target = closest(v, foes.filter(o => marked(b, o.id, f.team))) || closest(v, foes);
  const wolf = v.beast === 'wolf';
  const goal = target || offset(f, f.angle + Math.PI + v.id * 1.4, 43);
  v.think = 0.1;
  v.angle = angle(v, b.waypoint(v, goal));
  const move = distance(v, goal) > (target ? 32 : 25) ? 1 : 0;
  v.mx = sim.cos(v.angle) * move;
  v.my = sim.sin(v.angle) * move;
  if (!target || v.attack > 1e-8 || !b.clearLine(v, target, 12)) return;
  const pounce = wolf && !v.pounced && !v.root && marked(b, target.id, f.team);
  if (distance(v, target) > (pounce ? 136 : 58)) return;
  v.angle = angle(v, target);
  if (pounce) {
    v.pounced = true;
    Object.assign(v, offset(v, v.angle, Math.max(0, distance(v, target) - 32)));
    b.free(v);
  }
  if (b.hit(target, v, pounce ? 18 : wolf ? 6 : 4) && pounce) b.stagger(target, 0.4);
  v.attack = wolf ? (v.frenzy ? 0.3 : 0.6) : 0.9;
  b.effect('line', v, v.color, 4, 0.12, { to: { x: target.x, y: target.y } });
}
export function tickBeasts(b: Battle, dt: number) {
  for (const v of b.beasts) {
    if (v.dead) continue;
    const f = b.fighters[v.owner];
    if (f.dead || v.expires <= b.time + 1e-8) {
      removeBeast(b, v);
      continue;
    }
    for (const k of timers) v[k] = Math.max(0, v[k] - dt);
    v.frenzy = Math.max(0, v.frenzy - dt);
    if (!v.stun && (v.think -= dt) <= 1e-8) track(b, v, f);
    b.walk(v, dt);
  }
}

// 快照只携带战场可见状态，绝不发送索敌意图、路线或卧底身份。
export function beastView(v: Beast) {
  const { id, owner, beast, hp, x, y, vx, vy, angle, attack, frenzy, expires, stun, root, slow, flash } = v;
  return { id, owner, beast, hp, x, y, vx, vy, angle, attack, frenzy, expires, stun, root, slow, flash };
}
export type BeastView = ReturnType<typeof beastView>;
export function readPack(b: Battle, rows: BeastView[], hunts: Hunt[], moving: boolean) {
  const n = b.fighters.length;
  if (!Array.isArray(rows) || rows.length > n * 3 || !Array.isArray(hunts) || hunts.length > 6 * n * n)
    throw Error('Invalid pack');
  const ids = new Set(b.doubles.map(v => v.id));
  const counts = new Map<string, number>();
  const beasts = rows.map(row => {
    const { owner, beast, id, hp, x, y, vx, vy, angle, attack, frenzy, expires, stun, root, slow, flash } = row;
    const f = b.fighters[owner];
    const key = String(owner) + beast, count = (counts.get(key) ?? 0) + 1;
    if (!Number.isInteger(owner) || !f || (f.p !== CHARLOTTE && f.p !== 7) ||
        !(beast === 'wolf' || beast === 'tame') || count > (beast === 'wolf' ? 1 : 2) ||
        !Number.isSafeInteger(id) || id >= 0 || ids.has(id) || hp < 0 || hp > packHealth(f, beast) ||
        ![hp,x,y,vx,vy,angle,attack,frenzy,expires,stun,root,slow,flash].every(Number.isFinite))
      throw Error('Invalid beast');
    ids.add(id);
    counts.set(key, count);
    const old = b.beasts.find(o => o.id === id);
    const from = moving && old && distance(old, row) < 100 ? { x: old.x, y: old.y } : null;
    return {
      ...b.newSummon(f, { x, y }), owner, beast, id, hp, vx, vy, angle, attack, frenzy, expires, stun, root, slow, flash,
      max: packHealth(f, beast), team: f.team, color: beast === 'wolf' ? pack.gold : pack.green,
      name: beast === 'wolf' ? '狼王' : '驯兽', pounced: false, from, to: { x, y },
    };
  });
  b.hunts = hunts.map(({ team, target, until }) => {
    if (!Number.isInteger(team) || team < 0 || team >= n || !Number.isSafeInteger(target) ||
        target >= n || !Number.isFinite(until)) throw Error('Invalid mark');
    return { team, target, until };
  });
  b.beasts = beasts;
}
