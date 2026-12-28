import { escortStep, waypoint } from './route';
import {
  bushes,
  blocks,
  clear,
  cover,
  dist,
  face,
  gates,
  inside,
  L,
  lanes,
  mid,
  midX,
  move,
  moveRadius,
  onBridge,
  prisons,
  R,
  rail,
  type Point,
  type TrackPoint,
} from './map';
export const hz = 60,
  maxTicks = 480 * hz,
  goal = 6,
  fighterHealth = 120,
  towerHealth = 100,
  crateHealth = 60,
  towerRange = 254,
  hitTicks = 11,
  dashCooldown = 4 * hz,
  reach = 112,
  seatRadius = 106;
export const orders = ['双路分推', '集中上路', '集中下路', '留塔防守', '绕后夺塔'];
export const awards = { deployments: 2, captures: 1 } as const;
export type Input = { order?: number; x: number; y: number; use: boolean; attack: boolean; dash: boolean; aim?: Point };
export const idle: Input = { x: 0, y: 0, use: false, attack: false, dash: false };
export type Fighter = TrackPoint & {
  readonly max: number;
  id: number;
  team: number;
  hp: number;
  dead: number;
  cool: number;
  dash: number;
  guard: number;
  hold: number;
  focus: number;
  pressed: boolean;
  route: Point;
  routeAt: number;
  stride: number;
  moving: boolean;
  angle: number;
  reveal: number;
};
export type Tower = TrackPoint & {
  readonly max: number;
  id: number;
  team: number;
  carrier: number;
  hp: number;
  down: number;
  stolen: boolean;
  back: number;
  lock: number;
  cool: number;
  scoreTime: number;
};
type Effect = Point & { to: Point; team: number; until: number; amount: number };
export type Difficulty = 'practice' | 'easy' | 'normal';
export type Match = {
  tick: number;
  mode: number;
  next: number;
  switchAt: number;
  seed: number;
  level: Difficulty;
  order: number;
  players: Fighter[];
  towers: Tower[];
  walls: ((typeof cover)[number] & { hp: number })[];
  scores: number[];
  // Public team totals, updated only on a successful bank. Restored with
  // the offline match; never used to decide movement, targeting or victory.
  objectives: { deployments: number; captures: number }[];
  effects: Effect[];
  notice: string;
  until: number;
};
const home = (id: number) => ({ x: face(id >> 1, 515), y: lanes[id % 2], lane: id % 2 });
function faction(id: number) {
  return id < 6 ? Math.floor(id / 3) : Number(id >= 8);
}
const spawn = (id: number) => ({
  x: face(faction(id), id >= 6 ? 240 : id % 3 === 2 ? 250 : 418),
  y: id >= 6 ? lanes[id % 2] : [...lanes, mid][id % 3],
  lane: id % 3 === 1 ? 1 : 0,
});
export function match(level: Difficulty = 'easy', seed = 1, size: 3 | 5 = 3): Match {
  const s: Match = {
    level,
    order: 0,
    seed,
    tick: 0,
    mode: 0,
    next: 1,
    switchAt: 0,
    scores: [0, 0],
    objectives: [0, 1].map(() => ({ deployments: 0, captures: 0 })),
    notice: '',
    until: 0,
    effects: [],
    walls: cover.map((w) => ({ ...w, hp: crateHealth })),
    players: [],
    towers: [],
  };
  for (let id = 0; id < size * 2; id++) {
    const team = faction(id);
    s.players.push({
      ...spawn(id),
      id,
      team,
      max: fighterHealth,
      hp: fighterHealth,
      dead: 0,
      cool: 0,
      dash: 0,
      guard: 0,
      hold: 0,
      focus: -1,
      pressed: false,
      route: spawn(id),
      routeAt: 0,
      stride: 0,
      moving: false,
      angle: team ? Math.PI : 0,
      reveal: 0,
    });
  }
  for (let id = 0; id < 4; id++)
    s.towers.push({
      ...home(id),
      id,
      team: id >> 1,
      max: towerHealth,
      hp: towerHealth,
      carrier: -1,
      down: 0,
      stolen: false,
      back: 0,
      lock: 0,
      cool: 0,
      scoreTime: 0,
    });
  schedule(s);
  return s;
}
function schedule(s: Match) {
  s.seed = (Math.imul(1664525, s.seed) + 1013904223) >>> 0;
  s.switchAt = s.tick + (25 + (s.seed % 11)) * hz;
  s.next = (s.mode + 1 + ((s.seed >>> 18) & 1)) % 3;
}
export function switchBridge(s: Match) {
  for (const o of [...s.players, ...s.towers])
    if (onBridge(o.x)) {
      o.y += rail(s.next, o.lane, o.x) - rail(s.mode, o.lane, o.x);
    }
  s.mode = s.next;
  schedule(s);
}
export const carried = (s: Match, p: Fighter) => s.towers.find((t) => t.carrier === p.id);
export const finished = (s: Match) => s.tick >= maxTicks || Math.max(...s.scores) >= goal;
export const hidden = (p: Fighter) => !p.reveal && bushes.some((b) => inside(p, b));
export const visible = (s: Match, p: Fighter, team: number) =>
  !p.dead &&
  (p.team === team ||
    !hidden(p) ||
    !!carried(s, p) ||
    s.players.some((o) => o.team === team && !o.dead && dist(o, p) < 115));
