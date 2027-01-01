import { canFinish, defend, guardOrder, kite, screened, withdraw } from './tower-bot.ts';
import { towerDraft, towerShooter } from './tower-draft.ts';
import { roundMode } from './modes.ts';
import { arenaLeft, walkRadius } from './world.ts';
import { shopOrder, type Receipts } from './shop.ts';
import { attackRate, dressFighter, healing, heroDamage } from './traits.ts';
import { resetPace, stepsFor, type Holds } from './simulation/pace.ts';
import * as sim from './simulation/math.ts';
import { Streams } from './simulation/random.ts';
import { chainWindow, checkDodge, checkProjectile, defeat, type KillNews } from './feedback.ts';
import { beginCast, release } from './skill-effects.ts';
import { onDefeat } from './career.ts';
import { boltRadius, melee, muzzle, placementRange, projectileContact, punchHalfAngle, trace } from './ballistics.ts';
import { combatProfile } from './bot-combat.ts';
import { teammateFocus } from './objective-ai.ts';
import { capacity, type Mode, type Config, type Input } from './protocol.ts';
import { hasShop } from './modes.ts';
import { type Double, UDON, copies, dismiss, exchange, shatter, split, tickDoubles } from './doubles.ts';
type Point = { x: number; y: number };
type Card = (typeof import('./powers.ts').CAST)[number];
type Entity = Point & DynamicEntity;
// 技能和模式可附加临时状态。稳定字段在各实体上显式声明，网络消息单独定义。
type DynamicEntity = Record<string, any>;
type Tower = Point & {
  team: number;
  lane: number | null;
  hp: number;
  max: number;
  r: number;
  core: boolean;
  reload: number;
  minion?: false;
  spread?: number;
  guard?: number;
  pack?: Point & { cooldown: number };
};
export type { Point, Card, DynamicEntity, Tower, Entity, Fighter, MatchOptions };
type Fighter = Entity & {
  // Public opening selection. Trait affects simulation, skin only display and settlement.
  trait?: import('./skins.ts').Trait;
  skin?: number;
  delivered?: number;
  dodges?: number;
  reversals?: number;
  feat?: boolean;
  returnAt?: number;
  casting?: number;
  id: number;
  p: number;
  name: string;
  color: string;
  team: number;
  human: boolean;
  dead: boolean;
  hp: number;
  max: number;
  energy: number;
  charge: number;
  stock: number;
  gear: number[];
  cd: number[];
  angle: number;
  vx: number;
  vy: number;
  kx: number;
  ky: number;
  mx: number;
  my: number;
  aim: Point;
  // 仅模拟端使用，记录下一次允许判断弹道和改变绕行方向的时刻。
  nextEvade?: number;
  nextTurn?: number;
  kills: number;
  // 模拟端的公开战报判定，单次生命有效，快照只发送触发的表现。
  streak: number;
  chain: number;
  lastKill: number;
  evade: (Point & { until: number }) | null;
  deaths: number;
  assists: number;
  objectives: number;
  siegeDamage: number;
  towerTakes: number;
  total: number;
  gold: number;
  level: number;
  xp: number;
  cooling: number;
  dmg: number;
  regen: number;
  observed?: Map<number, number>;
  combatUntil?: number;
  combatTarget?: number;
  contributors: Record<number, number>;
  story: { visited: number; safe: number; actions: number; done: number };
  route: (Point & { goal: Point; until: number }) | null;
  cityLane?: number; // 迁城召唤物与分身的桥上轨道，不占玩家席位，随检查点恢复。
  beast?: 'wolf' | 'tame';
  // 仅兽群冲锋在蓄力时锁定公开方向，仍按席位裁剪原始瞄准点。
  windup: { heading?: number; left: number; power: number; aim: Point } | null;
};
type MatchOptions = Partial<Omit<Config, 'online'>> & {
  online?: boolean;
  loadout?: import('./traits.ts').Selection;
  openingCarrier?: number;
  client?: boolean;
  seed?: number;
};

import { WORLD, HALF, CENTER, arenas, spawns, laneY, gate, layout, duel } from './maps.ts';
import { type Beast, type Hunt, callWolf, clearPack, marked, removeBeast, scout, stampede, tame, tickBeasts } from './beasts.ts';
import { CHARLOTTE, MIRROR, needsEnemyTarget, skillTargetRange, baseMoveSpeed, basicRange, basicInterval, basicDamage, POWERS, LEVELS, UPGRADES } from './powers.ts';
import { initGifts, dropGifts, tickGifts, giftBot, type Gifts } from './gifts.ts';
import { citySpawn, constrainCity } from './city/arena.ts';
import { cityBot } from './city/bot.ts';
import {
  carryingCity, cityCommand, cityRules, citySpeed, cityUse, compareCity,
  disableCity, dropCity, initCity, tickCity, type City,
} from './city/objectives.ts';
import { initFreight, freightSide, travelScale, freightBot, tickFreight, freightKey, dropFreight, rules as parcelRules, type Freight } from './freight.ts';
import { undercover as covert } from './undercover.ts';
import * as combat from './tactics.ts';

const lanes = [0, 1, 2];
const siegeTime = 360; // AI 转向推核心，不改变建筑生命。
const towerBounty = {
  outer: { gold: 300, xp: 100 },
  inner: { gold: 450, xp: 150 },
  assist: { gold: 150, xp: 50, window: 12 },
};
const coreGuard = { base: 25, step: 10, max: 55, window: 2 };
export const towerRange = 362;
export const minionRange = 144;
const minionRules = { first: 30, interval: 45, speed: 105 };
const towerPack = { cooldown: 30, fraction: 0.25, radius: 42 };
const shoppingSeconds = 10;
const fullRadius = HALF * Math.SQRT2;
const bombRules = { wins: 8, round: 85, plant: 3, defuse: 3, fuse: 30 };
function laneHeight(id: number, lane: number, x: number) {
  const t = clamp((Math.min(x, WORLD - x) - 145) / (gate - 145), 0, 1);
  return HALF + (laneY(id, lane) - HALF) * t;
}
const clamp = (n: number, a: number, b: number) => Math.max(a, Math.min(b, n));
const distance = (a: Point, b: Point) => sim.hypot(a.x - b.x, a.y - b.y);
const angle = (a: Point, b: Point) => sim.atan2(b.y - a.y, b.x - a.x);
const polar = (a: number, r: number) => ({ x: sim.cos(a) * r, y: sim.sin(a) * r });
const offset = (p: Point, a: number, r: number) => ({ x: p.x + sim.cos(a) * r, y: p.y + sim.sin(a) * r });
const closest = <T extends Point>(p: Point, objects: T[], limit = Infinity) => {
  let found = null;
  for (const o of objects) {
    const d = distance(p, o);
    if (d < limit) {
      limit = d;
      found = o;
    }
  }
  return found;
};
const touchRect = (p: Point, b: Entity, r: number) =>
  b.hp > 0 && Math.abs(p.x - b.x) < b.w / 2 + r && Math.abs(p.y - b.y) < b.h / 2 + r;
const timers = [
  'red',
  'blue',
  'toss',
  'blind',
  'interrupted',
  'fury',
  'attack',
  'dash',
  'ghost',
  'boost',
  'rapid',
  'block',
  'root',
  'stun',
  'slow',
  'burn',
  'absorb',
  'over',
  'awake',
  'flash',
  'invis',
  'regenTime',
  'scan',
  'counter',
  'rapidAim',
  'reload',
  'trail',
  'cut',
  'wait',
  'swapSpeed',
];

