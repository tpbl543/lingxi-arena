import type { Battle, Fighter, Entity, Point } from '../../../shared/battle';
import { viewWidth } from '../../../shared/maps';
import { onlineLimit, practiceLimit } from '../../../shared/simulation/pace';
import type { motion } from './skins';
import { basic, circle, glow, path, WHITE } from './brush';

type Step = ReturnType<typeof motion>;
type Camera = Point & { viewer: Fighter };
type Body = Point & {
  step: Step; vx: number; vy: number; attack: number; flash: number; invis: number;
};
type Snapshot = Point & {
  time: number; at: number; viewer: Fighter; bodies: Map<number, Body>; shots: Map<Entity, Entity>;
};
type Finish = Point & { text: string; blast: boolean; victim?: number };
export type Cut = {
  time: number; focus: Point; viewer: Fighter; zoom: number; impact: number; target: Finish;
  actors: Fighter[]; poses: Map<number, Step>; shots: Entity[];
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < 85;
const maxGap = 240;
const replaySeconds = .24;
export const leadMs = 780;
export const holdMs = 2000;
// Keep the impact flash short even while the KO title holds on screen.
const impactMs = 1050;

function recent(b: Battle, last: Snapshot, now: number) {
  // A catch-up or a reconnect may jump the simulation clock in a single draw.
  const limit = b.online ? onlineLimit : practiceLimit;
  return now - last.at <= maxGap && b.time >= last.time && b.time - last.time <= limit * maxGap / 1000;
}

export function endingText(b: Battle) {
  if (b.winner === -1) return '平局';
  if (b.reason === '引爆成功' || b.reason?.endsWith('站爆炸')) return '引爆成功';
  if (b.reason === '摧毁核心') return '核心摧毁';
  if (b.reason === '拆除成功' || b.reason === '守住据点') return b.reason;
  if (b.mode === 'duel' && b.me.dead) return '被 KO';
  return 'KO';
}

function decisiveMoment(b: Battle, last: Snapshot): Finish {
  const text = endingText(b);
  if (text === '引爆成功') {
    const { x, y, site } = b.bomb;
    if (site >= 0) return { x, y, blast: true, text };
  }
  if (text === '核心摧毁') {
    const core = b.towers.find(t => t.core && t.hp <= 0);
    if (core) return { x: core.x, y: core.y, blast: true, text };
  }
  // A score, a timeout or an off-screen kill keeps the last visible camera.
  const scene = { x: last.x, y: last.y, text, blast: false };
  if (b.winner === -1 || (b.mode !== 'duel' && b.mode !== 'solo' && !b.reason?.includes('全灭'))) return scene;
  // Result packets can include the whole roster. A slot must already be on
  // screen before the kill. Never use a revealed final position as the focus.
  const hits = b.fx.filter(e => e.type === 'elimination' && e.d - e.life < .16);
  let victim: number | undefined;
  for (const [id, pose] of last.bodies) {
    if (id < 0 || !b.fighters[id]?.dead) continue;
    if (id !== b.me.id && !hits.some(e => (e.subject == null || e.subject === id) && near(pose, e))) continue;
    victim = id;
    if (id === b.me.id) break;
  }
  if (victim == null) return scene;
  const { x, y } = last.bodies.get(victim)!;
  return { x, y, victim, text: victim === b.me.id ? '被 KO' : 'KO', blast: false };
}

// Bounded draw samples, not simulation snapshots. No canvas copies or new network data.
export class FinalMoments {
  private game?: Battle;
  private round = -1;
  private frames: Snapshot[] = [];

  clear() {
    this.frames.length = 0;
    this.game = undefined;
  }

  record(b: Battle, camera: Camera, now: number, inView: (x: number, y: number, r: number) => boolean) {
    const last = this.frames.at(-1);
    if (this.game !== b || this.round !== b.round || !last || last.viewer !== camera.viewer || !recent(b, last, now)) {
      this.clear();
      this.game = b;
      this.round = b.round;
    } else if (now - last.at < 32) return;
    const shots = new Map<Entity, Entity>();
    for (const q of b.shots) {
      if (!inView(q.x, q.y, q.r)) continue;
      const { x, y, vx, vy, r, color, type } = q;
      shots.set(q, { x, y, vx, vy, r, color, type });
      if (shots.size >= 96) break;
    }
    const bodies = new Map<number, Body>();
    const { x, y, viewer } = camera;
    this.frames.push({ time: b.time, at: now, x, y, viewer, shots, bodies });
    while (this.frames.length > 9 || now - this.frames[0].at > 270 ||
      (this.frames.length > 2 && this.frames[1].time <= b.time - replaySeconds)) this.frames.shift();
    return (f: Fighter, step: Step) => {
      const { x, y, vx, vy, attack, flash, invis } = f;
      bodies.set(f.id, { step, x, y, vx, vy, attack, flash, invis });
    };
  }

  finish(b: Battle, now: number) {
    const frames = this.frames.splice(0);
    const last = frames.at(-1);
    if (!b.rank || b.pauseRound || this.game !== b || this.round !== b.round || !last || !recent(b, last, now)) return;
    const target = decisiveMoment(b, last);
    const lead = leadMs, duration = lead + holdMs;
    // Rewind at most a quarter of a simulated second even in accelerated practice.
    const first = frames[0], next = frames[1];
    const from = next && last.time - first.time > replaySeconds
      ? mix(first.at, next.at, (last.time - replaySeconds - first.time) / (next.time - first.time))
      : first.at;
    // Distant objectives can even be on a different floor in Dispatch. Cut
    // straight there instead of panning through other parts of the arena.
    const distant = target.blast && Math.hypot(last.x - target.x, last.y - target.y) > viewWidth;
    const sample = (elapsed: number): Cut => {
      const approach = Math.min(1, elapsed / lead);
      const impact = Math.min(1, (elapsed - lead) / impactMs);
      const at = mix(from, last.at, approach);
      let i = 0;
      while (i + 1 < frames.length && frames[i + 1].at <= at) ++i;
      const a = frames[i], z = frames[i + 1] ?? a;
      const u = (at - a.at) / Math.max(1, z.at - a.at);
      const actors: Fighter[] = [], shots: Entity[] = [];
      const poses = new Map<number, Step>();
      for (const [id, source] of a.bodies) {
        if (id === target.victim && impact >= .12) continue;
        const next = z.bodies.get(id);
        const end = next && near(source, next) ? next : source;
        const { step } = source;
        // The model renderer keeps pose caches by unit. Only move a temporary
        // drawing proxy, leaving simulation objects and the model key intact.
        const unit: Fighter = Object.create(step.unit);
        Object.assign(unit, {
          x: mix(source.x, end.x, u), y: mix(source.y, end.y, u), vx: source.vx, vy: source.vy,
          attack: source.attack, invis: source.invis, dead: false,
          flash: id === target.victim && impact >= 0 ? 1 : source.flash,
        });
        actors.push(unit);
        if (source === end) poses.set(id, step);
        else {
          const nextStep = end.step;
          const yaw = nextStep.pose.heading - step.pose.heading;
          poses.set(id, { ...step, dist: mix(step.dist, nextStep.dist, u), pose: {
            ...step.pose,
            time: mix(step.pose.time, nextStep.pose.time, u),
            heading: step.pose.heading + Math.atan2(Math.sin(yaw), Math.cos(yaw)) * u,
            stride: mix(step.pose.stride, nextStep.pose.stride, u),
            strike: mix(step.pose.strike, nextStep.pose.strike, u),
          } });
        }
      }
      if (impact < 0) for (const [q, p] of a.shots) {
        const end = z.shots.get(q) ?? p;
        shots.push({ ...p, x: mix(p.x, end.x, u), y: mix(p.y, end.y, u) });
      }
      const push = 1 - (1 - approach) ** 2;
      const focus = distant ? target : {
        x: mix(mix(a.x, z.x, u), target.x, push),
        y: mix(mix(a.y, z.y, u), target.y, push),
      };
      return { time: mix(a.time, z.time, u), viewer: last.viewer, focus, actors, poses, shots, target, impact,
        zoom: 1 + .38 * push + (impact >= 0 ? .09 * (1 - impact) ** 3 : 0) };
    };
    return { target, lead, duration, sample };
  }
}

export function paintImpact(c: CanvasRenderingContext2D, cut: Cut, depth: boolean) {
  const { target, impact } = cut;
  if (impact < 0 || impact >= 1 || (!target.blast && target.victim == null)) return;
  const wave = 1 - (1 - impact) ** 3;
  const radius = (target.blast ? 224 : 116) * wave;
  const color = target.blast ? '#ffab4c' : '#ffdb71';
  c.save();
  c.translate(target.x, target.y - (depth && !target.blast ? 42 : 0));
  c.globalAlpha *= 1 - impact ** 2;
  circle(c, 0, 0, 12 + radius, null, WHITE, 2 + 5 * (1 - wave));
  circle(c, 0, 0, 9 + radius * .72, null, color, 3);
  if (!basic(c)) {
    glow(c, 0, 0, 40 + radius, color + 'b0');
    glow(c, 0, 0, (target.blast ? 145 : 68) * (1 - wave), '#fff7d8');
    for (let i = 0; i < 18; i++) {
      c.rotate(2.4);
      const tip = (20 + radius) * (.74 + (i % 5) * .18);
      path(c, [tip, 0, tip * (.5 + wave * .44), -3, tip * .79, 3], i % 3 ? color : WHITE);
    }
  }
  c.restore();
}