export const seats = (t: Tower) => (t.stolen ? [prisons[1 - t.team]] : gates.filter((g) => g.team !== t.team));
export const nearest = <T extends Point>(p: Point, list: T[]) =>
  list.reduce<T | undefined>((a, b) => (!a || dist(p, b) < dist(p, a) ? b : a), undefined);
export const placed = (t: Tower) => seats(t).some((g) => dist(g, t) <= seatRadius);
export const waitFor = (p: Fighter, t: Tower) =>
  p.team !== t.team ? (t.stolen ? 0 : 3 * hz) : t.stolen ? 1.5 * hz : 0;
export const scoreWait = (t: Tower) => (t.stolen ? 5 : 8) * hz;
export function available(s: Match, p: Fighter) {
  if (p.dead || [...blocks(true), ...s.walls].some((b) => inside(p, b, moveRadius(true)))) return;
  return nearest(
    p,
    s.towers.filter(
      (t) =>
        !t.back &&
        dist(p, t) <= reach &&
        clear(p, t, [...s.walls, ...blocks(true)]) &&
        (t.team === p.team
          ? t.stolen || (!t.down && t.carrier < 0)
          : !t.lock && (!!t.down || t.stolen) && t.carrier < 0),
    ),
  );
}
function drop(t: Tower) {
  t.carrier = -1;
  t.cool = 70;
}
function interact(s: Match, p: Fighter, use: boolean) {
  const t = carried(s, p);
  if (t) {
    if (use && !p.pressed) drop(t);
    p.hold = 0;
  } else {
    const target = use ? available(s, p) : undefined;
    if (!target || target.id !== p.focus) p.hold = 0;
    p.focus = target?.id ?? -1;
    if (target) {
      const need = waitFor(p, target);
      if (need) p.reveal = 30;
      if (need ? ++p.hold >= need : !p.pressed) {
        p.routeAt = 0;
        target.stolen = target.team !== p.team;
        target.carrier = p.id;
        target.down = 0;
        if (need) target.hp = Math.max(target.hp, 55);
        target.scoreTime = 0;
        p.hold = 0;
        if (need && !target.stolen) target.lock = hz * 10;
      }
    }
  }
  p.pressed = use;
}
function announce(s: Match, msg: string) {
  s.notice = msg;
  s.until = s.tick + 140;
}
function bank(s: Match, t: Tower) {
  const team = t.stolen ? 1 - t.team : t.team,
    objective = t.stolen ? 'captures' : 'deployments',
    points = awards[objective];
  s.objectives[team][objective]++;
  s.scores[team] += points;
  announce(s, (team ? '红方' : '蓝方') + (t.stolen ? '俘获敌塔' : '部署成功') + ' +' + points);
  drop(t);
  t.back = (t.stolen ? 15 : 10) * hz;
  t.scoreTime = 0;
}
export const fireDelay = (p: Fighter, level: Difficulty) => !p.id ? 20 : level === 'easy' && p.team ? 34 : 25;

