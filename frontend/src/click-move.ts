import type { Battle, Entity, Point } from '../../shared/battle.ts';
import { arenaLeft, walkRadius, worldSize } from '../../shared/world.ts';
import { blocks, clamp, clear, edgeX, edgeY, halfDeck, inside, L, midX, moveRadius, onBridge, R, rail } from '../../shared/city/map.ts';
import { carryingCity } from '../../shared/city/objectives.ts';

type Box = Point & { w: number; h: number };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const idle = { x: 0, y: 0 };
const arrived = 6;
const holdMs = 180;
const step = 36, side = worldSize / step;
const neighbors = [1, -1, side, -side, side + 1, side - 1, 1 - side, -1 - side];

// Search only if the direct segment is blocked. The bot planner stores routes
// on fighters and on Battle, so use a private grid for the current floor/bank.
function detour(from: Point, to: Point, walls: Box[], radius: number, bank: boolean) {
  const left = arenaLeft(from.x);
  const min = bank && from.x >= R ? R : left;
  const max = bank && from.x <= L ? L : left + worldSize;
  const point = (i: number) => ({ x: left + i % side * step, y: Math.floor(i / side) * step });
  const parent = new Int16Array(side * side);
  const queue = new Int16Array(parent.length);
  const low = (n: number) => Math.max(1, Math.ceil(n / step));
  const high = (n: number) => Math.min(side - 1, Math.floor(n / step));
  for (const w of walls) {
    const dx = w.w / 2 + radius + arrived, dy = w.h / 2 + radius + arrived;
    const first = low(w.x - left - dx), last = high(w.x - left + dx);
    for (let y = low(w.y - dy); y <= high(w.y + dy); y++)
      parent.fill(-1, y * side + first, y * side + last + 1);
  }
  const first = low(min - left), last = high(max - left);
  const available = (i: number) => i >= side && i < parent.length && i % side >= first && i % side <= last && parent[i] !== -1;
  // A player sliding against a wall can be closer to it than a grid centre.
  let start = -1, nearest = Infinity;
  for (let y = low(from.y - step * 2); y <= high(from.y + step * 2); y++)
    for (let x = low(from.x - left - step * 2); x <= high(from.x - left + step * 2); x++) {
      const i = y * side + x, p = point(i);
      const d = distance(p, from);
      if (available(i) && d < nearest && clear(from, p, walls, radius)) {
        start = i;
        nearest = d;
      }
    }
  if (start < 0) return;
  let best = start, end = 1;
  parent[start] = queue[0] = start;
  nearest = Infinity;
  for (let head = 0; head < end; head++) {
    const i = queue[head], p = point(i);
    const d = (p.x - to.x) ** 2 + (p.y - to.y) ** 2;
    if (d < nearest) {
      best = i;
      nearest = d;
      if (d < step * step && clear(p, to, walls, radius)) break;
    }
    for (const delta of neighbors) {
      const j = i + delta;
      if (!available(j) || parent[j]) continue;
      if (Math.abs(delta) !== 1 && Math.abs(delta) !== side) {
        const vertical = Math.sign(delta) * side;
        if (!available(i + vertical) || !available(j - vertical)) continue;
      }
      parent[j] = i;
      queue[end++] = j;
    }
  }
  // Skip all visible intermediate cells. Recheck the segment every frame so
  // a newly erected wall or a destroyed crate takes effect immediately.
  while (best !== start && !clear(from, point(best), walls, radius)) best = parent[best];
  return point(best);
}

const nearestLane = (mode: number, p: Point) =>
  Number(Math.abs(p.y - rail(mode, 1, p.x)) < Math.abs(p.y - rail(mode, 0, p.x)));
const carrying = (b: Battle) => !!b.city && !!carryingCity(b, b.me);

export class ClickMove {
  private press?: { at: number; screen: Point; dragging: boolean; seat: number; round: number; left: number };
  private goal?: Point;
  private corner?: Point;
  private deck?: { lane: number; offset: number };
  private progress?: Point & { at: number };
  private round?: number;
  private seat?: number;

  get target() {
    return this.goal;
  }

  clear() {
    this.press = undefined;
    this.resetGoal();
  }

  private resetGoal() {
    this.goal = this.corner = this.deck = this.progress = undefined;
  }

  begin(b: Battle, point: Point, screen: Point, now: number) {
    this.set(b, point);
    if (this.goal) this.press = {
      at: now, screen: { ...screen }, dragging: false, seat: b.me.id, round: b.round, left: arenaLeft(b.me.x),
    };
  }

  get pressed() {
    return !!this.press;
  }

  // Reproject even when the mouse is still, since the camera follows the player.
  follow(b: Battle, point: Point, screen: Point, now: number) {
    const press = this.press;
    if (!press) return;
    if (b.me.dead || b.rank || b.pauseRound || b.caseFile?.poll || b.me.id !== press.seat ||
        b.round !== press.round || arenaLeft(b.me.x) !== press.left) return this.clear();
    if (distance(screen, press.screen) > 4) press.dragging = true;
    if (!press.dragging && now - press.at < holdMs) return;
    if (this.goal && distance(point, this.goal) < 2) return;
    const corner = this.corner, previous = this.goal;
    this.update(b, point);
    // Keep a useful detour across small camera movements. A turn must discard it immediately.
    if (corner && previous && this.goal && distance(previous, this.goal) < 12) this.corner = corner;
  }

