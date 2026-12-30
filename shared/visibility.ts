import { arenaLeft } from './world.ts';
import { type Battle, type Entity, type Point, clamp } from './battle';
import { WORLD, viewWidth, viewHeight } from './maps';
import { worldView, recentEffects, fighterFields, type WorldFrame } from './snapshot';
import { eligiblePlayers, finalCamera } from './simulation/pace';

// One fixed camera per living teammate, independent of browser resolution and zoom.
function interest(game: Battle, slot: number) {
  const viewer = game.fighters[slot];
  const allied = (team: number) => team === viewer.team;
  const observers = game.fighters.filter(f => allied(f.team) && !f.dead);
  if (!observers.length) {
    const target = finalCamera(game, slot);
    if (target) observers.push(target);
  }
  const eyes = observers
    .map((f) => ({
      f,
      x: arenaLeft(f.x) + clamp(f.x - arenaLeft(f.x), viewWidth / 2, WORLD - viewWidth / 2),
      y: clamp(f.y, viewHeight / 2, WORLD - viewHeight / 2),
    }));
  const nearby = (p: Point, entity?: Entity) =>
    eyes.some(
      ({ x, y, f }) =>
        Math.abs(p.x - x) <= viewWidth / 2 &&
        Math.abs(p.y - y) <= viewHeight / 2 &&
        (!game.caseFile || game.caseFile.black <= game.time || Math.hypot(f.x - p.x, f.y - p.y) <= 200) &&
        (!entity || game.visible(entity, f)),
    );
  const actor = (v: Entity) => allied(v.team) || nearby(v, v);
  return { actor, allied, point: (p: Point) => nearby(p) };
}

// The local interpolated view must never write back into the simulation.
export function visibleFrame(game: Battle, clock: number, slot: number): WorldFrame {
  const frame = worldView(game, clock, slot);
  if (game.rank) return frame;
  const { actor, point, allied } = interest(game, slot);
  const state = frame.state;
  state.speedPlayers = eligiblePlayers(game);
  const seen = game.fighters.map(actor);
  const hidden = (owner: number | null) => owner != null && !seen[owner];
  frame.people = frame.people.map((row, i) => {
    const f = game.fighters[i];
    if (!seen[i]) {
      frame.stories[i] = { visited: 0, safe: 0, done: 0, actions: 0 };
      return [null, f.p, f.human, f.dead, f.kills, f.deaths, f.assists, Math.round(f.total)];
    }
    if (!allied(f.team)) {
      row.splice(-5, 5, 0, 0, 0, null, null);
      const windup = row[fighterFields.indexOf('windup')];
      if (windup && typeof windup === 'object' && 'aim' in windup) windup.aim = null;
    }
    return row;
  });
  frame.doubles = frame.doubles.filter((_, i) => actor(game.doubles[i]));
  frame.beasts = frame.beasts.filter((_, i) => actor(game.beasts[i]));
  const visibleIds = new Set([...frame.doubles, ...frame.beasts].map(v => v.id));
  frame.hunts = frame.hunts.filter(m => allied(m.team) && (m.target < 0 ? visibleIds.has(m.target) : seen[m.target]));
  frame.shots = frame.shots.filter(([x, y]) => point({ x, y }));
  // Some effects originate exactly at an actor even when that actor is concealed.
  const concealed = game.fighters.filter((f) => !seen[f.id] && point(f));
  const effectPoint = (p: Point) =>
    point(p) && !concealed.some((f) => Math.abs(f.x - p.x) < 0.01 && Math.abs(f.y - p.y) < 0.01);
  const effects = recentEffects(game);
  frame.fx = frame.fx.filter((e, i) => {
    const id = effects[i]?.subject;
    if (id != null && !(id < 0 ? visibleIds.has(id) : seen[id])) return false;
    // 接收方只知道自己是否参与了重击，不附带攻击者或受击者编号。
    if (e.type === 'heavy') e.personal = id === slot || effects[i]?.attacker === slot;
    if (e.type === 'elimination') e.personal = effects[i]?.attacker === slot;
    return effectPoint(e) && (!e.to || effectPoint(e.to));
  });
  frame.items = frame.items.filter(point);
  frame.fields = frame.fields.filter(point);
  state.camps = state.camps.filter(point);
  state.clouds = state.clouds.filter(point);
  state.grenades = state.grenades.filter(point);
  for (const g of state.grenades)
    if (hidden(g.owner) || !point({ x: g.ox, y: g.oy })) {
      g.ox = g.x;
      g.oy = g.y;
      delete g.owner;
    }
  if (frame.minions) frame.minions = frame.minions.filter((m) => allied(m.team) || point(m));
  if (state.delivery && hidden(state.delivery.owner)) {
    state.delivery.owner = -1;
    state.delivery.x = state.delivery.y = 0;
  }
  if (state.bomb) {
    delete state.bomb.from;
    if (hidden(state.bomb.owner)) {
      state.bomb.owner = -1;
      state.bomb.x = state.bomb.y = 0;
    }
  }
  if(state.gifts) {
    frame.giftTotals = frame.giftTotals?.map((v,i) => seen[i] ? v : { delivered: 0, dropped: 0 });
    state.gifts={...state.gifts,bags:state.gifts.bags.map((v,i)=>seen[i]?v:0),counts:state.gifts.counts.map((v,i)=>seen[i]?v:0)};
  }
  if (state.freight) {
    for (const q of state.freight.parcels)
      if (hidden(q.owner)) {
        q.owner = -1;
        q.x = q.y = 0;
        if (!q.stolen || q.hiddenUntil > game.time) q.lastPing = null;
      }
    state.freight.people.forEach((driver, i) => {
      if (!seen[i]) Object.assign(driver, { job: '', burst: 0, radar: 0, rush: 0, pass: 0, stall: 0 });
    });
  }
  const c = frame.caseFile;
  if (c) {
    for (const key of Object.keys(c.down)) if (!seen[+key]) delete c.down[key];
    c.bodies = c.bodies.filter(point);
    c.monsters = c.monsters.filter(point);
  }
  return frame;
}
