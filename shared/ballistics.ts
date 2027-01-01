import { arenaLeft } from './world.ts';
import * as sim from './simulation/math.ts';
import type { Battle, Entity, Fighter, Point } from './battle';
import { WORLD } from './maps';
import { basicRange } from './powers';

export const muzzle = 18;
export const boltRadius = 6;
export const turretReach = 320;
export const projectileContact = (p: Point, shot: Point, r: number) =>
  sim.hypot(p.x - shot.x, p.y - shot.y) < 19 + r;
export const punchHalfAngle = Math.PI / 3;
export const melee = (p: number) => p === 21;
// Configured range is travel after spawning. The HUD measures from the actor.
export const basicReach = (p: number) => basicRange(p) + (melee(p) ? 0 : muzzle);
export const placementRange = 435;

// Sweep the same padded rectangles as the simulation, including the muzzle gap.
// dx/dy are a unit vector. The world edge stops the projectile centre.
export function trace(blocks: Entity[], from: Point, dx: number, dy: number, length: number, radius = boltRadius) {
  const edge = Math.min(
    dx > 0 ? (WORLD + arenaLeft(from.x) - from.x) / dx : dx < 0 ? (arenaLeft(from.x) - from.x) / dx : Infinity,
    dy > 0 ? (WORLD - from.y) / dy : dy < 0 ? -from.y / dy : Infinity,
  );
  let distance = Math.max(0, Math.min(length, edge));
  let wall: Entity | undefined;
  for (const block of blocks) {
    if (!(block.hp > 0)) continue;
    const x = block.x - from.x, y = block.y - from.y;
    const w = block.w / 2 + radius, h = block.h / 2 + radius;
    if (Math.abs(x) > w + distance || Math.abs(y) > h + distance) continue;
    if ((!dx && Math.abs(x) >= w) || (!dy && Math.abs(y) >= h)) continue;
    const ax = dx ? (x - w) / dx : -Infinity, bx = dx ? (x + w) / dx : Infinity;
    const ay = dy ? (y - h) / dy : -Infinity, by = dy ? (y + h) / dy : Infinity;
    const enter = Math.max(0, Math.min(ax, bx), Math.min(ay, by));
    const exit = Math.min(Math.max(ax, bx), Math.max(ay, by));
    if (exit > enter && enter <= distance) {
      distance = enter;
      wall = block;
    }
  }
  return { distance, wall, blocked: !!wall || edge <= length };
}

export function attackTarget(b: Battle, f: Fighter): Point | null {
  if (f.dead || f.blind > 0) return null;
  const reach = basicReach(f.p);
  function nearest(candidates: Entity[], units: boolean) {
    let best: Entity | null = null, limit = reach;
    for (const v of candidates) {
      const x = v.x - f.x, y = v.y - f.y, distance = sim.hypot(x, y);
      if (distance > limit || !distance || v.hidden || v.ghost || v.hp <= 0) continue;
      if (units && (b.concealed(v, f) || (v.core !== undefined && b.locked(v)))) continue;
      if (melee(f.p) ? !b.clearLine(f, v) : trace(b.blocks, f, x / distance, y / distance, distance).blocked) continue;
      best = v;
      limit = distance;
    }
    return best;
  }
  return nearest(b.targets(f), false) ?? nearest(b.units(f), true);
}