  release(now: number) {
    if (this.press && (this.press.dragging || now - this.press.at >= holdMs)) this.resetGoal();
    this.press = undefined;
  }

  set(b: Battle, point: Point) {
    this.clear();
    this.update(b, point);
  }

  private update(b: Battle, point: Point) {
    this.resetGoal();
    if (b.me.dead || b.rank || b.pauseRound || b.caseFile?.poll || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
    const left = arenaLeft(b.me.x);
    const p = { x: clamp(point.x, left, left + worldSize), y: clamp(point.y, 0, worldSize) };
    const heavy = carrying(b), radius = b.city ? moveRadius(heavy) : walkRadius;
    b.free(p, radius);
    if (b.city) {
      p.x = clamp(p.x, edgeX, worldSize - edgeX);
      p.y = clamp(p.y, edgeY, worldSize - edgeY);
      for (const w of blocks(heavy)) {
        if (inside(p, w, radius)) p.x = w.x + Math.sign(p.x - w.x || b.me.x - w.x || 1) * (w.w / 2 + radius);
      }
      if (onBridge(p.x)) {
        const lane = nearestLane(b.city.mode, p), y = rail(b.city.mode, lane, p.x);
        const offset = clamp(p.y - y, radius - halfDeck, halfDeck - radius);
        const bank = p.x < midX ? L : R;
        if (Math.abs(p.x - bank) < Math.abs(p.y - y - offset)) p.x = bank;
        else {
          this.deck = { lane, offset };
          p.y = y + offset;
        }
      }
    }
    this.goal = p;
    this.seat = b.me.id;
    this.round = b.round;
  }

  direction(b: Battle, now: number): Point {
    const f = b.me, goal = this.goal;
    if (!goal) return idle;
    const stop = () => {
      this.resetGoal();
      return idle;
    };
    if (f.dead || b.rank || b.pauseRound || b.caseFile?.poll || f.id !== this.seat ||
        b.round !== this.round || arenaLeft(f.x) !== arenaLeft(goal.x)) return stop();
    if (b.city && this.deck) goal.y = rail(b.city.mode, this.deck.lane, goal.x) + this.deck.offset;
    if (distance(f, goal) <= arrived) return stop();
    // Sparse remote samples can skip over the entire stopping circle.
    const prev = this.progress;
    if (prev) {
      const dx = f.x - prev.x, dy = f.y - prev.y, length = Math.hypot(dx, dy);
      const along = dx * (goal.x - prev.x) + dy * (goal.y - prev.y);
      if (length > arrived && length < 100 && along > 0 && along < length * length &&
          Math.abs(dx * (goal.y - prev.y) - dy * (goal.x - prev.x)) <= length * arrived) return stop();
    }
    if (!this.progress || distance(f, this.progress) > 8 || f.root || f.stun)
      this.progress = { x: f.x, y: f.y, at: now };
    else if (now - this.progress.at > 1200) return stop();

    let next = goal;
    if (b.city) {
      const mode = b.city.mode;
      if (onBridge(f.x)) {
        // The bridge already carries the player along its slope. Only steer
        // across the deck to change the lateral offset.
        if (!this.deck) return { x: goal.x <= L ? -1 : 1, y: 0 };
        const lane = b.city.players[f.id]?.lane ?? nearestLane(mode, f);
        const offset = f.y - rail(mode, lane, f.x);
        // At the Y junction vertical input switches exits, even when it is
        // only correcting a tiny lateral error. Coast until the rails split.
        if (mode === 2 && rail(mode, 0, f.x) === rail(mode, 1, f.x) &&
            rail(mode, 0, goal.x) !== rail(mode, 1, goal.x))
          return { x: Math.sign(goal.x - f.x), y: this.deck.lane === lane ? 0 : this.deck.lane ? 0.1 : -0.1 };
        if (this.deck.lane !== lane && rail(mode, lane, goal.x) !== rail(mode, this.deck.lane, goal.x))
          return { x: f.x < midX ? -1 : 1, y: 0 };
        return steer(goal.x - f.x, this.deck.offset - offset);
      }
      if (this.deck || (f.x <= L) !== (goal.x <= L)) {
        const bank = f.x <= L ? L : R;
        const lane = this.deck?.lane ?? nearestLane(mode, f);
        next = { x: bank, y: rail(mode, lane, bank) };
        if (distance(f, next) < arrived) return { x: bank === L ? 1 : -1, y: 0 };
      }
    }
    const heavy = carrying(b), radius = b.city ? moveRadius(heavy) : walkRadius;
    const walls: Box[] = b.blocks.filter((w): w is Entity & Box => w.hp > 0 && arenaLeft(w.x) === arenaLeft(f.x));
    if (b.city) walls.push(...blocks(heavy));
    if (clear(f, next, walls, radius)) this.corner = undefined;
    else {
      if (!this.corner || distance(f, this.corner) <= arrived || !clear(f, this.corner, walls, radius))
        this.corner = detour(f, next, walls, radius, !!b.city);
      if (!this.corner || distance(f, this.corner) <= arrived) return stop();
      next = this.corner;
    }
    return steer(next.x - f.x, next.y - f.y);
  }
}

// Slow down within the last few frames so a delayed input sample does not
// alternate the heading around the destination.
function steer(x: number, y: number): Point {
  const scale = Math.max(32, Math.hypot(x, y));
  return { x: x / scale, y: y / scale };
}