// 同一玩法下，真人和 AI 使用完全相同的基础生命。
const baseHealth = (p: number, mode: Mode) => POWERS[p].health[mode === 'dispatch' ? 'bomb' : mode === 'spy' ? 'duel' : mode === 'freight' || mode === 'gift' || mode === 'city' ? 'tower' : mode];
function fighter(rng: Streams, id: number, p: number, pos: Point, mode: Mode) {
  const f: Fighter = {
    team: id,
    human: !id,
    deaths: 0,
    ...pos,
    id,
    p,
    name: id ? 'AI·' + POWERS[p].name : '你',
    color: POWERS[p].color,
    angle: angle(pos, CENTER),
    hp: baseHealth(p, mode),
    max: baseHealth(p, mode),
    energy: 100,
    charge: 0,
    kills: 0,
    streak: 0,
    chain: 0,
    lastKill: 0,
    evade: null,
    assists: 0,
    contributors: {},
    objectives: 0,
    siegeDamage: 0,
    towerTakes: 0,
    total: 0,
    dead: false,
    stock: 0,
    vx: 0,
    vy: 0,
    kx: 0,
    ky: 0,
    cd: [0, 0, 0],
    dmg: 1,
    cooling: 1,
    regen: 1,
    level: mode === 'solo' || mode === 'spy' || mode === 'duel' ? 0 : 1,
    gold: roundMode(mode) ? 850 : mode === 'tower' ? 500 : 0,
    xp: 0,
    story: { visited: 0, safe: 0, actions: 0, done: 0 },
    gear: combat.equipment.map(() => 0),
    windup: null,
    route: null,
    botLane: null,
    think: 0.14 + rng.next('bot') * 0.28,
    direction: rng.next('bot') > 0.5 ? 1 : -1,
    mx: 0,
    my: 0,
    aim: CENTER,
    nextShot: 0,
    nextSkill: 0,
    history: [],
    last: pos,
    stuck: 0,
    combo: 0,
  };
  for (const k of timers) f[k] = 0;
  return f;
}
class Battle extends combat.tacticalRules({
  distance,
  angle,
  offset,
  clamp,
  touchRect,
  WORLD,
  baseHealth,
}) {
  // 各玩法在 loadMap、initTeams 或卧底初始化时设置对应的状态。
  doubles: Double[] = [];
  beasts: Beast[] = [];
  hunts: Hunt[] = [];
  summonId = 0;
  newSummon(f: Fighter, p: Point) {
    return fighter(this.rng, -1, f.p, p, this.mode);
  }
  combatants(): Fighter[] {
    return this.doubles.length || this.beasts.length ? this.fighters.concat(this.doubles, this.beasts) : this.fighters;
  }
  readonly rng: Streams;
  elapsedTicks = 0;
  time: number;
  timer!: number;
  level: number;
  strategy: number;
  ai: (typeof LEVELS)[number];
  readonly combatAI: ReturnType<typeof combatProfile>;
  play: (sound: string) => void;
  radius: number;
  rank: number | null;
  mode: Mode;
  size: number;
  screened=false;
  // Only the filtered view needs the number computed before downed spy positions are hidden.
  declare speedPlayers?: number;
  online: boolean;
  teamGame: boolean;
  map: number;
  notice: string;
  noticeTime: number;
  holds?: Holds;
  speedRate = 1;
  speedVotes = 0;
  shake: number;
  score: number[];
  winner: number | null;
  round!: number;
  roundStart!: number;
  pauseRound!: number;
  roundBase!: number[];
  roundMvp!: number | null;
  roundSilver!: number | null;
  roundWinner!: number | null;
  castList: Card[] | null;
  fighters: Fighter[];
  me: Fighter;
  readySeats!: number[];
  // Successful purchases only, per seat. The view receives only its own latest receipt.
  refunds?: Receipts;
  declare timedRefund?: true;
  fields: Entity[];
  grenades: Entity[];
  clouds: Entity[];
  blocks: Entity[];
  items: Entity[];
  // 发射时刻只供模拟端判断反应时间，随弹道销毁，不进入快照。
  shots: (Entity & { firedAt?: number })[];
  fx: Entity[];
  news: KillNews[];
  brush!: Entity[];
  camps!: Entity[];
  stations!: Entity[];
  towers!: Tower[];
  minions!: Entity[];
  sites!: (Point & { label: string })[];
  nextIncome: number;
  wave!: number;
  attacking!: number;
  reason!: string;
  special!: DynamicEntity | null;
  delivery!: Entity;
  bomb!: Entity;
  mvpId?: number | null;
  silverId?: number | null;
  personal?: DynamicEntity;
  storyEnabled?: boolean;
  gifts?: Gifts;
  city?: City; // 迁城目标和桥态随战局进入检查点。技能、场上角色和弹道沿用通用状态。
  giftDrops?: number[]; // 本局累计掉落枚数，只供统计，随检查点恢复。
  freight?: Freight;
  caseFile?: DynamicEntity;
  secret?: DynamicEntity & { spies: number[] };
  topology!: number;
  grid!: Uint8Array | null;
  towerReward!: { team: number; kind: 'inner' | 'outer'; helpers: number[]; until: number } | null;
  structureHits!: Map<Tower, { kind: 'core' | 'inner' | 'outer'; hits: Map<number, number> }>;
  plan!: {
    site: number;
    style: number;
    next: number;
    seen?: Point & { until: number };
    switched?: boolean;
    smoked?: number;
  };
  constructor(
    power: number,
    level: number,
    play: (sound: string) => void = () => {},
    cast: Card[] | null = null,
    config: MatchOptions = {},
  ) {
    super();
    this.rng = new Streams(config.seed ?? Math.floor(Math.random()*4294967296));
    this.time = 0;
    this.grenades = [];
    this.clouds = [];
    this.nextIncome = 0;
    this.level = level;
    this.ai = LEVELS[level];
    this.strategy = this.ai.strategy ?? level;
    this.play = play;
    this.radius = fullRadius;
    this.rank = null;
    this.blocks = [];
    this.items = [];
    this.shots = [];
    this.fields = [];
    this.fx = [];
    this.news = [];
    this.shake = 0;
    this.notice = '';
    this.noticeTime = 0;
    this.mode = config.mode || 'solo';
    this.combatAI = combatProfile(this.mode, level);
    this.size = config.size === 5 ? 5 : 3;
    this.online = !!config.online;
    this.teamGame = hasShop(this.mode) || this.mode === 'gift' || this.mode === 'city';
    if (hasShop(this.mode) && (!this.online || config.shopRefund)) {
      this.refunds = {};
      if (!this.online || config.shopRefund === 'timed') this.timedRefund = true;
    }
    if (this.mode==='gift') {this.size=4;this.storyEnabled=false}
    if (this.mode === 'city') this.storyEnabled = false;
    if (this.mode === 'duel') {
      this.size = 2;
      this.storyEnabled = false;
      this.radius = duel.radius;
    }
    if (this.mode === 'freight') this.size = 5;
    if (this.mode === 'spy') this.size = covert.sizes.includes(config.size ?? 0) ? config.size! : 8;
    this.score = [0, 0];
    this.winner = null;
    this.map = this.mode === 'dispatch' ? 11 : this.mode === 'city' ? 10 : this.mode === 'gift' ? 9 :
      config.map !== 11 && config.map !== 9 && config.map !== 10 && config.map !== undefined && Number.isInteger(config.map) &&
      arenas[config.map] && (config.map !== 8 || this.mode === 'freight') ? config.map : 0;
    if (!this.teamGame) this.loadMap();
    this.castList = cast;
    const reserved = new Set([power, ...(config.seats || []).map((s) => s?.p)]);
    const defaults = cast ? cast.map((entry) => entry.p) : POWERS.slice(0, 18).map((_, i) => i);
    const picks = this.mode === 'tower'
      ? towerDraft(power, config.seats, capacity(this), this.rng.next('bot') < 0.5, cast ? defaults : undefined)
      : null;
    const available = (i: number) => !reserved.has(i) && (!picks || !towerShooter(i));
    const roles = defaults.filter(available);
    // 联机 5v5 可能超过固定角色数量，补位时从未被选择的其他能力中抽取。
    const extras = POWERS.map((_, i) => i).filter((i) => available(i) && !roles.includes(i));
    this.fighters = Array.from(
      { length: capacity(this) },
      (_, i) => {
        const pos = this.mode === 'duel' ? duel.spawns[i] : this.teamGame || this.mode === 'spy' ? CENTER : spawns[i];
        const choice = config.seats?.[i];
        let ability = picks ? picks[i] : i ? choice?.p : power;
        if (ability == null) {
          const pool = roles.length ? roles : this.online || picks ? extras : [...defaults];
          ability = pool.splice(Math.floor(this.rng.next() * pool.length), 1)[0];
        }
        const p = fighter(this.rng, i, ability, pos, this.mode);
        dressFighter(p, choice?.look ?? (!i && !this.online ? config.loadout : undefined));
        p.team = this.mode === 'freight' ? freightSide(i, config.firstSide, config.rotation)
          : this.teamGame ? (i + (config.rotation ?? 0)) % 2 : i;
        p.human = !i || !!choice;
        p.deaths = 0;
        if (cast?.some((entry) => entry.p === ability)) {
          p.profile = cast.find((entry) => entry.p === p.p);
          p.name = p.profile.alias || p.profile.ability;
          p.color = p.profile.color;
        }
        if (this.online) {
          p.name =
            (p.human ? 'P' + (i + 1) : 'AI') +
            '·' +
            (cast?.find((q) => q.p === ability)?.ability || POWERS[ability].name);
        }
        this.free(p);
        return p;
      },
    );
    this.me = this.fighters[0];
    if (this.teamGame) this.initTeams(config.openingCarrier);
    if (this.mode === 'spy') covert.init(this, CENTER, !!config.client);
  }
  // 队伍按席位交错排列。角色阵营固定，爆破每回合轮换攻守。
  initTeams(openingCarrier?: number) {
    this.doubles = [];
    this.beasts = [];
    this.hunts = [];
    this.round = (this.round || 0) + 1;
    this.roundBase = this.fighters.map((f) => this.performance(f));
    this.roundMvp = this.roundSilver = null;
    this.readySeats = [];
    if (this.refunds) this.refunds = {};
    if (roundMode(this.mode)) {
      // 首局从全场等概率抽取持包人，其所在队先攻。换边后只在新攻方抽取。
      const pool = this.round === 1 ? this.fighters : this.fighters.filter((f) => f.team !== this.attacking);
      const assigned =
        this.round === 1 &&
        openingCarrier !== undefined &&
        Number.isInteger(openingCarrier) &&
        this.fighters[openingCarrier];
      const carrier = assigned || pool[Math.floor(this.rng.next() * pool.length)];
      this.attacking = carrier.team;
      this.bomb = { owner: carrier.id, site: -1, x: 0, y: 0 };
    }
    this.grenades = [];
    this.clouds = [];
    this.grid = null;
    this.roundStart = this.time;
    this.plan = {
      site: this.rng.next() < 0.5 ? 0 : 1,
      style: Math.floor(this.rng.next() * 3),
      next: this.time + 5,
    };
    this.nextIncome = this.time + 0.9;
    this.blocks = [];
    this.fields = [];
    this.shots = [];
    this.fx = [];
    this.items = [];
    this.news = [];
    this.radius = 4000;
    this.shake = 0;
    this.pauseRound = 0;
    resetPace(this);
    this.noticeTime = 0;
    this.special = null;
    for (let f of this.fighters) this.revive(f, true);
    this.loadMap();
    if (this.mode==='gift') return initGifts(this);
    if (this.mode === 'city') return initCity(this);
    if (this.mode === 'freight') return initFreight(this);
    if (roundMode(this.mode)) {
      this.timer = bombRules.round;
      const carrier = this.fighters[this.bomb.owner];
      this.bomb.x = carrier.x;
      this.bomb.y = carrier.y;
    } else {
      this.wave = minionRules.first;
      this.towers = [];
      // 命中记录只在模拟端保留，联机仅同步当前减伤和拆塔结果。
      this.structureHits = new Map();
      this.towerReward = null;
      this.minions = [];
      for (const team of [0, 1]) {
        const build = (lane: number | null, x: number, hp: number, kind: 'core' | 'outer' | 'inner') => {
          const core = kind === 'core';
          const tower: Tower = {
            team,
            lane,
            x: team ? WORLD - x : x,
            y: core ? HALF : laneY(this.map, lane!),
            hp,
            max: hp,
            r: core ? 53 : 41,
            core,
            reload: 0,
          };
          if (!core) {
            // 沿兵线朝己方核心退一段，稍微偏离兵线，避免过路就消耗血包。
            const px = tower.x + (team ? 125 : -125);
            const py = laneHeight(this.map, lane!, px) + (lane === 0 ? -68 : 68);
            tower.pack = { x: px, y: py, cooldown: 0 };
          }
          if (core) tower.guard = coreGuard.base;
          this.structureHits.set(tower, { kind, hits: new Map() });
          this.towers.push(tower);
        };
        for (const lane of lanes) {
          build(lane, 1400, 670, 'outer');
          build(lane, 850, 810, 'inner');
        }
        build(null, 145, 1150, 'core');
      }
    }
  }
  revive(f: Fighter, round = false) {
    const team = f.team,
      side = roundMode(this.mode) ? team ^ this.attacking : team;
    const pos = this.mode === 'city' ? citySpawn(this, f) :
      { x: this.mode==='gift' ? HALF+(side?1020:-1020) : side ? WORLD - 254 : 254, y: HALF + (Math.floor(f.id / 2) - (this.size - 1) / 2) * 94 };
    const saved = {
      team,
      human: f.human,
      name: f.name,
      color: f.color,
      profile: f.profile,
      kills: f.kills,
      assists: f.assists,
      objectives: f.objectives,
      siegeDamage: f.siegeDamage,
      towerTakes: f.towerTakes,
      total: f.total,
      deaths: f.deaths || 0,
      level: f.level,
      xp: f.xp,
      gold: f.gold,
      story: f.story,
      gear: f.gear,
      nextPlan: 0,
      nextRotate: 0,
      nextUtility: 0,
      retreat: false,
      farm: null,
      healPopup: null,
    };
    Object.assign(f, fighter(this.rng, f.id, f.p, pos, this.mode), saved, {
      ghost: round ? 0 : 1.6,
      action: 0,
      interact: false,
      respawn: 0,
      shooting: false,
      sprint: false,
    });
    this.resetLoadout(f);
    f.hp = f.max;
  }
  shoppingStatus() {
    const players = this.fighters.filter((f) => f.human);
    const ready = players.filter((f) => this.readySeats.includes(f.id)).length;
    return { ready, total: players.length, all: ready === players.length };
  }
  shoppingStep(
    remaining: number,
    elapsed: number,
    input: Partial<Input>,
    remote: Record<number, Partial<Input>> = {},
  ) {
    if (remaining <= 0 || this.pauseRound || this.rank) return 0;
    for (const f of this.fighters) {
      if (!f.human) continue;
      const orders = f.id ? remote[f.id] : input;
      for (const key of orders?.keys || []) {
        shopOrder(this, f, key, remaining);
        if (key === 'ready' && !this.readySeats.includes(f.id)) this.readySeats.push(f.id);
      }
    }
    const next = this.shoppingStatus().all ? 0 : Math.max(0, remaining - elapsed);
    if (!next && this.refunds) this.refunds = {};
    return next;
  }
  get overtime() {
    return roundMode(this.mode) && this.score.every((n) => n >= bombRules.wins - 1);
  }
  performance(f: Fighter) {
    if (this.gifts || this.city) return f.objectives;
    // MVP 重视直接击败与团队贡献，伤害只作辅助，避免刷伤害压过关键贡献。
    return (
      f.kills * 125 +
      f.assists * 75 +
      f.total * 0.16 +
      f.objectives * 145 +
      f.siegeDamage * 0.22 +
      f.towerTakes * 180 -
      f.deaths * 55
    );
  }
  bestPlayer(round = false, silver = false) {
    if ((this.mode === 'duel' || this.city) && this.winner === -1) return null;
    const winner = round ? this.roundWinner : this.winner;
    const score = (f: Fighter) => this.performance(f) - (round ? this.roundBase[f.id] : 0);
    let best = null,
      bestScore = -Infinity;
    for (const f of this.fighters) {
      // 金牌只在胜方中评选，银牌只在败方中评选。
      const won = this.teamGame ? f.team === winner : f.rank === 1;
      if (won === silver) continue;
      if (this.city) {
        if (!best || compareCity(this, f, best) < 0) best = f;
        continue;
      }
      const value = score(f);
      if (
        value > bestScore ||
        (value === bestScore &&
          best &&
          (this.gifts ? (f.delivered ?? 0) > (best.delivered ?? 0) : f.kills > best.kills ||
            (f.kills === best.kills && f.assists > best.assists) ||
            (f.kills === best.kills && f.assists === best.assists && f.deaths < best.deaths)))
      ) {
        best = f;
        bestScore = value;
      }
    }
    return best;
  }
  endRound(team: number, reason: string) {
    if (this.pauseRound || this.winner != null) return;
    this.shake = 0;
    this.score[team]++;
    this.roundWinner = team;
    this.roundMvp = this.bestPlayer(true)?.id ?? null;
    this.roundSilver = this.bestPlayer(true, true)?.id ?? null;
    if (roundMode(this.mode)) for (const f of this.fighters) this.reward(f, f.team === team ? 480 : 360, 115);
    this.reason = reason;
    const won = this.score[team] >= bombRules.wins && this.score[team] - this.score[1 - team] >= 2;
    if (this.mode === 'tower' || won) {
      this.winner = team;
      this.rank = team === this.me.team ? 1 : 2;
    } else {
      this.pauseRound = 3.2;
    }
  }
  bombAction(f: Fighter) {
    if (!f || f.owner != null || f.dead || this.mode !== 'bomb' || this.pauseRound) return null;
    const b = this.bomb;
    if (b.site >= 0)
      return f.team !== this.attacking && distance(f, b) <= 88
        ? { duration: f.gear[13] ? 2 : bombRules.defuse, name: '拆除' }
        : null;
    if (b.owner === f.id) {
      const site = this.sites.findIndex((p) => distance(f, p) <= 108);
      if (site !== -1) return { duration: bombRules.plant, name: '安放', site };
    }
    return null;
  }
  tickBomb(dt: number) {
    this.timer = Math.max(0, this.timer - dt);
    const b = this.bomb,
      atk = this.attacking,
      def = 1 - atk;
    const alive = (team: number) => this.fighters.filter((f) => !f.dead && f.team === team);
    if (!alive(def).length) return this.endRound(atk, '守方全灭');
    if (b.site < 0 && !alive(atk).length) return this.endRound(def, '攻方全灭');
    if (!this.timer) return b.site >= 0 ? this.endRound(atk, '引爆成功') : this.endRound(def, '守住据点');
    if (b.owner != null) {
      const f = this.fighters[b.owner];
      b.x = f.x;
      b.y = f.y;
      if (f.dead) b.owner = null;
    }
    if (b.owner == null && b.site < 0) {
      const f = closest(
        b,
        alive(atk).filter(
          (v) =>
            (v.id !== b.from || this.time >= b.unlock) &&
            distance(b, v) < (v.interact ? 112 : 76) &&
            this.clearLine(b, v),
        ),
        112,
      );
      if (f) {
        b.owner = f.id;
        f.action = 0;
        this.text(f, '已拾取装置', '#ffd678');
      }
    }
    for (const f of this.fighters) {
      const task = this.bombAction(f);
      if (!task || f.stun || f.interrupted || f.windup || !f.interact || sim.hypot(f.mx, f.my) > 0.12) {
        f.action = 0;
        continue;
      }
      f.action += dt;
      if (f.action + 1e-9 < task.duration) continue;
      f.action = 0;
      f.objectives += 2;
      f.story.actions++;
      this.tickStory(f, 0);
      this.reward(f, 280, 55);
      if (b.site >= 0) return this.endRound(def, '拆除成功');
      Object.assign(b, this.sites[task.site!], { site: task.site, owner: null });
      this.timer = bombRules.fuse;
      this.ring(b, '#ff656f', 130);
      this.play('start');
      break;
    }
  }
  core(team: number) {
    return this.towers.find((u) => u.team === team && u.core)!;
  }
  front(team: number, lane = 1) {
    return this.towers.find((u) => u.team === team && u.hp && (u.core || u.lane === lane));
  }
  locked(u: Entity) {
    if (this.city) return !u.hp || !!u.back;
    if (u.core) return lanes.every((lane) => this.front(u.team, lane) !== u);
    return this.front(u.team, u.lane) !== u;
  }
  laneFor(f: Fighter) {
    if (!f.human) return f.botLane ?? [1, 0, 2, 0, 2][Math.floor(f.id / 2)];
    return clamp(1 + Math.round((f.y - HALF) / arenas[this.map].gap), 0, 2);
  }
  units(f: Fighter): Entity[] {
    if (this.city) return this.city.towers.filter(t => t.hp > 0 && !t.back && t.team !== f.team);
    if (this.freight) {
      const truck = this.freight.truck;
      return truck && truck.hp && f.team !== 2 ? [truck] : [];
    }
    if (this.caseFile) return this.caseFile.monsters.filter((u: Entity) => u.hp > 0);
    return this.mode === 'tower'
      ? [...this.minions, ...this.towers, ...this.camps].filter((u) => u.team !== f.team && u.hp > 0)
      : [];
  }
  autoAim(f: Fighter) {
    const foe = closest(f, this.targets(f), 520);
    return foe || closest(f, this.units(f)) || closest(f, this.targets(f)) || CENTER;
  }
  refreshGuard(core: Tower) {
    const { hits } = this.structureHits.get(core)!;
    for (const [id, at] of hits) if (this.time - at >= coreGuard.window) hits.delete(id);
    core.guard = Math.min(coreGuard.max, coreGuard.base + Math.max(0, hits.size - 1) * coreGuard.step);
  }
  rewardTower(tower: Tower) {
    const { kind, hits } = this.structureHits.get(tower)!;
    if (kind === 'core') return;
    const team = 1 - tower.team,
      helpers = [];
    for (const f of this.fighters) {
      if (f.team !== team) continue;
      const assist = hits.has(f.id) && this.time - hits.get(f.id)! <= towerBounty.assist.window;
      if (assist) {
        helpers.push(f.id);
        f.towerTakes++;
      }
      this.reward(
        f,
        towerBounty[kind].gold + (assist ? towerBounty.assist.gold : 0),
        towerBounty[kind].xp + (assist ? towerBounty.assist.xp : 0),
      );
    }
    this.towerReward = { team, kind, helpers, until: this.time + 2.6 };
    this.structureHits.delete(tower);
  }
  towerNotice() {
    const r = this.towerReward;
    if (!r || this.time >= r.until) return '';
    const name = r.kind === 'inner' ? '内塔' : '外塔';
    if (r.team !== this.me.team) return '我方' + name + '被摧毁';
    const bonus = r.helpers.includes(this.me.id) ? towerBounty.assist : { gold: 0, xp: 0 };
    const base = towerBounty[r.kind];
    return '拆' + name + ' +' + (base.gold + bonus.gold) + '金币 +' + (base.xp + bonus.xp) + '经验';
  }
  damageUnit(u: Entity, amount: number, source: Entity) {
    if (!u.hp || u.team === source.team) return;
    if (this.freight && u === this.freight.truck) {
      const hit = Math.min(u.hp, amount * (source.dmg || 1) * (source.fury ? 1.3 : 1));
      u.hp -= hit;
      if (source.human && hit > 0) this.text(u, Math.max(1, Math.round(hit)), '#fff6cf');
      if (source.id != null) source.siegeDamage += hit;
      return;
    }
    if (!u.minion && !u.neutral && this.locked(u)) return;
    if (u.neutral) {
      u.mark = !u.buff && source.p === CHARLOTTE ? null : source.id;
      u.rest = 6;
      if (source.gear?.[15]) amount *= 1.35;
    }
    if (source.gear?.[8]) amount *= 1 + 0.25 * combat.gearPower(source as Fighter, 8);
    // 兵线负责吸引火力，不改变英雄的建筑伤害。
    if (!u.minion && !u.neutral && !source.minion) amount *= 0.88;
    if (!this.city && !u.minion && !u.neutral && amount > 0) {
      if (!source.minion && source.id != null) this.structureHits.get(u as Tower)!.hits.set(source.id, this.time);
      if (u.core) {
        this.refreshGuard(u as Tower);
        amount *= 1 - u.guard / 100;
      }
    }
    // 狂化的攻击加成也作用于兵线和建筑。
    amount *= (source.dmg || 1) * (source.fury ? 1.3 : 1);
    // 只按敌兵、野怪实际失去的血量回血，排除溢出伤害、建筑和兵塔攻击。
    const dealt = Math.min(amount, u.hp);
    u.hp -= dealt;
    if (source.human && dealt > 0) this.text(u, Math.max(1, Math.round(dealt)), '#fff6cf');
    if (source.id != null && !u.neutral && !u.minion) source.siegeDamage += dealt;
    if (source.id != null && (u.minion || u.neutral)) this.heal(source as Fighter, dealt * 0.1);
    if (!u.hp) {
      if (u.neutral && !u.buff && source.id != null) tame(this, source as Fighter, u);
      if (this.city) disableCity(this, u as Tower);
      else if (!this.caseFile) this.rewardUnit(u, source as Fighter);
      this.effect('burst', u, u.team ? '#ff727c' : '#6cdafa', u.r * 2, 0.45);
      if (!u.minion && !u.neutral) {
        this.play('kill');
        if (u.core) this.endRound(source.team, '摧毁核心');
      }
    }
  }
  turretHit(v: Entity, u: Entity, amount: number) {
    if (v.gear?.[16] && u.core === false) amount *= 0.75;
    this.effect('line', u, u.team ? '#ff697d' : '#5cdbff', u.minion ? 2 : 6, 0.22, {
      to: { x: v.x, y: v.y },
    });
    if (v.minion || v.core !== undefined) this.damageUnit(v, amount, u);
    else if (!v.ghost) this.hit(v as Fighter, null, amount * (v.block ? 0.44 : v.fury ? 0.72 : 1), 0, u);
  }
  nearbyPack(f: Fighter, range: number) {
    if (this.mode !== 'tower') return null;
    return closest(
      f,
      this.towers.filter((u) => u.team === f.team && u.hp && u.pack && !u.pack.cooldown).map((u) => u.pack!),
      range,
    );
  }
  tickPack(tower: Tower, dt: number) {
    const pack = tower.pack;
    if (!pack) return;
    pack.cooldown = Math.max(0, pack.cooldown - dt);
    if (pack.cooldown) return;
    const ally = closest(
      pack,
      this.fighters.filter(
        (f) =>
          f.team === tower.team &&
          !f.dead &&
          f.hp < f.max &&
          distance(f, pack) <= towerPack.radius &&
          this.clearLine(f, pack),
      ),
    );
    if (!ally) return;
    this.heal(ally, ally.max * towerPack.fraction);
    pack.cooldown = towerPack.cooldown;
    this.ring(pack, '#65ffbc', 55);
    if (ally === this.me) this.play('item');
  }
  tickTower(dt: number) {
    if (this.towerReward && this.time >= this.towerReward.until) this.towerReward = null;
    this.wave -= dt;
    if (this.wave <= 1e-8) {
      this.wave += minionRules.interval;
      const tier = Math.min(5, Math.floor(Math.max(0, this.time - 65) / 22));
      const hp = 75 + tier * 30;
      for (const team of [0, 1]) {
        const x = team ? WORLD - 210 : 210;
        for (const lane of lanes) {
          for (const spread of [-26, 26]) {
            this.minions.push({
              x,
              y: laneHeight(this.map, lane, x) + spread,
              lane,
              spread,
              team,
              minion: true,
              r: 15,
              max: hp,
              hp,
              dmg: 1 + tier * 0.15,
              reload: 0,
            });
          }
        }
      }
    }
    for (const f of this.fighters) {
      if (f.dead) {
        if ((f.respawn -= dt) <= 0) this.revive(f);
        continue;
      }
      if (distance(f, this.core(f.team)) < 172) f.hp = Math.min(f.max, f.hp + healing(f, dt * 28));
    }
    for (const u of [...this.towers, ...this.minions]) {
      if (!u.hp) continue;
      if (u.core && u.guard > coreGuard.base) this.refreshGuard(u as Tower);
      if (u.pack) this.tickPack(u as Tower, dt);
      u.reload -= dt;
      const range = u.minion ? minionRange : towerRange;
      const target =
        closest(
          u,
          this.minions.filter((v) => v.hp && v.team !== u.team),
          range,
        ) ||
        closest(
          u,
          this.combatants().filter((v) => !v.dead && v.team !== u.team && (!v.invis || distance(v, u) < 80)),
          range,
        ) ||
        (u.minion &&
          closest(
            u,
            [this.front(1 - u.team, u.lane)].filter((u) => u !== undefined),
            range,
          ));
      if (!target) {
        if (u.minion) {
          const slope = Math.min(u.x, WORLD - u.x) < gate ? (laneY(this.map, u.lane) - HALF) / (gate - 145) : 0;
          u.x += ((u.team ? -1 : 1) * dt * minionRules.speed) / sim.hypot(1, slope);
          u.y = laneHeight(this.map, u.lane, u.x) + u.spread;
        }
        continue;
      }
      if (u.reload <= 0) {
        u.reload = u.minion ? 0.95 : 0.83;
        this.turretHit(target, u, u.minion ? (target.core !== undefined ? 19 : 9) : 38);
      }
    }
    this.minions = this.minions.filter((v) => v.hp);
  }
  guide(f: Fighter): Entity | null | undefined {
    if (roundMode(this.mode)) {
      if (this.bomb.owner === f.id) return closest(f, this.sites);
      if (f.team !== this.attacking && this.bomb.site < 0) return closest(f, this.sites);
      return this.bomb.owner == null ? this.bomb : this.fighters[this.bomb.owner];
    }
    if (this.mode === 'tower') return this.front(1 - f.team, this.laneFor(f));
  }
  // 以可见性、危险程度和目标动作排序。高难优先打断施法者、保护据点。
  // 根据相对速度预判最近交会点，横移时排除撞墙、圈外和敌塔火力区。
  evade(f: Fighter, goal: Point) {
    if (f.root || f.stun || f.action || f.windup || f.ghost || !this.shots.length) return null;
    const { arena, reaction, avoid, pause } = this.combatAI;
    if (arena && (!avoid || this.time < (f.nextEvade ?? 0))) return null;
    let threat,
      soon = 0.45;
    for (const shot of this.shots) {
      if (arena && (shot.firedAt == null || this.time - shot.firedAt < reaction)) continue;
      if (shot.f.team === f.team || Math.abs(shot.x - f.x) > 470 || Math.abs(shot.y - f.y) > 470) continue;
      const x = f.x - shot.x,
        y = f.y - shot.y,
        vx = shot.vx - f.vx,
        vy = shot.vy - f.vy;
      const t = (x * vx + y * vy) / (vx * vx + vy * vy || 1);
      if (t <= 0 || t >= soon || t > shot.life || sim.hypot(x - t * vx, y - t * vy) > 31 + shot.r) continue;
      if (!this.clearLine(shot, f)) continue;
      threat = shot;
      soon = t;
    }
    if (!threat) return null;
    // 没反应过来的弹道也占用一次判断，不能每次思考都重新抽取闪避。
    if (arena) f.nextEvade = this.time + pause;
    if (this.rng.next('bot') >= (arena ? avoid : this.ai.dodge)) return null;
    const dir = sim.atan2(threat.vy, threat.vx);
    const options = [-1, 1]
      .map((side) => offset(f, dir + (side * Math.PI) / 2, 116))
      .filter(
        (p) =>
          p.x > 24 &&
          p.x < WORLD - 24 &&
          p.y > 24 &&
          p.y < WORLD - 24 &&
          distance(p, CENTER) < this.radius &&
          this.clearLine(f, p, 18) &&
          !this.towers?.some((u) => u.team !== f.team && u.hp && distance(p, u) < 362 && distance(f, u) >= 362),
      );
    const safe = closest(goal, options);
    if (safe && soon < 0.19 && !f.dash && f.energy >= 34) {
      // 普通来弹以侧移为主，重击或残血时才更愿意消耗体力。
      const danger = threat.damage >= 24 || f.hp < f.max * 0.3;
      if (!arena || (soon > 0.07 && this.rng.next('bot') < avoid * (danger ? 1 : 0.10)))
        this.dodge(f, angle(f, safe));
    }
    return safe;
  }
  intercept(f: Fighter, v: Fighter) {
    const speed = 570 * (1 + 0.2 * combat.gearPower(f, 19));
    let t = distance(f, v) / speed;
    const p = { x: v.x, y: v.y };
    for (let i = 0; i < 3; i++) {
      p.x = clamp(v.x + v.vx * t * this.ai.lead, arenaLeft(v.x) + 20, arenaLeft(v.x) + WORLD - 20);
      p.y = clamp(v.y + v.vy * t * this.ai.lead, 20, WORLD - 20);
      t = distance(f, p) / speed;
    }
    return this.clearLine(v, p, 15) ? p : v;
  }
  carriesObjective(id: number) {
    return this.bomb?.owner === id;
  }
  chooseFoe(f: Fighter) {
    const candidates = this.targets(f);
    if (this.strategy === 0) return closest(f, candidates);
    let best,
      score = Infinity;
    for (const v of candidates) {
      const d = distance(f, v);
      const threat = (v.windup ? 140 : 0) + (v.action ? 280 : 0) + (this.carriesObjective(v.owner ?? v.id) ? 90 : 0);
      const focus = this.teamGame && d < 480 && teammateFocus(this, f, v, 450);
      const value =
        d + (v.beast ? 270 : 0) -
        (focus ? 75 + 55 * this.combatAI.offense : 0) -
        (v.hp / v.max < 0.25 && d < 490 ? 120 : 0) +
        ((f.observed?.get(v.id) ?? 0) > this.time ? 85 * this.strategy : 0) +
        (d < 620 && !this.clearLine(f, v) ? 290 + 260 * this.combatAI.offense : 0) -
        (d < 630 ? (threat + 135 * (1 - v.hp / v.max)) * (0.42 + 0.22 * this.strategy) : 0);
      if (value < score) {
        score = value;
        best = v;
      }
    }
    f.focus = best?.id;
    return best;
  }
  bombGoal(f: Fighter, foe: Fighter | null) {
    const q = this.bomb,
      atk = f.team === this.attacking,
      plan = this.plan;
    const group = this.fighters.filter((a) => a.team === f.team && !a.dead);
    const role = Math.floor(f.id / 2);
    const flank = role % 2 ? -1 : 1;
    const carrier = this.fighters[q.owner];
    if (q.site >= 0) {
      if (!atk) {
        // 真人正在拆时掩护。否则由预计最先完成拆除的 AI 接手，避免全队等真人。
        const eta = (a: Fighter) => Math.max(0, distance(a, q) - 88) / 200 + (a.gear[13] ? 2 : 3) + a.stun;
        const defuser =
          group.find((a) => a.action > 0) || group.filter((a) => !a.human).sort((a, b) => eta(a) - eta(b))[0];
        if (f === defuser || this.timer < 6) return q;
        if (foe && distance(q, foe) < 420) return offset(foe, angle(foe, q), 120);
      }
      if (atk && foe?.action) return offset(foe, angle(foe, f), 128);
      // 分守不同射界，保证能看见装置。
      for (let i = 0; i < 8; i++) {
        const cover = offset(q, (role + plan.style) * 2.4 + i * 0.79, atk ? 210 : 138);
        if (this.clearLine(q, cover, 21)) return cover;
      }
      return q;
    }
    if (!carrier) {
      if (
        atk &&
        closest(
          q,
          group.filter((a) => !a.human),
        ) === f
      )
        return q;
      return offset(q, role * 2.4, atk ? 118 : 195);
    }
    if (!atk) {
      // 守方根据队友发现的携带者回防，不隔图读取对方路线。
      const seen = closest(f, [carrier, ...copies(this, carrier)].filter(v =>
        group.some(a => distance(a, v) < 670 && this.visible(v, a) && this.targetable(v, a) && this.clearLine(a, v))
      ));
      if (seen) plan.seen = { x: seen.x, y: seen.y, until: this.time + 4 };
      const last = plan.seen && plan.seen.until > this.time ? plan.seen : null;
      const site = last ? closest(last, this.sites)! : this.sites[role % 2];
      if (last && distance(last, site) > 475 && role === 0) return last;
      if (!last && role === 2 && group.length > 2 && this.strategy > 0) return { x: HALF + 355, y: HALF };
      const ambush = closest(
        site,
        this.brush.filter((g) => g.x < site.x && this.clearLine(g, site, 8)),
        330,
      );
      if (ambush && role < 2 && !last) return ambush;
      return offset(site, Math.PI + flank * (0.55 + role * 0.22), 170);
    }
    if (!carrier.human && this.time >= plan.next && this.timer > 33 && this.strategy > 0) {
      plan.next = this.time + 6;
      const site = this.sites[plan.site];
      const threats = this.enemies(f).filter(
        (v) => distance(v, site) < 415 && group.some((a) => distance(a, v) < 630 && this.visible(v, a)),
      );
      if (threats.length >= 2 && !carrier.action && carrier.x < site.x - 140 && !plan.switched) {
        plan.site = 1 - plan.site;
        plan.switched = true;
      }
    }
    const site = carrier.human ? closest(carrier, this.sites)! : this.sites[plan.site];
    if (f === carrier) {
      // 有火力掩护时贴近包点边缘安放，利用短墙隔开守方直射。
      if (distance(f, site) < 570) {
        let entry: Point = site,
          best = Infinity;
        const defenders = this.targets(f).filter((v) => distance(v, site) < 600);
        for (let i = 0; i < 8; i++) {
          const p = offset(site, (i * Math.PI) / 4, 84);
          const risk =
            distance(f, p) +
            defenders.reduce(
              (n, v) => n + (this.clearLine(v, p, 5) ? 205 : 0) + Math.max(0, 244 - distance(v, p)),
              0,
            );
          if (risk < best) {
            entry = p;
            best = risk;
          }
        }
        return entry;
      }
      if (plan.style === 1 && f.x < 1230 && this.timer > 45) return { x: 1380, y: HALF };
      if (plan.style === 2 && f.x < 1450 && this.timer > 45)
        return { x: 1610, y: site.y < HALF ? 220 : WORLD - 220 };
      return site;
    }
    const support = closest(
      carrier,
      group.filter((a) => a !== carrier && !a.human),
    );
    if (support === f || distance(carrier, site) < 400) {
      const ahead = offset(carrier, angle(carrier, site), Math.min(distance(carrier, site), 160));
      return offset(ahead, flank * 1.45 + role * 0.36, 115 + role * 21);
    }
    if (role === 1 && plan.style === 2 && this.time - this.roundStart < 9) return this.sites[1 - plan.site];
    if (role === 2 && this.strategy > 0 && f.x < 1450 && !carrier.action) return { x: 1630, y: HALF };
    return { x: Math.min(site.x + 110, carrier.x + 174), y: carrier.y + flank * 124 };
  }
  towerGoal(f: Fighter, foe: Fighter | null, alarm: ReturnType<typeof guardOrder> | null = guardOrder(this, f)) {
    if (alarm) return defend(this, f, alarm);
    const sign = f.team ? -1 : 1;
    if (this.time >= f.nextRotate) {
      f.nextRotate = this.time + 3 + this.rng.next('bot') * 2;
      const lane = [1, 0, 2, 0, 2][Math.floor(f.id / 2)];
      f.botLane = lane;
      if (this.strategy > 0 && this.time >= siegeTime) {
        // 后期跟队从剩余塔血量最少的一路突破，打通后沿该路进攻核心。
        const remaining = lanes.map((lane) => this.towers.reduce(
          (hp, tower) => hp + (tower.team !== f.team && tower.lane === lane ? tower.hp : 0), 0,
        ));
        f.botLane = remaining.indexOf(Math.min(...remaining));
      } else if (this.strategy >= 2 && f.id < 4) {
        const open = lanes.find((l) => this.front(1 - f.team, l)?.core);
        if (open != null) f.botLane = open;
      }
      const farm = closest(
        f,
        this.camps.filter((u) => u.hp && (u.buff || u.mark == null || u.mark === f.id)),
        720,
      );
      if (
        !foe &&
        farm &&
        this.time < 205 &&
        f.hp > f.max * 0.64 &&
        (f.id >= 6 || (f.id >= 2 && farm.buff))
      )
        f.farm = farm;
    }
    if (f.farm && (!f.farm.hp || foe || f.hp < f.max * 0.39 || this.time > siegeTime)) f.farm = null;
    if (f.farm) {
      if (distance(f, f.farm) <= basicRange(f.p) && this.clearLine(f, f.farm)) this.botAttack(f, f.farm);
      return distance(f, f.farm) < (f.p === 21 ? 90 : 150) && this.clearLine(f, f.farm) ? f : f.farm;
    }
    const lane = this.laneFor(f),
      target = this.front(1 - f.team, lane);
    if (!target) return f;
    const escort = this.minions
      .filter((m) => m.team === f.team && m.hp && m.lane === lane)
      .sort((a, b) => sign * (b.x - a.x))[0];
    const reach = basicRange(f.p);
    const covered = screened(this, target), ranged = reach > towerRange;
    const rush = canFinish(f, target);
    const stand = reach - (ranged ? 48 - 5 * this.strategy : 38);
    const canPush = covered || rush || ranged;
    const d = distance(f, target);
    const unit = closest(f, this.minions.filter(m => m.team !== f.team && m.hp && this.clearLine(f, m)), reach);
    const exposed = foe && distance(f, foe) < Math.min(250, reach) && this.clearLine(f, foe);
    if (canPush && d <= reach && !this.locked(target) && this.clearLine(f, target) && (!exposed || rush)) {
      this.botAttack(f, target);
      if (f.p === 20 && d < 175 && f.energy >= 40 && !f.fury) this.cast(f, 2, target);
    } else if (unit && !exposed) this.botAttack(f, unit);
    if (ranged && d <= reach && this.clearLine(f, target)) return offset(target, angle(target, f), stand);
    if (foe && reach < 245 && distance(foe, target) > towerRange + reach && distance(f, foe) < 275)
      return offset(foe, angle(foe, f), stand);
    if (!canPush && d < towerRange + 38) return offset(target, angle(target, f), towerRange + 77);
    if (target.core && canPush) return offset(target, angle(target, f), stand);
    let x = target.x - sign * (canPush ? stand : towerRange + 60);
    if (!canPush && escort && sign * (x - escort.x) > 0 && sign * (escort.x - f.x) > 0)
      x = escort.x - sign * 40;
    const next = f.x + clamp(x - f.x, -215, 215);
    return { x: next, y: laneHeight(this.map, lane, next) };
  }
  botAttack(f: Fighter, target: Entity) {
    f.angle = angle(f, target);
    f.aim = target;
    f.shooting = true;
    if (this.time >= f.nextShot) this.botShot(f);
  }
  teamAI(f: Fighter) {
    if (f.stun) {
      f.interact = false;
      return;
    }
    if (this.time < f.nextPlan && f.think < this.ai.think * 0.72 && (f.interact || !this.bombAction(f))) return;
    f.nextPlan = this.time + Math.max(0.08, this.ai.think * 0.5);
    const focus = this.fighters[f.focus] ?? this.doubles.find(v => v.id === f.focus) ?? this.beasts.find(v => v.id === f.focus);
    const foe =
      focus && !focus.dead && distance(f, focus) < Math.max(500, basicRange(f.p)) && this.visible(focus, f)
        ? focus
        : closest(f, this.targets(f), Math.max(475, basicRange(f.p)));
    const bomb = roundMode(this.mode);
    const alarm = bomb ? null : guardOrder(this, f) ?? null;
    let goal = bomb ? this.bombGoal(f, foe) : this.towerGoal(f, foe, alarm);
    const task = this.bombAction(f);
    const carrier = bomb && this.fighters[this.bomb.owner];
    if (
      carrier &&
      f.team === carrier.team &&
      f !== carrier &&
      f.gear[4] &&
      !f.toss &&
      this.time > (this.plan.smoked || 0) &&
      this.strategy > 0
    ) {
      const site = closest(carrier, this.sites)!;
      if (distance(site, carrier) < 455 && distance(f, site) < 510 && this.throwItem(f, 4, offset(site, 0, 76)))
        this.plan.smoked = this.time + 5;
    }
    f.interact =
      !!task && (this.bomb.site < 0 || !this.fighters.some((v) => v !== f && v.team === f.team && v.action > 0));
    if (bomb && this.strategy >= 1 && this.time >= f.nextUtility && !f.windup) {
      const cover =
        (task && f) || this.fighters.find((a) => a.team === f.team && a.action && distance(f, a) < 485);
      const item = cover || f.hp < f.max * 0.4 ? 4 : foe && (foe.action || foe.windup) ? 5 : 6;
      const chosen = f.gear[item] ? item : foe && [5, 6].find((i) => f.gear[i]);
      const landing = chosen === 4 ? (task ? f : cover || f) : foe && this.intercept(f, foe);
      if (chosen && landing && (foe || cover) && this.throwItem(f, chosen, landing)) f.nextUtility = this.time + 5;
    }
    if (f.interact) {
      f.mx = f.my = 0;
      f.sprint = false;
      return;
    }
    if (!goal) return;
    const emergency = !!alarm ||
      bomb &&
      (this.timer < 11 ||
        this.bomb.owner === f.id ||
        this.bomb.site >= 0 ||
        (this.bomb.owner == null && f.team === this.attacking));
    if (!bomb) {
      const hazard = this.fields.find(z => z.f.team !== f.team && distance(z, f) < z.r + 15);
      if (hazard) goal = offset(hazard, angle(hazard, f), hazard.r + 75);
      else if (foe && (!alarm || distance(f, alarm.tower) < 380)) goal = kite(this, f, foe, goal);
    } else if (!emergency && this.strategy > 0) {
      const fire = this.fields.find((z) => z.f.team !== f.team && distance(z, f) < z.r + 15);
      if (fire) goal = offset(fire, angle(fire, f), fire.r + 75);
      else if (foe && distance(f, foe) < 330 && f.hp < f.max * 0.38) {
        const kit = closest(
          f,
          this.items.filter((p) => p.kind === 'hp'),
          440,
        );
        goal = this.nearbyPack(f, 460) || kit || offset(f, angle(foe, f), 185);
      } else if (foe && distance(f, goal) < 185 && !f.retreat && this.clearLine(f, foe)) {
        const d = distance(f, foe);
        const range = Math.max(80, basicRange(f.p) - 65);
        const circle = offset(foe, angle(foe, f) + f.direction * 0.45, Math.min(range, d + 90));
        if (
          this.clearLine(f, circle, 16) &&
          !this.towers?.some((u) => u.team !== f.team && u.hp && distance(circle, u) < towerRange && distance(f, u) > towerRange)
        )
          goal = circle;
      }
    }
    // 闪光和燃烧弹有飞行时间。高难度队员按落点躲避，读条时优先保住进度。
    if (this.strategy >= 2 && !f.windup) {
      const threat = this.grenades.find(
        (g) =>
          g.i !== 4 &&
          this.fighters[g.owner].team !== f.team &&
          distance(g, f) < combat.equipment[g.i].r! + 18 &&
          this.clearLine(g, f),
      );
      if (threat && this.timer > 5) {
        const dir = angle(threat, f);
        goal = offset(threat, dir, combat.equipment[threat.i].r! + 60);
        if (
          this.strategy === 3 &&
          threat.life < 0.32 &&
          f.energy > 32 &&
          this.clearLine(f, offset(f, dir, 120), 16)
        )
          this.dodge(f, dir);
      }
    }
    if (!bomb || !emergency || this.timer > 14) goal = this.evade(f, goal) || goal;
    const dist = distance(f, goal);
    f.sprint = (emergency || !foe || f.retreat) && dist > 300 && f.energy > (emergency ? 30 : 66);
    if (dist < 32) {
      f.mx = f.my = 0;
      return;
    }
    const step = this.waypoint(f, goal);
    const heading = angle(f, step),
      speed = 0.6 + this.ai.rate * 0.4;
    f.mx = sim.cos(heading) * speed;
    f.my = sim.sin(heading) * speed;
    const block = this.blocks.find((b) => touchRect(offset(f, heading, 36), b, 17));
    if (block && (f.stuck || !foe)) this.botAttack(f, block);
  }
  loadMap() {
    const { blocks, supplies, sites, brush, camps, stations } = layout(this.map, this.mode);
    this.stations = stations;
    const from = ((this.round || 1) + this.map) % 2;
    this.delivery = { ...stations[from], to: 1 - from, owner: null, done: this.mode === 'duel' || this.mode === 'gift' || this.mode === 'city' };
    this.brush = brush;
    this.camps = camps;
    this.blocks = blocks;
    if (roundMode(this.mode)) this.sites = sites;
    for (const p of supplies) this.drop(p, p.kind);
  }
  // 三项独立可完成的本局任务，每人仅结算一次；爆破换边、推塔复活不重置。
  storyMissions() {
    const [a, ad, b, bd, c] = arenas[this.map].chapter;
    const third: [string, number] =
      this.mode === 'solo'
        ? ['在安全区内存活 35 秒', 35]
        : this.mode === 'tower'
          ? ['对敌方建筑造成 180 点伤害', 180]
          : ['完成一次装置操作，或累计 2 次击败/助攻', 2];
    return [
      { title: a, text: ad + ' 到达任意青色菱形联络站。', target: 1, gold: 80, xp: 30, hp: 25 },
      { title: b, text: bd + ' 对敌方英雄造成 160 点伤害。', target: 160, gold: 100, xp: 40, hp: 35 },
      { title: c, text: third[0], target: third[1], gold: 120, xp: 50, hp: 45 },
    ];
  }
  storyProgress(f: Fighter) {
    return [
      f.story.visited,
      f.total,
      this.mode === 'solo'
        ? f.story.safe
        : this.mode === 'tower'
          ? f.siegeDamage
          : f.story.actions
            ? 2
            : f.kills + f.assists,
    ];
  }
  tickStory(f: Fighter, dt: number) {
    if (f.dead || f.story.done === 7) return;
    if (!f.story.visited && this.stations.some((p) => distance(f, p) <= 90)) f.story.visited = 1;
    if (this.mode === 'solo' && distance(f, CENTER) <= this.radius) f.story.safe = Math.min(35, f.story.safe + dt);
    const progress = this.storyProgress(f);
    this.storyMissions().forEach((q, i) => {
      if (f.story.done & (1 << i) || progress[i] + 1e-6 < q.target) return;
      f.story.done |= 1 << i;
      if (this.teamGame) this.reward(f, q.gold, q.xp);
      else {
        f.gold += q.gold;
        // 乱斗经验用于原有两阶段进化，不套用团战的等级公式。
        f.xp += q.xp;
      }
      this.heal(f, q.hp);
      this.text(f, '任务完成 +' + q.gold + '金 +' + q.xp + '经验', '#a3f9ff');
      if (f === this.me) {
        this.hint('剧情任务完成 · ' + q.title, 2.5);
        this.play('item');
      }
    });
  }
  buyStorySupply(f: Fighter) {
    if (this.mode === 'duel' || this.teamGame || this.rank || f.dead || f.gold < 100 || (f.hp >= f.max && f.energy >= 100)) return false;
    f.gold -= 100;
    this.heal(f, 35);
    f.energy = Math.min(100, f.energy + 25);
    this.text(f, '剧情补给', '#a3f9ff');
    return true;
  }
  tickDelivery() {
    const q = this.delivery;
    if (q.done) return;
    if (q.owner == null) {
      const f = closest(
        q,
        this.fighters.filter((v) => !v.dead),
        72,
      );
      if (f) {
        q.owner = f.id;
        this.text(f, '已取件 · 前往信封标记', '#ffe787');
      }
      return;
    }
    const f = this.fighters[q.owner];
    q.x = f.x;
    q.y = f.y;
    if (f.dead) {
      q.owner = null;
      return;
    }
    if (distance(f, this.stations[q.to]) > 86) return;
    q.done = true;
    f.objectives += 1;
    this.heal(f, 60);
    f.energy = 100;
    this.reward(f, 200);
    this.hint(f.name + ' 送达了' + arenas[this.map].parcel);
  }
  free(f: Point, radius = walkRadius) {
    // 从障碍内部沿最短轴推出，保留贴墙滑行。
    for (const b of this.blocks) {
      if (!touchRect(f, b, radius)) continue;
      let dx = f.x - b.x,
        dy = f.y - b.y,
        px = b.w / 2 + radius - Math.abs(dx),
        py = b.h / 2 + radius - Math.abs(dy);
      if (px < py) f.x += Math.sign(dx || 1) * px;
      else f.y += Math.sign(dy || 1) * py;
    }
    const left = arenaLeft(f.x);
    f.x = clamp(f.x, left + 20, left + WORLD - 20);
    f.y = clamp(f.y, 20, WORLD - 20);
  }
  drop(p: Point, kind: string) {
    if (this.mode === 'duel') return;
    const obj = { x: p.x, y: p.y, kind };
    this.free(obj);
    this.items.push(obj);
  }
  visible(v: Entity, f: Fighter) {
    if(this.screened)return !v.hidden;
    if (this.caseFile && v !== f && this.caseFile.black > this.time && distance(v, f) > 200) return false;
    if (v.team === f.team) return true;
    if (this.city && this.city.towers.some(t => t.carrier === v.id && v.id >= 0)) return true;
    const revealed = !!f.scan || marked(this, v.id, f.team);
    return !this.concealed(v, f, revealed) && (!v.invis || revealed || distance(v, f) < 83);
  }
  targetable(v: Fighter, f: Fighter) {
    return v.owner == null || !!v.beast || (!f.scan && !marked(this, v.id, f.team));
  }
  targets(f: Fighter) {
    return this.enemies(f).filter((v) => this.visible(v, f) && this.targetable(v, f));
  }
  enemies(f: Fighter) {
    return this.combatants().filter((o) => o.team !== f.team && !o.dead);
  }
  effect(type: string, p: Point, color: string, r = 0, life = 0.34, extra = {}) {
    // Only the authority uses the actor link for visibility. Never serialize it.
    const subject = (type === 'impact' || type === 'text') && 'id' in p && typeof p.id === 'number' ? p.id : undefined;
    this.fx.push({ type, x: p.x, y: p.y, color, r, d: life, life, subject, ...extra });
  }
  ring(p: Point, color: string, r: number) {
    this.effect('ring', p, color, r);
  }
  text(p: Point, msg: string | number, color = '#fff') {
    this.effect('text', p, color, 0, 0.73, { msg, dx: this.rng.next('display') * 24 - 12 });
  }
  hint(t: string, d = 1.25) {
    this.notice = t;
    this.noticeTime = d;
  }
  tremor(f: Point, n: number) {
    if (distance(f, this.me) < 460) this.shake = Math.max(this.shake, n);
  }
  smash(b: Entity, amount: number, owner: Fighter) {
    if (!b.hp) return;
    b.flash = 0.09;
    b.hp = Math.max(0, b.hp - amount);
    if (b.hp) return;
    this.grid = null;
    this.effect('burst', b, '#c6ccff', b.w * 0.84, 0.45);
    this.tremor(b, 4);
    if (b.type === 'car') {
      this.ring(b, '#ff933f', 132);
      this.zone(owner, b, 132, 2, 'fire', 6);
    }
    if (b.type !== 'ice' && (b.type === 'box' || this.rng.next() < 0.42))
      this.drop(b, this.rng.next() < 0.54 ? 'hp' : 'energy');
  }
  heal(f: Fighter, n: number, cap = Infinity) {
    const amount = Math.min(healing(f, n), cap, f.max - f.hp);
    if (amount > 0 && !f.dead) {
      f.hp += amount;
      if (this.mode === 'tower' ? amount >= 0.5 : amount > 3) {
        // 一次范围攻击会命中多个单位，把相邻的治疗数字合并显示。
        if (!f.healPopup || f.healPopup.life < 0.4 || !this.fx.includes(f.healPopup)) {
          f.healPopup = {
            type: 'text',
            subject: f.id,
            x: f.x,
            y: f.y + 22,
            dx: 34,
            r: 0,
            color: '#79ffc2',
            life: 0.73,
            d: 0.73,
            total: 0,
          };
          this.fx.push(f.healPopup);
        }
        f.healPopup.total += amount;
        f.healPopup.msg = '+' + Math.round(f.healPopup.total);
      }
    }
  }
  hit(v: Fighter, f: Fighter | null, amount: number, knock = 0, from: Entity | null = f, area = false,
      skill = f?.casting, projectile?: Entity) {
    if (v.dead || (f && (v.team === f.team || v.ghost > 0))) return false;

    const image = v.owner != null;
    const proxy = f?.owner != null;
    const source = proxy ? this.fighters[f!.owner] : f;
    if (proxy && source?.dead) return false;
    const low = !!source && source.hp > 0 && source.hp <= source.max * 0.2;
    if (area && image && !v.beast) amount *= 1.5;
    const armor =
      (1 - 0.14 * combat.gearPower(v, 1)) * (v.hp < v.max * 0.35 ? 1 - 0.15 * combat.gearPower(v, 18) : 1);
    if (f) {
      if (this.caseFile) amount *= covert.combatScale(this, source!, image ? this.fighters[v.owner] : v);
      amount *= 0.69 * f.dmg * (f.awake ? 1.26 : 1) * (!source!.human && v.human ? this.ai.damage : 1);
      const defense = v.block ? 0.44 : v.fury ? 0.72 : 1;
      if (f.fury) amount *= 1.3;
      if (v.block && distance(v, f) < 160) {
        f.kx += sim.cos(angle(v, f)) * 280;
        f.ky += sim.sin(angle(v, f)) * 280;
      }
      if (knock) {
        if (Math.abs(knock) >= 180) this.interrupt(v);
        let a = angle(from ?? f, v);
        v.kx += sim.cos(a) * knock;
        v.ky += sim.sin(a) * knock;
      }
      if (f.red) amount *= 1.15;
      const reflected = !!projectile?.reflected || projectile?.type === 'return';
      amount *= heroDamage(f, v, reflected);
      if (image && !v.beast && projectile && !projectile.pierce) {
        const owner = this.fighters[v.owner];
        const x = owner.x - projectile.x, y = owner.y - projectile.y;
        const { vx, vy } = projectile;
        const speed2 = vx * vx + vy * vy;
        const ahead = x * vx + y * vy;
        const inPath = ahead > 0 && ahead <= speed2 * projectile.life &&
          (x * vy - y * vx) ** 2 < speed2 * (19 + projectile.r) ** 2 && this.clearLine(v, owner);
        const weak = owner.hp < owner.max * 0.35;
        const resist = (1 - 0.14 * combat.gearPower(owner, 1)) * (weak ? 1 - 0.15 * combat.gearPower(owner, 18) : 1);
        const lethal = amount * heroDamage(f, owner, reflected) * (weak ? 1 + 0.15 * combat.gearPower(f, 17) : 1) *
          Math.max(0.35, resist * (owner.block ? 0.44 : owner.fury ? 0.72 : 1));
        if (owner.p === UDON && !owner.dead && owner.hp <= lethal && !(this.freight && f.team === 1) &&
            (v.swapSpeed || v.style === 'decoy' || (inPath && !owner.ghost))) owner.feat = true;
      }
      if (v.hp < v.max * 0.35) amount *= 1 + 0.15 * combat.gearPower(f, 17);
      amount *= Math.max(0.35, defense * armor);
      // 盗贼可以牵制和打断，不能用攻击收割英雄，也不能靠地上未失窃的包裹得分。
      if (this.freight && f.team === 1) amount = Math.min(amount * 0.65, Math.max(0, v.hp - 1));
      // 仅凭视野内的小额命中短暂降权，换位后清空判断。
      if (!image && !v.human && this.doubles.length && amount > 0 && amount < 6 && this.visible(f, v)) {
        (v.observed ??= new Map()).set(f.id, this.time + Math.min(2, 6 - amount));
      }
      if (!image && !proxy && f.gear[7]) this.heal(f, Math.min(amount, v.hp) * 0.1 * combat.gearPower(f, 7));
      f = source!;
      if (!image) {
        if (this.caseFile) {
          f.combatTarget = v.id;
          v.combatTarget = f.id;
          f.combatUntil = v.combatUntil = this.time + 2.5;
        }
        if (this.teamGame && !proxy) this.reward(f, 0, Math.min(amount, v.hp) * 0.065);
        f.total += Math.min(amount, v.hp);
        if (this.teamGame && amount > 0) v.contributors[f.id] = this.time;
        f.charge = clamp(f.charge + amount * 0.27, 0, 100);
      }
      const heavy = amount >= 24 || (amount >= 8 && Math.abs(knock) >= 270);
      if (amount > 0 && (v.human || f.human || amount > 8 || heavy)) {
        this.effect('text', v, heavy ? '#ffcc64' : '#fff6cf', heavy ? 1 : 0, 0.67, {
          msg: Math.max(1, Math.round(Math.min(amount, v.hp))), dx: this.rng.next('display') * 30 - 15,
        });
      }
      if (heavy) this.effect('heavy', v, '#ffb75a', 54, 0.24, { subject: v.id, attacker: f.id });
    }
    if (!f) amount *= Math.max(0.35, armor);
    if (image) {
      v.lastHurt = this.time;
      v.hp = Math.max(0, v.hp - amount);
      v.flash = 0.085;
      if (!v.hp) {
        if (v.beast) removeBeast(this, v);
        else shatter(this, v as Double);
      }
      return true;
    }
    if (this.caseFile) covert.hit(this, v, f);
    v.lastHurt = this.time;
    v.hp = Math.max(0, v.hp - amount);
    v.flash = 0.085;
    v.charge = clamp(v.charge + amount * 0.18, 0, 100);
    if (v === this.me && amount >= 7) {
      this.tremor(v, 4);
      this.play('hit');
    }
    if (v.hp > 0) return true;
    if (!this.caseFile) {
      dismiss(this, v);
      clearPack(this, v);
    }
    if (this.caseFile) {
      covert.down(this, v, f);
      return true;
    }
    this.dropBomb(v);
    v.dead = true;
    if (this.timedRefund && this.refunds) delete this.refunds[v.id];
    if (!this.teamGame) v.eliminatedAt = this.time;
    v.blind = v.flash = 0;
    this.interrupt(v);
    v.deaths++;
    for (const [id, when] of Object.entries(v.contributors)) {
      const ally = this.fighters[+id];
      if (ally && ally !== f && this.time - Number(when) <= 8) ally.assists++;
    }
    if (this.freight) dropFreight(this, v);
    if (this.gifts) dropGifts(this,v);
    if (this.city) dropCity(this, v);
    v.respawn = this.city ? cityRules.respawn : this.gifts ? 5 : this.freight ? parcelRules.revive : 6;
    v.action = 0;
    v.rank = this.fighters.filter((o) => !o.dead).length + 1;
    this.effect('elimination', v, v.color, 95, 0.5, {
      subject: v.id, attacker: f?.id,
      // Only the finishing blow counts, including delayed shots, zones and copied casts.
      msg: f && skill != null && skill % 3 === 2 ? skill : undefined,
    });
    if (f) onDefeat(this, f, v, skill);
    v.returnAt = undefined;
    this.ring(v, v.color, 100);
    this.drop(v, 'hp');
    defeat(this, v, f, from?.neutral ? '野怪' : from?.minion ? '兵线' : from ? '防御塔' : '风暴', low);
    if (f) {
      f.kills++;
      if (this.mode === 'duel') return true;
      this.reward(f, roundMode(this.mode) ? 300 : 180, 45);
      f.charge = Math.min(100, f.charge + 12);
      if (!f.dead) this.heal(f, 16);
      if (f === this.me) {
        this.play('kill');
        this.hint('击败 ' + v.name + (this.mode === 'tower' ? '  +180 金币 · +45 经验' : '  +16 生命'));
      }
    }
    return true;
  }
  zone(f: Fighter, p: Point, r: number, life: number, type: string, dmg: number) {
    const colors: Record<string, number> = {
      mind: 18,
      web: 19,
      wind: 8,
      ice: 9,
      turret: 13,
      smoke: 15,
      shadow: 17,
      heavy: 0,
      gravity: 0,
      fire: 1,
      storm: 2,
      thorn: 3,
      void: 6,
    };
    const z: Entity = {
      x: p.x,
      y: p.y,
      r,
      d: life,
      life,
      type,
      dmg,
      f,
      tick: 0.1,
      color: this.castList?.find((o) => o.p === colors[type])?.color || POWERS[colors[type]].color,
    };
    this.fields.push(z);
    if (f.casting !== undefined) z.fromSkill = f.casting;
    this.ring(p, z.color, r);
    return z;
  }
  blast(f: Fighter, center: Point, r: number, amount: number, force: number, color: string, smash = amount) {
    this.ring(center, color, r);
    this.tremor(center, 6);
    const reaches = (v: Point) => distance(center, v) < r + 15;
    if (amount > 0) checkDodge(this, f, reaches);
    for (const v of this.enemies(f)) if (reaches(v)) this.hit(v, f, amount, force, center, true);
    for (const u of this.units(f)) if (distance(center, u) < r + u.r) this.damageUnit(u, amount, f);
    for (const b of this.blocks) if (b.hp && distance(center, b) < r + b.w * 0.4) this.smash(b, smash, f);
  }
  shoot(f: Fighter, a: number, damage = 12, speed = 570, type = 'bolt', color = f.color) {
    const vel = polar(a, speed);
    this.shots.push({
      ...offset(f, a, muzzle),
      origin: { x: f.x, y: f.y },
      firedAt: this.time,
      fromSkill: f.casting,
      vx: vel.x,
      vy: vel.y,
      damage,
      f,
      type,
      color,
      life: (type === 'bolt' ? basicRange(f.p) : 610) / speed,
      r: type === 'bolt' ? boltRadius : type === 'nova' ? 12 : 9,
    });
  }
  spend(f: Fighter, cost: number) {
    if (f.energy < cost) {
      if (!f.over) {
        f.over = 2.4;
        this.text(f, '过载', '#ff6666');
        if (f === this.me) this.hint('体力不足 · 过载 2.4 秒');
      }
      return false;
    }
    f.energy -= cost;
    f.wait = 0.48;
    return true;
  }
  dodge(f: Fighter, a: number) {
    if (this.city && carryingCity(this, f)) return;
    if (f.windup || f.dash || f.root || f.over || f.stun || !this.spend(f, 12)) return;
    f.dash = 2.1;
    f.evade = f.ghost ? null : { x: f.x, y: f.y, until: this.time + 0.16 };
    f.ghost = 0.3;
    this.lunge(f, a, 120, 0, f.color);
  }
  lunge(f: Fighter, a: number, length: number, damage: number, color: string, knock = 0, grantGhost = true) {
    if (f.root) return;
    const start = { x: f.x, y: f.y },
      victims = new Set();
    for (let t = 0; t < length; t += 9) {
      let next = offset(f, a, Math.min(9, length - t));
      const b = this.blocks.find((b) => touchRect(next, b, 16));
      if (b) {
        if (damage) this.smash(b, damage * 2, f);
        if (b.hp) break;
      }
      if (damage)
        for (const u of this.units(f))
          if (!victims.has(u) && distance(next, u) < u.r + 34) {
            victims.add(u);
            this.damageUnit(u, damage, f);
          }
      f.x = next.x;
      f.y = next.y;
      if (damage)
        for (let v of this.enemies(f))
          if (!victims.has(v) && distance(f, v) < 52) {
            victims.add(v);
            this.hit(v, f, damage, knock, start, true);
          }
    }
    this.free(f);
    if (grantGhost) f.ghost = 0.22;
    this.effect('line', start, color, 24, 0.28, { subject: f.id, to: { x: f.x, y: f.y } });
    return start;
  }
  martialStrike(f: Fighter, a: number, r: number, damage: number, type: string) {
    const sweep = type === 'sweep';
    const reaches = (v: Point, extra = 0) =>
      distance(f, v) <= r + extra && (sweep || sim.cos(angle(f, v) - a) >= sim.cos(punchHalfAngle) - 1e-9);
    if (damage > 0) checkDodge(this, f, start => reaches(start) && this.clearLine(f, start));
    for (const v of this.enemies(f)) {
      if (!reaches(v) || !this.clearLine(f, v)) continue;
      const bonus = type === 'shoulder' && v.hp <= v.max * 0.4 ? 38 : 0;
      if (this.hit(v, f, damage + bonus, 0, f, true)) this.effect('impact', v, f.color, 9, 0.16);
    }
    for (const u of this.units(f)) if (reaches(u, u.r) && this.clearLine(f, u)) {
      this.damageUnit(u, damage, f);
      this.effect('impact', u, f.color, 9, 0.16);
    }
    for (const o of this.blocks) {
      const edge = { x: clamp(f.x, o.x - o.w / 2, o.x + o.w / 2), y: clamp(f.y, o.y - o.h / 2, o.y + o.h / 2) };
      if (o.hp && reaches(edge)) this.smash(o, damage, f);
    }
    this.effect(type, f, f.color, r, sweep ? 0.27 : 0.19, { dx: a });
  }
  fire(f: Fighter, a: number) {
    if (f.owner != null || f.attack || f.dead || f.stun || f.windup) return;
    f.attack = (basicInterval(f.p) / attackRate(f) * (f.rapid ? 0.145 / 0.3 : 1) * (f.awake ? 0.74 : 1)) / (1 + 0.2 * combat.gearPower(f, 9));
    if (melee(f.p)) this.martialStrike(f, a, basicRange(f.p), basicDamage(f.p) + 3 * combat.gearPower(f, 21), 'punch');
    else
      this.shoot(
        f,
        a,
        basicDamage(f.p) + 3 * combat.gearPower(f, 21),
        570 * (1 + 0.2 * combat.gearPower(f, 19)),
      );
    if (f === this.me) this.play('shot');
  }
  awaken(f: Fighter) {
    if (f.windup || f.charge < 100 || f.awake || f.dead || f.stun) return;
    f.charge = 0;
    f.awake = 8;
    f.energy = 100;
    f.over = 0;
    f.cd.fill(0);
    this.ring(f, '#eaff54', 150);
    this.effect('rise', f, '#eaff54', 75, 0.75, { subject: f.id });
    this.text(f, '觉醒！', '#eaff54');
    if (f === this.me) this.play('start');
  }
  aimInfo(f: Fighter, aim: Entity) {
    const a = angle(f, aim);
    const candidates = this.targets(f).filter(v => distance(f, v) <= skillTargetRange);
    const target = closest(aim, candidates);
    // Borrow from a teammate without ever putting them in the hostile target pool.
    // A tie keeps the original enemy lock. Allied summons are not player seats.
    let source = null;
    if (f.p === MIRROR) {
      const allies = this.fighters.filter(v => v.id !== f.id && v.team === f.team && !v.dead &&
        distance(f, v) <= skillTargetRange && this.visible(v, f));
      source = closest(aim, allies, target ? distance(aim, target) : Infinity) ?? target;
    }
    return {
      a,
      point: offset(f, a, Math.min(placementRange, distance(f, aim))),
      target,
      source,
      power: source?.p === MIRROR ? 0 : source?.p ?? f.p,
    };
  }
  cast(f: Fighter, i: number, aim: Entity, released: number | null = null) {
    if (f.owner != null || f.dead || f.windup || f.stun || (released === null && (f.cd[i] || f.over))) return false;
    const { target, source, power, point, a } = this.aimInfo(f, aim);
    const p = released ?? power;
    if (p === MIRROR) {
      if (f === this.me) this.hint('靠近可见的队友或敌人才能复制');
      return false;
    }
    const code = p * 3 + i,
      skill = POWERS[f.p].skills[i];
    if (f.root && [4, 7, 12, 15, 30, 45, 58, 63, 70, 71].includes(code)) return false;
    if (p === UDON && i !== 2) {
      const list = copies(this, f);
      if (!i && list.length >= 2) {
        if (f === this.me) this.hint('已有两个分身');
        return false;
      }
      if (i === 1 && list.length && !exchange(this, f, aim)) {
        if (f === this.me) this.hint('分身超出换位距离');
        return false;
      }
    }
    if (needsEnemyTarget(code) && !target) {
      if (f === this.me) this.hint('请靠近可见的对手');
      return false;
    }
    const supply =
      code === 43 &&
      closest(
        aim,
        this.items.filter((o) => distance(o, f) < 700),
      );
    if (code === 43 && !supply) {
      if (f === this.me) this.hint('附近没有可交换的补给');
      return false;
    }
    if (released === null) {
      if (!this.spend(f, skill[2] * (f.awake ? 0.65 : 1))) return false;
      const rate = (f.trait === '专注' ? 0.97 : 1) * f.cooling * (f.awake ? 0.65 : 1) * (f.blue ? 0.8 : 1);
      // 限制防御和恢复技能叠满冷却装备后的连续覆盖。
      const guarded = [13, 16, 18, 31, 32, 37, 38, 48, 50, 61, 62].includes(code);
      f.cd[i] = skill[3] * Math.max(guarded ? 0.6 : 0, rate);
      if (i === 2) {
        f.windup = { left: combat.windupSeconds, power: p, aim: { x: aim.x, y: aim.y } };
        if (p === CHARLOTTE) f.windup.heading = a;
        return true;
      }
    }

    const c = this.castList?.find((o) => o.p === p)?.color || POWERS[p].color;
    if (i === 2) f.ultTime = this.time;
    if (f.profile && i === 2 && f.id === 0) {
      this.special = { profile: f.profile, title: f.profile.ability, time: this.time };
    }
    if (f === this.me) this.play('skill');
    if (f.p === MIRROR) {
      this.effect('line', f, c, 4, 0.2, { to: released === null && source ? source : aim });
      this.text(f, '复制 · ' + POWERS[p].skills[i][0], c);
    }
    const startCast = beginCast(this, f);
    f.casting = code;
    switch (code) {
      case 0:
        this.zone(f, point, 126, 2, 'heavy', 8);
        break;
      case 1:
        this.blast(f, f, 192, 27, 860, c);
        f.boost = 2;
        break;
      case 2:
        this.zone(f, point, 186, 2.7, 'gravity', 7);
        break;
      case 3:
        this.shoot(f, a, 53, 770, 'nova', c);
        break;
      case 4: {
        const start = this.lunge(f, a, 206, 26, c);
        if (!start) break;
        for (let j = 0; j <= 3; j++)
          this.zone(f, offset(start, a, (distance(f, start) * j) / 3), 53, 2, 'fire', 4);
        break;
      }
      case 5:
        this.zone(f, point, 159, 4, 'fire', 13);
        break;
      case 6: {
        let t = closest(
          aim,
          this.enemies(f).filter((v) => distance(f, v) < 410),
          142,
        );
        if (!t) {
          this.shoot(f, a, 24, 820, 'spark', c);
          break;
        }
        const struck = new Set();
        let prev = f;
        while (t && struck.size < 3) {
          this.effect('lightning', prev, c, 5, 0.27, { to: t });
          this.hit(t, f, 34 - struck.size * 3);
          struck.add(t);
          prev = t;
          t = closest(
            prev,
            this.enemies(f).filter((v) => !struck.has(v)),
            218,
          );
        }
        break;
      }
      case 7:
        this.lunge(f, a, Math.min(distance(f, aim), 220), 0, c);
        this.blast(f, f, 107, 21, 190, c);
        break;
      case 8:
        this.zone(f, point, 150, 3.3, 'storm', 11);
        break;
      case 9:
        this.shoot(f, a, 31, 680, 'seed', c);
        break;
      case 10:
        this.heal(f, 38);
        f.boost = 2.5;
        this.ring(f, c, 98);
        break;
      case 11:
        this.zone(f, point, 168, 4.2, 'thorn', 8);
        break;
      case 12:
        this.lunge(f, a, 255, 33, c, 230);
        f.ghost = 0.34;
        break;
      case 13:
        f.boost = f.rapid = 3;
        f.ghost = 0.28;
        this.ring(f, c, 97);
        break;
      case 14:
        f.combo = 5;
        f.ghost = 0.4;
        f.cut = 0;
        this.ring(f, c, 290);
        break;
      case 15: {
        const locked = closest(f, this.targets(f), 340);
        const dir = locked ? angle(f, locked) : a;
        this.lunge(f, dir, locked ? Math.min(175, Math.max(90, distance(f, locked) - 24)) : 155, 42, c, 980);
        this.blast(f, f, 82, 11, 300, c, 120);
        break;
      }
      case 16:
        f.block = 1.8;
        this.blast(f, f, 150, 22, 500, c);
        break;
      case 17: {
        const locked = closest(f, this.targets(f), 300);
        const dir = locked ? angle(f, locked) : a;
        if (locked) this.lunge(f, dir, Math.min(135, Math.max(70, distance(f, locked) - 22)), 64, c, 1080);
        this.blast(f, f, 245, 42, 840, c, 190);
        break;
      }
      case 18:
        f.absorb = 1.5;
        this.ring(f, c, 114);
        break;
      case 19: {
        const n = 3 + f.stock;
        for (let j = 0; j < n; j++) this.shoot(f, a + (j - (n - 1) / 2) * 0.125, 14, 575, 'return', c);
        f.stock = 0;
        break;
      }
      case 20:
        this.zone(f, point, 176, 3, 'void', 5);
        break;
      case 24:
        this.shoot(f, a, 46, 820, 'gust', c);
        for (const b of this.shots)
          if (b.f.team !== f.team && distance(b, f) < 205) {
            const wind = polar(a, 720);
            b.vx += wind.x;
            b.vy += wind.y;
          }
        this.ring(f, c, 205);
        break;
      case 25:
        f.boost = 3;
        f.ghost = 0.58;
        this.ring(f, c, 102);
        break;
      case 26:
        this.zone(f, point, 164, 3.6, 'wind', 9);
        break;
      case 27:
        this.shoot(f, a, 37, 815, 'frost', c);
        break;
      case 28: {
        const o = offset(f, a, clamp(distance(f, point), 102, 284)),
          vertical = Math.abs(sim.cos(a)) > 0.707;
        const wall = {
          ...o,
          w: vertical ? 28 : 158,
          h: vertical ? 158 : 28,
          hp: 76,
          max: 76,
          flash: 0,
          type: 'ice',
          life: 5,
        };
        if (
          this.blocks.some((b) => touchRect(wall, b, Math.max(wall.w, wall.h) * 0.5)) ||
          this.combatants().some((v) => touchRect(v, wall, 19))
        ) {
          this.blast(f, f, 137, 19, 310, c);
          f.block = 2;
        } else this.blocks.push(wall);
        break;
      }
      case 29:
        this.zone(f, point, 154, 4, 'ice', 11);
        break;
      case 30:
        this.lunge(f, a, 170, 25, c, 500);
        f.block = 0.8;
        break;
      case 31:
        f.counter = 1.8;
        this.ring(f, c, 96);
        break;
      case 32:
        f.block = 2;
        this.blast(f, f, 205, 39, 820, c);
        break;
      case 33: {
        const t = target || aim,
          lead = distance(f, t) / 980;
        this.shoot(f, angle(f, { x: t.x + (t.vx || 0) * lead, y: t.y + (t.vy || 0) * lead }), 40, 980, 'aim', c);
        break;
      }
      case 34:
        f.scan = 6;
        f.ghost = 0.85;
        f.boost = 2;
        this.ring(f, c, 320);
        break;
      case 35:
        f.rapidAim = 4;
        f.scan = 5;
        f.reload = 0;
        this.ring(f, c, 155);
        break;
      case 36:
        this.shoot(f, a, 37, 740, 'leech', c);
        break;
      case 37:
        f.regenTime = 5;
        this.ring(f, c, 82);
        break;
      case 38:
        f.root = f.slow = f.burn = 0;
        this.heal(f, 48);
        this.blast(f, f, 165, 27, 300, c);
        break;
      case 39:
        for (let n = -2; n <= 2; n++) this.shoot(f, a + n * 0.145, 14, 670, 'pellet', c);
        break;
      case 40: {
        const turret = this.zone(f, point, 28, 5, 'turret', 0);
        this.free(turret);
        break;
      }
      case 41:
        this.blast(f, f, 200, 28, 250, c, 170);
        for (let j = 0; j < 24; j++) this.shoot(f, a + (j * Math.PI) / 12, 21, 585, 'pellet', c);
        break;
      case 42:
      case 43: {
        const t = code === 43 ? supply : target;
        if (!t) { f.casting = undefined; return false; }
        this.effect('lightning', f, c, 6, 0.38, { to: { x: t.x, y: t.y } });
        [t.x, f.x] = [f.x, t.x];
        [t.y, f.y] = [f.y, t.y];
        if (code === 42) {
          this.hit(target!, f, 41);
          t.slow = 1;
        }
        f.ghost = 0.33;
        this.ring(f, c, 82);
        break;
      }
      case 44:
        for (const v of this.enemies(f))
          if (distance(v, target!) < 225) {
            this.effect('line', v, c, 8, 0.4, { to: point });
            const q = offset(point, angle(point, v), 38);
            v.x = q.x;
            v.y = q.y;
            this.free(v);
            v.root = 0.65;
          }
        this.blast(f, point, 152, 58, 240, c);
        break;
      case 45:
        this.lunge(f, a, 188, 34, c);
        f.invis = 1;
        break;
      case 46:
        f.boost = f.invis = 2.8;
        this.ring(f, c, 54);
        break;
      case 47:
        this.zone(f, point, 164, 3.6, 'smoke', 7);
        f.invis = 2;
        break;
      case 48:
      case 50: {
        const then = f.history[0];
        if (then) {
          this.effect('line', f, c, 14, 0.36, { to: then });
          f.x = then.x;
          f.y = then.y;
          this.free(f);
          this.heal(f, Math.max(0, then.hp - f.hp) * 0.65, f.max * 0.25);
        }
        f.ghost = 0.5;
        f.root = 0;
        this.ring(f, c, 75);
        if (code === 50) {
          f.slow = 0;
          for (const k of [0, 1]) f.cd[k] = Math.max(0, f.cd[k] - 2);
          this.blast(f, f, 145, 38, 230, c);
        }
        break;
      }
      case 49:
        for (const v of this.enemies(f)) if (distance(v, point) < 148) this.stagger(v, 1.1);
        this.blast(f, point, 150, 34, 0, c);
        break;
      case 51:
        target!.root = 1;
        this.hit(target!, f, 28);
        this.effect('line', f, c, 6, 0.33, { to: target });
        break;
      case 52: {
        const pos = offset(target!, target!.angle + Math.PI, 45);
        this.effect('line', f, c, 12, 0.25, { to: pos });
        f.x = pos.x;
        f.y = pos.y;
        this.free(f);
        f.ghost = 0.36;
        this.hit(target!, f, 39);
        break;
      }
      case 54: {
        for (const b of this.shots)
          if (b.f.team !== f.team && distance(b, f) < 225) {
            const vel = polar(a, 660);
            b.vx = vel.x;
            b.vy = vel.y;
            b.f = f;
            b.color = c;
          }
        this.blast(f, f, 225, 31, 700, c);
        break;
      }
      case 55: {
        const item = closest(f, this.items, 370);
        if (!item) {
          this.heal(f, 16);
          this.text(f, '凝神', c);
        } else {
          this.effect('line', item, c, 4, 0.32, { to: f });
          item.x = f.x;
          item.y = f.y;
        }
        this.ring(f, c, 370);
        break;
      }
      case 56:
        this.zone(f, point, 148, 2.7, 'mind', 9);
        break;
      case 57: {
        this.effect('line', f, c, 4, 0.39, { to: target });
        if (this.hit(target!, f, 28, -745, f)) target!.slow = 0.9;
        break;
      }
      case 58: {
        const dest = offset(f, a, Math.min(242, distance(f, aim)));
        this.effect('line', f, c, 5, 0.4, { to: dest });
        this.lunge(f, a, distance(f, dest), 24, c);
        f.ghost = 0.35;
        f.boost = 1.35;
        break;
      }
      case 59:
        this.zone(f, point, 176, 3.4, 'web', 8);
        break;
      case 60:
        this.blast(f, f, 164, 31, 345, c, 80);
        break;
      case 61:
        f.block = 1.6;
        f.boost = 2.7;
        this.ring(f, c, 81);
        break;
      case 62:
        f.fury = 3.5;
        f.rapid = 1.2;
        this.blast(f, f, 180, 18, 240, c);
        break;
      case 63:
        this.lunge(f, a, clamp(distance(f, aim) - 32, 9, 205), 32, c, 0, false);
        break;
      case 64:
        this.martialStrike(f, a, 152, 39, 'sweep');
        break;
      case 65:
        this.martialStrike(f, a, 210, 74, 'shoulder');
        break;
      case 66: {
        const locked = closest(
          f,
          this.targets(f).filter((v) => this.clearLine(f, v)),
          560,
        );
        const dest = locked || aim;
        this.shoot(f, angle(f, dest), 35, 900, 'aim', c);
        this.effect('line', f, c, 4, 0.2, { to: dest });
        break;
      }
      case 67: {
        const locked = closest(
          f,
          this.targets(f).filter((v) => this.clearLine(f, v)),
          520,
        );
        if (!locked) {
          if (f === this.me) this.hint('没有可锁定的目标');
          f.casting = undefined;
          return false;
        }
        this.shoot(f, angle(f, locked), 22, 620, 'homing', c);
        this.shots[this.shots.length - 1].target = locked;
        this.shots[this.shots.length - 1].turn = 3.8;
        this.shots[this.shots.length - 1].homingLife = 1.4;
        break;
      }
      case 72: scout(this, f, point); break;
      case 73: callWolf(this, f, a); break;
      case 74: stampede(this, f, a); break;
      case 69:
      case 70:
      case 71:
        split(this, f, i, aim);
        break;
      case 68:
        this.shoot(f, a, 62, 1050, 'pierce', c);
        this.shots[this.shots.length - 1].pierce = 2;
        this.shots[this.shots.length - 1].hitTargets = [];
        break;
      case 53:
        this.zone(f, point, 158, 3, 'shadow', 6);
        break;
    }
    f.casting = undefined;
    release(this, f, code, c, startCast);
    return true;
  }
  takeShot(f: Fighter, b: Entity) {
    b.life = 0;
    if (f.stock < 6) {
      f.stock++;
      this.heal(f, 3);
    }
    this.effect('ring', b, '#fe96ef', 32, 0.2);
  }
  moveShots(dt: number) {
    for (const b of this.shots) {
      if (b.life <= 0) continue;
      const step = Math.min(b.life, dt);
      let suspended = false;
      for (const z of this.fields) {
        if (distance(z, b) > z.r) continue;
        if (z.type === 'mind' && b.f.team !== z.f.team) {
          suspended = true;
          continue;
        }
        if (z.type === 'void' && b.f.team !== z.f.team) {
          this.takeShot(z.f, b);
          break;
        }
        if (z.type === 'gravity' && (z.f === b.f || b.f.team !== z.f.team)) {
          const pull = polar(angle(b, z), dt * 1430);
          b.vx += pull.x;
          b.vy += pull.y;
        }
      }
      if (b.life <= 0) continue;
      if (suspended) continue;
      if (
        b.type === 'homing' &&
        b.homingLife > 0 &&
        b.target &&
        !b.target.dead &&
        b.target.team !== b.f.team &&
        this.clearLine(b, b.target)
      ) {
        const speed = sim.hypot(b.vx, b.vy);
        const desired = angle(b, b.target);
        const current = sim.atan2(b.vy, b.vx);
        const delta = sim.atan2(sim.sin(desired - current), sim.cos(desired - current));
        const next = current + clamp(delta, -b.turn * dt, b.turn * dt);
        const vel = polar(next, speed);
        b.vx = vel.x;
        b.vy = vel.y;
        b.homingLife -= dt;
      } else if (b.type === 'homing') b.homingLife = 0;
      // Include the initial muzzle gap, but never follow the shooter's later position.
      const start = b.origin ?? b;
      const dx = b.x - start.x + b.vx * step, dy = b.y - start.y + b.vy * step;
      const length = sim.hypot(dx, dy);
      const ux = length ? dx / length : 0, uy = length ? dy / length : 0;
      const { wall, blocked, distance: travel } = trace(this.blocks, start, ux, uy, length, b.r);
      b.x = start.x + ux * travel;
      b.y = start.y + uy * travel;
      b.origin = undefined;
      b.life -= step;
      if (b.life <= 1e-9) b.life = 0;
      const catcher = !blocked && this.fighters.find(
        (v) => !v.dead && v.team !== b.f.team && v.absorb && distance(b, v) < 100,
      );
      if (catcher) {
        this.takeShot(catcher, b);
        continue;
      }
      const reflector = !blocked && this.fighters.find(
        (v) => !v.dead && v.team !== b.f.team && v.counter && distance(b, v) < 64,
      );
      if (reflector) {
        const vel = polar(angle(b, b.f), 650);
        b.f = reflector;
        b.reflected = true;
        b.fromSkill = undefined;
        b.color = reflector.color;
        b.vx = vel.x;
        b.vy = vel.y;
        this.ring(reflector, b.color, 60);
        continue;
      }
      const victim =
        !blocked &&
        this.combatants().find(
          (o) =>
            !o.dead &&
            b.f.team !== o.team &&
            projectileContact(o, b, b.r) &&
            !o.ghost &&
            !(b.hitTargets || []).includes(o),
        );
      const unit = !blocked && !victim && this.units(b.f).find((u) => distance(u, b) < u.r + b.r);
      if (!blocked && !victim && !unit) {
        checkProjectile(this, { x: b.x, y: b.y, f: b.f, r: b.r, hitTargets: b.hitTargets });
        if (!b.life) this.effect('expire', b, b.color, b.r, 0.14, { shotKind: b.type });
        continue;
      }
      if (b.pierce > 0 && victim && !b.hitTargets.includes(victim)) {
        b.hitTargets.push(victim);
        this.hit(victim, b.f, b.damage, 0, b.f, false, b.fromSkill, b);
        b.damage *= 0.7;
        b.pierce--;
        this.effect('burst', b, b.color, 25, 0.19);
        continue;
      }
      if (blocked) this.effect('wall', b, b.color, b.r, 0.13, { dx: sim.atan2(-uy, -ux), shotKind: b.type });
      else {
        const hit = victim || unit;
        if (hit) this.effect('impact', hit, b.color, b.r, 0.15, { shotKind: b.type });
      }
      if (b.type === 'nova') {
        this.blast(b.f, b, 86, b.damage, 190, b.color);
        this.zone(b.f, b, 68, 1.5, 'fire', 4);
      } else if (wall) { if (b.f.owner == null) this.smash(wall, b.damage, b.f); }
      else if (unit) { if (b.f.owner == null) this.damageUnit(unit, b.damage, b.f); }
      else if (victim && this.hit(victim, b.f, b.damage, 0, b.f, false, b.fromSkill, b)) {
        if (b.type === 'seed') victim.root = 1.25;
        if (b.type === 'leech') this.heal(b.f, 13);
        if (b.type === 'gust') {
          this.interrupt(victim);
          victim.kx = b.vx * 1.2;
          victim.ky = b.vy * 1.2;
        }
        if (b.type === 'frost') {
          this.stagger(victim, 0.62);
          victim.slow = 1.15;
        }
        if (b.type === 'spark') this.stagger(victim, 0.27);
      }
      b.life = 0;
    }
    this.shots = this.shots.filter((b) => b.life > 0);
  }
  tickZones(dt: number) {
    for (const z of this.fields) {
      z.life -= dt;
      z.tick -= dt;
      if (z.life <= 0) continue;
      if (z.type === 'gravity' || z.type === 'wind') {
        for (const v of this.enemies(z.f))
          if (distance(z, v) < z.r && distance(z, v) > 6) {
            const force = polar(angle(v, z), dt * 1630);
            v.kx += force.x;
            v.ky += force.y;
          }
      }
      if (z.tick > 0) continue;
      z.tick = z.type === 'storm' ? 0.63 : 0.43;
      if (z.type === 'turret') {
        const t = closest(z, this.targets(z.f), 320);
        if (t) {
          this.effect('line', z, z.color, 3, 0.18, { to: t });
          this.hit(t, z.f, 6, 0, z.f, false, z.fromSkill);
        }
        continue;
      }
      if (
        z.type === 'wind' &&
        !z.lit &&
        this.fields.some((o) => o.type === 'fire' && distance(z, o) < z.r + o.r)
      ) {
        z.lit = true;
        z.dmg = 11;
        z.color = '#ff8356';
        this.text(z, '火龙卷！', z.color);
      }
      if (z.type === 'fire' || z.lit) {
        for (const bush of this.fields)
          if (bush.life > 0 && bush.type === 'thorn' && distance(bush, z) < z.r + bush.r) {
            bush.life = 0;
            this.blast(z.f, bush, bush.r, 18, 80, '#ff8844');
            this.text(bush, '引燃！', '#ff9c47');
          }
      }
      let drained = false;
      for (const v of this.enemies(z.f)) {
        if (distance(z, v) > z.r + 10 || v.ghost) continue;
        if (z.type === 'heavy' || z.type === 'thorn') v.slow = 0.56;
        if (z.type === 'mind') this.stagger(v, 0.25);
        if (z.type === 'web') v.root = 0.3;
        if (z.type === 'shadow') v.root = 0.32;
        if (z.type === 'ice') {
          if (v.p === 4) v.boost = 0.8;
          else {
            v.slow = 0.65;
            if (Math.floor(z.life * 2) % 3 === 0) this.stagger(v, 0.24);
          }
        }
        if (z.type === 'fire') {
          if (v.burn) continue;
          v.burn = 0.32;
        }
        if (z.type === 'storm') {
          this.effect('lightning', { x: v.x + 38, y: v.y - 170 }, z.color, 5, 0.25, { to: v });
          this.stagger(v, 0.19);
        }
        if (z.type === 'void' && !drained) {
          this.heal(z.f, 2);
          drained = true;
        }
        this.hit(v, z.f, z.dmg * (v.gear[14] && (z.type === 'fire' || z.lit) ? 0.6 : 1), 0, z, true, z.fromSkill);
      }
      for (const u of this.units(z.f)) if (distance(z, u) < z.r + u.r) this.damageUnit(u, z.dmg * 0.8, z.f);
      for (const b of this.blocks) if (b.hp && distance(z, b) < z.r + b.w * 0.32) this.smash(b, z.dmg, z.f);
    }
    this.fields = this.fields.filter((z) => z.life > 0);
  }
  // AI 仅在决策时采样目标位置。难度改变瞄准误差、提前量与应对危险的频率。
  decide(f: Fighter, dt: number) {
    const a = this.ai;
    f.think -= dt;
    if (f.think > 0) {
      if (f.shooting && !f.interact && this.time > f.nextShot) this.botShot(f);
      return;
    }
    f.think = a.think * (0.75 + this.rng.next('bot') * 0.45);
    if (this.bombAction(f)) {
      f.shooting = false;
      f.nextPlan = 0;
      return;
    }
    const v = this.chooseFoe(f);
    if (!v) {
      f.shooting = false;
      f.mx = (HALF - f.x) / WORLD;
      f.my = (HALF - f.y) / WORLD;
      return;
    }
    const d = distance(f, v),
      dir = angle(f, v),
      error = a.error * (1 - 0.30 * this.combatAI.offense) * Math.min(1, 0.32 + d / 340);
    const moving = polar(this.rng.next('bot') * Math.PI * 2, error * Math.sqrt(this.rng.next('bot')));
    const predicted = f.p !== 21 && d < 580 ? this.intercept(f, v) : v;
    f.aim = { x: predicted.x + moving.x, y: predicted.y + moving.y };
    f.angle = angle(f, f.aim);
    const urgent = distance(f, CENTER) > this.radius - 75;
    const loot = closest(
      f,
      this.items.filter(
        (p) => (p.kind === 'hp' ? f.hp < f.max - 25 : f.energy < 55) && distance(p, CENTER) < this.radius,
      ),
      a.loot,
    );
    const { arena, pace } = this.combatAI;
    if ((!arena || this.time >= (f.nextTurn ?? 0)) && this.rng.next('bot') < 0.16) {
      f.direction *= -1;
      if (arena) f.nextTurn = this.time + 0.65;
    }
    const ideal = Math.max(74, basicRange(f.p) - 80);
    let heading = dir;
    if (d < ideal - 54) heading = dir + Math.PI * 0.81 * f.direction;
    else if (d < ideal + 72) heading = dir + (Math.PI / 2) * f.direction;
    else if (d > 610) heading = angle(f, CENTER) + f.direction * 0.31;
    if (loot) heading = angle(f, loot);
    const hazard = this.fields.find((z) => z.f.team !== f.team && distance(f, z) < z.r + 20);
    if (hazard && this.rng.next('bot') < a.dodge + 0.13) heading = angle(hazard, f);
    if (urgent) heading = angle(f, CENTER);
    f.stuck = distance(f, f.last) < 8 ? f.stuck + 1 : 0;
    f.last = { x: f.x, y: f.y };
    const ahead = offset(f, heading, 42);
    const obstacle = this.blocks.find((b) => touchRect(ahead, b, 20));
    f.shooting = d <= basicRange(f.p);
    if (!this.teamGame && (urgent || loot || obstacle || d > Math.max(460, basicRange(f.p)) || !this.clearLine(f, v))) {
      const dest = urgent ? CENTER : loot || v;
      const step = this.waypoint(f, dest);
      heading = angle(f, step);
      f.sprint = (urgent || d > 550) && f.energy > 60;
      if (f.stuck > 2 && obstacle) this.botAttack(f, obstacle);
    } else if (obstacle) {
      if (urgent || f.stuck || d > 410) {
        f.angle = angle(f, obstacle);
        f.shooting = true;
      }
      heading += f.direction * 1.22;
    }
    if (!this.teamGame) {
      const safe = this.evade(f, CENTER);
      if (safe) heading = angle(f, safe);
      if (!urgent && d <= 550) f.sprint = false;
      if (hazard && !urgent) heading = angle(hazard, f);
      if (distance(offset(f, heading, 100), CENTER) > this.radius - 20)
        heading = angle(f, this.waypoint(f, CENTER));
    }
    // 乱斗里让分身或狼王先吸引多人火力，避免真身冲进交叉火力。
    if ((f.p === UDON || f.p === CHARLOTTE) && this.mode === 'solo' && !urgent && !loot && !hazard && this.fighters.length > 2) {
      const group = this.targets(f).filter(o => distance(f, o) < 590 && this.clearLine(f, o));
      if (group.length > 1) {
        const away = group.reduce((p, o) => ({ x: p.x + f.x - o.x, y: p.y + f.y - o.y }), { x: 0, y: 0 });
        const escape = sim.atan2(away.y, away.x) + f.direction * 0.32;
        const next = offset(f, escape, 120);
        if (distance(next, CENTER) < this.radius - 40) heading = angle(f, this.waypoint(f, next));
      }
    }
    // 近战走位留出转身减速，跑圈、赶路仍按原速度。
    const turning = f.mx * sim.cos(heading) + f.my * sim.sin(heading) < -0.25;
    const speed = arena && !urgent && d <= 460 && !loot
      ? pace * (turning ? 0.72 : 1)
      : 0.6 + 0.4 * a.rate;
    f.mx = sim.cos(heading) * speed;
    f.my = sim.sin(heading) * speed;
    if (f.charge >= 100 && d < 410) this.awaken(f);
    if (f.shooting && this.time >= f.nextShot) this.botShot(f);
    if (
      this.mode === 'tower' &&
      [4, 5, 20].includes(f.p) &&
      d > 220 &&
      !f.cd[0] &&
      f.energy >= 16 &&
      !f.over &&
      this.time >= f.nextSkill
    ) {
      const unit = closest(f, this.units(f), f.p === 4 ? 245 : 160);
      if (unit && this.cast(f, 0, unit)) {
        f.nextSkill = this.time + 1 / a.rate;
        return;
      }
    }
    if (this.teamGame && this.strategy > 0 && !this.clearLine(f, v)) return;
    if ((this.time < f.nextSkill && !(this.strategy === 3 && (v.windup || v.action))) || f.energy < 18 || d > 480)
      return;
    if (f.interact || f.windup) return;
    const punish = this.strategy >= 2 && (v.windup || v.action);
    const order = punish ? ([0, 5, 16].includes(f.p) ? [1, 0, 2] : [0, 1, 2]) : [2, 0, 1];
    if (f.p === UDON) {
      // 保留换位，先让两翼输出。没有分身时才用 Q 补足空窗。
      const active = copies(this, f);
      const danger = d < 150 || v.windup || f.hp < f.max * 0.38;
      order.splice(0, 3, ...(active.length ? (danger ? [1] : []) : [2, 0, ...(danger ? [1] : [])]));
    } else if (f.p === CHARLOTTE) order.splice(0, 3, 0, 1, 2);
    else if (f.p === 21) order.splice(0, 3, ...(v.hp <= v.max * 0.4 ? [2, 1, 0] : [0, 1, 2]));
    else if (!punish && this.rng.next('bot') > 0.55) order.reverse();
    for (const i of order) {
      const ranges = [
        [460, 170, 460],
        [470, 215, 440],
        [425, 260, 445],
        [445, 480, 440],
        [247, 470, 282],
        [170, 185, 237],
        [410, 410, 450],
        [445, 250, 435],
        [450, 360, 430],
        [420, 300, 430],
        [160, 400, 200],
        [465, 340, 425],
        [460, 460, 250],
        [390, 440, 245],
        [440, 320, 420],
        [186, 410, 410],
        [310, 425, 320],
        [430, 380, 420],
        [225, 370, 440],
        [420, 330, 425],
        [163, 335, 210],
        [243, 150, 205],
        [480, 470, 475],
        [480, 395, 460],
        [465, 445, 480],
      ];
      if (d > ranges[f.p][i] || f.cd[i] || f.energy < POWERS[f.p].skills[i][2]) continue;
      if (((f.p === 3 && i === 1) || (f.p === 12 && i > 0) || (f.p === 16 && i !== 1)) && f.hp > f.max - 19)
        continue;
      // 持包人和拆弹人不使用会把自己送离目标的突进或换位。
      if (
        roundMode(this.mode) &&
        (this.bomb.owner === f.id || (this.bomb.site >= 0 && this.attacking !== f.team))
      ) {
        if ([4, 7, 12, 15, 30, 42, 43, 45, 48, 50, 52, 58, 63, 70, 71].includes(f.p * 3 + i)) continue;
        if (i === 2 && distance(f, this.guide(f)!) < 250) continue;
      }
      const skillAim = f.p === UDON && i === 1
        ? offset(f, dir + Math.PI, 380)
        : i === 2 && !punish
          ? offset(
              v,
              sim.atan2(v.vy, v.vx),
              Math.min(110, sim.hypot(v.vx, v.vy) * combat.windupSeconds * a.lead),
            )
          : f.aim;
      if (this.cast(f, i, skillAim)) {
        f.nextSkill = this.time + (0.42 + this.rng.next('bot') * 0.35) / a.rate;
        break;
      }
    }
  }
  botShot(f: Fighter) {
    this.fire(f, f.angle);
    const rate = this.ai.rate + 0.12 * this.combatAI.offense;
    f.nextShot = this.time + basicInterval(f.p) / attackRate(f) * (f.rapid ? 0.16 : 0.34) / 0.3 / rate / (1 + 0.2 * combat.gearPower(f, 9));
  }
  walkSpeed(f: Fighter) {
    let speed = baseMoveSpeed(f.p) * (f.trait === '迅捷' ? 1.02 : 1) * (f.boost ? 1.55 : 1) * (f.slow ? 0.43 : 1) * (f.awake ? 1.18 : 1);
    if (f.beast) speed *= f.beast === 'wolf' ? 1.45 : 1.15;
    if (f.swapSpeed) speed *= 1.2;
    if (this.gifts && Math.abs(f.y-HALF)<92) speed*=1.18;
    if (this.city && f.owner == null) speed *= citySpeed(this, f);
    if (this.freight && f.owner == null) speed *= travelScale(this, f);
    if (f.windup) speed *= 0.55;
    if (f.gear[2]) speed *= 1 + 0.1 * combat.gearPower(f, 2);
    if (f.root || f.stun) speed = 0;
    return speed;
  }
  walk(f: Fighter, dt: number) {
    if (f.p === 16 || f.p === MIRROR) {
      const last = f.history[f.history.length - 1];
      if (!last || this.time - last.time > 0.09) f.history.push({ time: this.time, x: f.x, y: f.y, hp: f.hp });
      while (f.history[0] && this.time - f.history[0].time > 3) f.history.shift();
    }
    if (f.regenTime) this.heal(f, dt * (this.time - (f.lastHurt ?? -10) < 1.5 ? 6 : 9));
    if (f.rapidAim && !f.reload) {
      const victim = closest(f, this.targets(f), 520);
      if (victim) {
        this.shoot(f, angle(f, victim), 13, 820, 'aim', '#fcd18a');
        this.shots[this.shots.length - 1].fromSkill = 35;
        f.reload = 0.38;
      }
    }
    if (f.combo && !f.cut) {
      const v = closest(f, this.enemies(f), 300);
      if (v) {
        this.effect('line', f, '#60e6ff', 11, 0.2, { to: v });
        this.hit(v, f, 12, 0, f, false, 14);
        const next = closest(
          f,
          this.enemies(f).filter((o) => o !== v),
          300,
        );
        if (next) {
          this.effect('line', f, '#60e6ff', 7, 0.15, { to: next });
          this.hit(next, f, 9, 0, f, false, 14);
        }
        f.combo--;
        f.cut = 0.15;
      } else f.combo = 0;
    }
    let speed = this.walkSpeed(f);
    if (this.city && f.owner == null && carryingCity(this, f)) f.sprint = false;
    if (f.sprint && f.energy > 2 && !f.over && speed && (f.mx || f.my)) {
      f.energy -= dt * 10;
      speed *= 1.42;
      f.wait = 0.38;
    }
    f.vx = f.mx * speed;
    f.vy = f.my * speed;
    f.x += (f.vx + f.kx) * dt;
    f.y += (f.vy + f.ky) * dt;
    f.kx *= (dt === 1/60 ? 0.9048374180359595 : Math.exp(-6 * dt));
    f.ky *= (dt === 1/60 ? 0.9048374180359595 : Math.exp(-6 * dt));
    this.free(f);
    if ((f.boost || f.sprint || f.awake) && !f.trail) {
      this.effect('ring', f, f.color, 24, 0.23);
      f.trail = 0.1;
    }
    if (f.owner != null) return;
    for (let j = this.items.length - 1; j >= 0; j--) {
      const item = this.items[j];
      if (distance(f, item) > 40) continue;
      if (item.kind === 'hp') {
        if (f.hp >= f.max) continue;
        this.heal(f, 36);
      } else {
        if (f.energy > 95 && f.charge > 92) continue;
        f.charge = Math.min(100, f.charge + 12);
        f.energy = Math.min(100, f.energy + 45);
        this.text(f, '补给', '#76d7ff');
      }
      this.effect('rise', f, item.kind === 'hp' ? '#79ffc2' : '#76d7ff', 31, 0.38, { subject: f.id });
      this.items.splice(j, 1);
      if (!f.id) this.play('item');
    }
    if (this.mode !== 'duel' && distance(f, CENTER) > this.radius)
      this.hit(f, null, dt * (this.time > 175 ? 38 : 11));
  }
  private evolve(f: Fighter) {
    const i = f.level;
    if (i === 0) f.dmg *= 1.16;
    if (i === 1) {
      f.max += 35;
      this.heal(f, 60);
    }
    f.level++;
    this.effect('rise', f, f.color, 48, 0.58, { subject: f.id });
    if (f === this.me) {
      this.hint('进化成功 · ' + UPGRADES[i].name);
    }
  }
  control(f: Fighter, input: Partial<Input>, dt = 1 / 60) {
    let { mx = 0, my = 0, attack = false, aim, keys = [], sprint = false } = input;
    let length = Math.max(1, sim.hypot(mx, my));
    f.mx = mx / length;
    f.my = my / length;
    f.sprint = sprint;
    f.interact = !!input.interact;
    if (this.city) {
      for (const key of keys) cityCommand(this, f, key);
      cityUse(this, f, f.interact && !f.stun, dt);
    }
    const tap = keys.includes('strike') && input.casts?.strike;
    const direction = tap ? sim.atan2(tap.y, tap.x) : input.heading;
    f.aim = direction != null ? offset(f, direction, basicRange(f.p)) : aim || this.autoAim(f);
    f.angle = direction ?? angle(f, f.aim);
    if (attack || tap) this.fire(f, f.angle);
    for (const key of keys) {
      if (key === ' ') this.dodge(f, mx || my ? sim.atan2(my, mx) : f.angle);
      if (key === 't') this.awaken(f);
      if (this.freight) freightKey(this, f, key);
      if (key === 'g') this.dropBomb(f);
      if (key === 'storySupply' && !this.caseFile) this.buyStorySupply(f);
      if (combat.utilityKeys.includes(key))
        this.throwItem(f, combat.utilityIndex(key), input.casts?.[key] || (direction != null ? this.autoAim(f) : f.aim));
      if (key === 'refund' || key.startsWith('buy')) shopOrder(this, f, key);
      const index = ['q', 'e', 'r'].indexOf(key);
      if (index !== -1) this.cast(f, index, input.casts?.[key] || (direction != null ? this.autoAim(f) : f.aim));
    }
  }
  step(dt: number, input: Partial<Input> = {}, remote: Record<number, Partial<Input>> = {}) {
    const steps = stepsFor(this, input, remote);
    this.tick(dt, input, remote);
    for (let i = 1; i < steps && !this.rank && !this.pauseRound; i++) this.tick(dt, {}, {});
    if (this.holds && (this.rank || this.pauseRound)) resetPace(this);
  }
  tick(dt: number, input: Partial<Input>, remote: Record<number, Partial<Input>>) {
    if (this.rank) return;
    if (this.caseFile?.poll) return covert.meetingStep(this, dt, input, remote);
    for (const e of this.fx) e.life -= dt;
    this.fx = this.fx.filter((e) => e.life > 0);
    if (this.pauseRound > 0) {
      this.pauseRound -= dt;
      if (this.pauseRound <= 0) this.initTeams();
      return;
    }
    if (dt === 1/60 && this.online) {
      if (this.time !== this.elapsedTicks/60) this.elapsedTicks = Math.round(this.time*60);
      this.time = ++this.elapsedTicks/60;
    } else this.time += dt;
    if (hasShop(this.mode)) this.tickEconomy(dt);
    if (this.mode === 'duel')
      this.radius = duel.radius * clamp(1 - (this.time - duel.delay) / duel.shrink, 0, 1);
    else if (!this.teamGame && !this.caseFile) this.radius = fullRadius * clamp(1 - (this.time - 20) / 170, 0, 1);
    this.shake = Math.max(0, this.shake - 38 * dt);
    this.noticeTime -= dt;
    this.blocks = this.blocks.filter((b) => b.type !== 'ice' || ((b.life -= dt) > 0 && b.hp));
    for (const b of this.blocks) b.flash = Math.max(0, b.flash - dt);
    this.news = this.news.filter((n) => this.time - n.time < chainWindow).slice(0, 10);
    // 位移技能可能同时移动其他角色。所有动作完成后统一约束过桥路线，
    // 让走路、击退、瞬移与召唤物在同一固定步使用同一份起点。
    const origins = this.city && new Map(this.combatants().map(f => [f, { x: f.x, y: f.y }]));
    for (const f of this.fighters) {
      if (f.dead) continue;
      if (f.evade && this.time > f.evade.until) f.evade = null;
      for (const k of timers) f[k] = Math.max(0, f[k] - dt);
      for (let i = 0; i < 3; i++) f.cd[i] = Math.max(0, f.cd[i] - dt);
      this.tickCasting(f, dt);
      if (!f.wait) f.energy = Math.min(100, f.energy + dt * (f.blue ? 16 : 10) * f.regen * (f.trait === '灵能' ? 1.05 : 1));
      if (!f.awake) f.charge = Math.min(100, f.charge + dt * 0.95);
      if (f.human) this.control(f, f.id ? remote[f.id] || {} : input, dt);
      else if (this.freight) freightBot(this, f, dt);
      else if (this.caseFile) covert.bot(this, f);
      else if (this.mode !== 'tower' || !withdraw(this, f)) {
        this.decide(f, dt);
        if (this.city) {
          const target = cityBot(this, f, dt);
          if (target) this.botAttack(f, target);
        } else if(this.gifts) giftBot(this,f);
        else if (this.teamGame) this.teamAI(f);
      }
      if (f.dead) continue;
      this.walk(f, dt);
    }
    if (this.hunts.length) this.hunts = this.hunts.filter(m => m.until > this.time);
    if (this.beasts.length) tickBeasts(this, dt);
    if (this.doubles.length) tickDoubles(this, dt);
    if (this.city && origins) {
      for (const f of this.combatants()) {
        if (f.dead) continue;
        const start = origins.get(f);
        constrainCity(this, f, start?.x, start?.y);
        if (f.owner != null) continue;
        const tower = carryingCity(this, f);
        if (!tower) continue;
        tower.x = f.x;
        tower.y = f.y;
        tower.lane = this.city.players[f.id].lane;
      }
    } else if (!this.gifts) this.tickDelivery();
    this.tickZones(dt);
    this.moveShots(dt);
    if (this.gifts) return tickGifts(this,dt);
    if (this.city) return tickCity(this,dt);
    if (this.freight) return tickFreight(this, dt);
    if (this.caseFile) return covert.tick(this, dt, input, remote);
    if (this.mode === 'duel') {
      // 双方完成移动后统一结算风暴，避免同帧出局按席位先后判胜。
      for (const f of this.fighters) {
        if (!this.radius || distance(f, CENTER) > this.radius)
          this.hit(f, null, dt * (this.radius ? 11 : 38));
      }
    } else for (const f of this.fighters) this.tickStory(f, dt);
    if (roundMode(this.mode)) return this.tickBomb(dt);
    if (this.mode === 'tower') return this.tickTower(dt);
    const lives = this.fighters.filter((f) => !f.dead);
    if (lives.length <= 1) {
      if (lives.length) lives[0].rank = 1;
      else if (this.mode === 'duel') for (const f of this.fighters) f.rank = 2;
      this.rank = this.me.rank || 1;
      this.winner = lives[0]?.id ?? -1;
      return;
    }
    if (this.mode === 'duel') return;
    for (const f of this.fighters) {
      if (!f.dead && f.level < UPGRADES.length && f.total + f.xp + this.time * 2 >= [130, 370][f.level]) {
        this.evolve(f);
      }
    }
  }
}
export {
  Battle,
  CENTER,
  timers,
  baseHealth,
  shoppingSeconds,
  bombRules,
  fullRadius,
  towerBounty,
  coreGuard,
  minionRules,
  towerPack,
  lanes,
  siegeTime,
  laneHeight,
  clamp,
  distance,
  angle,
  polar,
  offset,
  closest,
  touchRect,
};