function shoot(s: Match, p: Tower | Fighter, aim?: Point) {
  const isTower = 'carrier' in p,
    range = isTower ? towerRange : 314;
  const enemy = s.players.filter(
    (o) => o.team !== p.team && visible(s, o, p.team) && !o.guard && dist(p, o) <= range && clear(p, o, s.walls),
  );
  const towers = s.towers.filter(
    (t) =>
      !isTower &&
      !t.down &&
      !t.back &&
      (t.stolen ? 1 - t.team : t.team) !== p.team &&
      dist(p, t) <= range &&
      clear(p, t, s.walls),
  );
  const crates = s.walls.filter(
    (w) =>
      !isTower &&
      w.kind === 'crate' &&
      dist(p, w) <= range &&
      clear(
        p,
        w,
        s.walls.filter((b) => b !== w),
      ),
  );
  const target =
    (aim &&
      nearest(
        aim,
        [...enemy, ...towers, ...crates].filter((o) => dist(aim, o) < 100),
      )) ||
    nearest(p, enemy) ||
    nearest(p, towers) ||
    (aim || !p.id ? nearest(p, crates) : undefined);
  if (!target) return;
  const amount = isTower ? 14 : 'carrier' in target ? 13 : 16;
  if (isTower) {
    for (const other of s.towers)
      if (other.team === p.team && other !== p && !other.back && dist(other, p) < 180) other.cool = 57;
  }
  p.cool = isTower ? 57 : fireDelay(p, s.level);
  if (!isTower) {
    p.angle = Math.atan2(target.y - p.y, target.x - p.x);
    p.reveal = 52;
    p.guard = 0;
  }
  s.effects.push({ x: p.x, y: p.y, to: { x: target.x, y: target.y }, team: p.team, amount, until: s.tick + hitTicks });
  target.hp = Math.max(0, target.hp - amount);
  if (target.hp) return;
  if ('dead' in target) {
    target.dead = 6 * hz;
    target.hold = 0;
    const t = carried(s, target);
    if (t) drop(t);
  } else if ('carrier' in target) {
    drop(target);
    target.down = 10 * hz;
    target.stolen = false;
    target.scoreTime = 0;
  } else s.walls.splice(s.walls.indexOf(target), 1);
}
// Route through a clear bank corridor, never aim directly across the water.
function steer(s: Match, p: Fighter, d: TrackPoint | Point, heavy: boolean) {
  const side = p.x > midX ? 1 : 0;
  let a = d;
  if (onBridge(p.x)) {
    p.routeAt = 0;
    if (onBridge(d.x) && 'lane' in d && d.lane !== p.lane && s.mode !== 2) {
      return { x: p.x < midX ? -1 : 1, y: 0 };
    }
    return { x: Math.sign(d.x - p.x), y: Math.abs(d.x - p.x) < 85 ? Math.sign(d.y - p.y) : 0 };
  }
  if (onBridge(d.x) || (d.x > midX ? 1 : 0) !== side) {
    const lane = onBridge(d.x) && 'lane' in d ? (side && s.mode === 1 ? 1 - d.lane : d.lane) : Number(p.y > mid);
    const gate = { x: side ? R : L, y: lanes[lane] };
    if (dist(p, gate) < 36) return { x: side ? -1 : 1, y: 0 };
    a = gate;
  }
  if (s.tick >= p.routeAt || dist(p, p.route) < 8) {
    p.route = waypoint(side, p, a, heavy, s.walls);
    p.routeAt = s.tick + 20;
  }
  return { x: p.route.x - p.x, y: p.route.y - p.y };
}
function bot(s: Match, p: Fighter): Input {
  const role = p.id >= 6 ? 3 + (p.id % 2) : p.id % 3,
    t = carried(s, p),
    local = available(s, p);
  const ours = s.towers.filter((o) => o.team === p.team && !o.back);
  const threat = nearest(
    p,
    s.towers.filter(
      (o) =>
        !o.back &&
        ((o.team !== p.team && !o.stolen && face(p.team, o.x) < midX + 140) || (o.team === p.team && o.stolen)),
    ),
  );
  let dest: Point;
  const input = { ...idle, attack: true };
  const order = p.team ? 0 : s.order;
  const reserve = (order === 3 || order === 4) && role === 1;
  const raid = order === 4 && role !== 0;
  const raidTarget = nearest(
    p,
    s.towers.filter((o) => o.team !== p.team && !o.back && !o.stolen),
  );
  if (reserve && t && !t.stolen) return { ...input, use: !p.pressed };
  if (raid && raidTarget) input.aim = raidTarget;
  if (t) {
    dest = nearest(p, seats(t))!;
    if (!p.team && !t.stolen && p.x < L && (order === 1 || order === 2) && Math.abs(p.y - lanes[order - 1]) > 65) {
      dest = { x: L - 72, y: lanes[order - 1] };
    }
    if (placed(t)) return input;
  } else if (local && (local.team !== p.team || local.stolen || (!reserve && role < 2 && local.id % 2 === role))) {
    return { ...input, use: true };
  } else {
    const mine = ours.find((o) => o.id % 2 === role && !o.down && o.carrier < 0);
    const escort = ours.find((o) => o.carrier >= 0 && !o.stolen);
    const disabled = nearest(
      p,
      s.towers.filter((o) => o.team !== p.team && o.down && !o.lock && !o.back),
    );
    const guard = { x: face(p.team, 1080), y: lanes[role % 2] };
    const reinforce = role >= 3 ? ours.find((o) => o.id % 2 === role - 3 && !o.back) : escort;
    dest =
      disabled ??
      (raid && raidTarget ? raidTarget : reserve ? (threat ?? guard) : (mine ?? threat ?? reinforce ?? guard));
    if (role >= 2 && reinforce && dest === reinforce && !reinforce.stolen && !reinforce.down) {
      const follow = escortStep(p, reinforce, p.team, role === 2, s.walls);
      if (follow) {
        p.routeAt = 0;
        return { ...input, ...follow };
      }
    }
    if (
      raid &&
      raidTarget &&
      face(p.team, p.x) < L &&
      role === 2 &&
      raidTarget.x > midX &&
      Math.abs(p.y - lanes[0]) > 60
    )
      dest = { x: L - 72, y: lanes[0] };
    if (dist(p, dest) < 65 && !('carrier' in dest && !local)) return input;
  }
  return { ...input, ...steer(s, p, dest, !!t) };
}
export function step(s: Match, input: Input) {
  if (finished(s)) return;
  s.tick++;
  if (input.order != null && orders[input.order] && s.order !== input.order) {
    s.order = input.order;
    for (const p of s.players) p.routeAt = 0;
  }
  s.effects = s.effects.filter((e) => e.until > s.tick);
  if (s.tick === s.switchAt) switchBridge(s);
  // Resolve the respawn clock before any seat can attack this step.
  for (const p of s.players)
    if (p.dead && !--p.dead) Object.assign(p, spawn(p.id), { hp: p.max, guard: 120, pressed: false, routeAt: 0 });
  for (const p of s.players) {
    if (p.dead) continue;
    if (p.id && s.level === 'practice') {
      p.guard = 0;
      continue;
    }
    const i = p.id ? bot(s, p) : input;
    for (const key of ['cool', 'dash', 'guard', 'reveal'] as const) if (p[key]) p[key]--;
    interact(s, p, i.use);
    const t = carried(s, p);
    const x = p.x,
      y = p.y,
      len = Math.hypot(i.x, i.y);
    if (len) {
      const passing = t && s.towers.some((o) => o !== t && !o.back && dist(p, o) < 85);
      const speed = (230 / hz) * (passing ? 0.58 : 1) * (t ? (t.stolen ? 0.6 : 0.74) : 1);
      if (i.dash && !p.dash && !t) p.dash = dashCooldown;
      const n = p.dash > dashCooldown - 9 && !t ? 4 : 1;
      for (let k = 0; k < n; k++) move(p, (i.x / len) * speed, (i.y / len) * speed, s.mode, s.walls, !!t);
    }
    p.moving = dist(p, { x, y }) > 0.1;
    if (p.moving) {
      p.stride += dist(p, { x, y }) * 0.072;
      if (p.cool < 12) p.angle = Math.atan2(p.y - y, p.x - x);
    }
    if (t) {
      t.x = p.x;
      t.y = p.y;
      t.lane = p.lane;
    }
    if (i.attack && !p.cool && !p.hold) shoot(s, p, i.aim);
    if (face(p.team, p.x) < 270 && s.tick % 12 === 0) p.hp = Math.min(p.max, p.hp + 2);
  }
  for (const o of s.towers) if (o.cool) o.cool--;
  for (const t of s.towers) {
    if (t.back) {
      if (!--t.back) Object.assign(t, home(t.id), { hp: t.max, stolen: false, lock: 10 * hz, cool: 60 });
      continue;
    }
    if (t.lock && !t.down) t.lock--;
    if (t.down) {
      if (!--t.down) {
        t.hp = t.max;
        t.lock = 10 * hz;
      }
      continue;
    }

    if (t.carrier < 0 && !t.stolen && !t.cool && !placed(t)) shoot(s, t);
    if (placed(t)) {
      if (++t.scoreTime >= scoreWait(t)) bank(s, t);
    } else t.scoreTime = 0;
  }
}
