import type { Battle, Fighter, Point } from '../battle.ts';
import { WORLD } from '../maps.ts';
import * as port from './map.ts';

// The AI clearance graph uses port-local points. All Battle objects, targeting,
// overlays and the minimap use the same world-space translation.
export const { x: west, y: north } = port.portOrigin(WORLD);
export const east = west + port.W, south = north + port.H;
export const L = west + port.L, R = west + port.R;
export const midX = west + port.midX, mid = north + port.mid;
export const lanes = port.lanes.map(y => north + y);
export const { halfDeck, bridgeNames } = port;
export const face = (team: number, x: number) => west + port.face(team, x - west);
export const onBridge = (x: number) => port.onBridge(x - west);
export const rail = (mode: number, lane: number, x: number) => north + port.rail(mode, lane, x - west);
const world = <T extends Point>(p: T) => ({ ...p, x: p.x + west, y: p.y + north });
export const gates = port.gates.map(world), prisons = port.prisons.map(world);
export const water = port.water.map(world), footways = port.footways.map(world);
const noTower = [...water, ...footways];

export function citySpawn(b: Battle, f: Fighter) {
  const role = Math.floor(f.id / 2);
  const lane = role === 1 || role === 4 ? 1 : 0;
  if (b.city) b.city.players[f.id].lane = lane;
  return {
    x: face(f.team, west + (role < 2 ? 418 : 240)),
    y: role === 2 ? mid : lanes[lane],
  };
}

function wallAt(b: Battle, x: number, y: number, r: number) {
  return b.blocks.some(o => o.hp > 0 && Math.abs(x - o.x) < o.w / 2 + r && Math.abs(y - o.y) < o.h / 2 + r);
}

export function cityCanCarry(b: Battle, f: Fighter) {
  const r = port.moveRadius(true);
  return f.id >= 0 && !wallAt(b, f.x, f.y, r) && !noTower.some(o => port.inside(f, o, r));
}

function closestLane(mode: number, x: number, y: number) {
  return Number(Math.abs(y - rail(mode, 1, x)) < Math.abs(y - rail(mode, 0, x)));
}

// Summons can be created at a skill target in open water. Move just the new
// body onto a bank or deck, without altering the aim or restricting projectiles.
function land(b: Battle, f: Fighter, lane: number) {
  f.x = port.clamp(f.x, west + port.edgeX, east - port.edgeX);
  f.y = port.clamp(f.y, north + port.edgeY, south - port.edgeY);
  const r = port.moveRadius(false);
  if (onBridge(f.x)) {
    const y = rail(b.city!.mode, lane, f.x);
    const deck = port.clamp(f.y, y - halfDeck + r, y + halfDeck - r);
    const bank = f.x < midX ? L : R;
    if (Math.abs(f.x - bank) < Math.abs(f.y - deck)) f.x = bank;
    else f.y = deck;
  }
  for (const o of water) {
    if (port.inside(f, o, r)) f.x = o.x + Math.sign(f.x - o.x || 1) * (o.w / 2 + r);
  }
  b.free(f);
}

export function constrainCity(b: Battle, f: Fighter, prevX?: number, prevY?: number) {
  const city = b.city!;
  const player = city.players[f.id];
  if (prevX == null || prevY == null) {
    const lane = closestLane(city.mode, f.x, f.y);
    land(b, f, lane);
    if (player) player.lane = lane;
    else f.cityLane = lane;
    return;
  }
  const dx = f.x - prevX, dy = f.y - prevY;
  if (!dx && !dy) return;
  const heavy = f.id >= 0 && city.towers.some(t => t.carrier === f.id);
  const lane = player?.lane ?? f.cityLane ?? closestLane(city.mode, prevX, prevY);
  const p = { x: prevX - west, y: prevY - north, lane };
  const blocked = (v: Point, r: number) => wallAt(b, v.x + west, v.y + north, r);
  // Subdivide forced movement so a single cast cannot bypass an entire canal.
  const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 12);
  for (let i = 0; i < steps; i++) port.advance(p, dx / steps, dy / steps, city.mode, heavy, blocked);
  f.x = p.x + west;
  f.y = p.y + north;
  if (player) player.lane = p.lane;
  else f.cityLane = p.lane;
}

export function switchCityBridge(b: Battle) {
  const city = b.city!;
  const shift = (p: Point, lane: number) => {
    if (onBridge(p.x)) p.y += rail(city.next, lane, p.x) - rail(city.mode, lane, p.x);
  };
  for (const f of b.fighters) {
    shift(f, city.players[f.id].lane);
    f.route = null;
  }
  for (const f of [...b.doubles, ...b.beasts]) {
    f.cityLane ??= closestLane(city.mode, f.x, f.y);
    shift(f, f.cityLane);
  }
  for (const t of city.towers) shift(t, t.lane);
  city.mode = city.next;
}
