import { plain } from '../festival.ts';
import { hasShop } from '../modes.ts';
import { withSelection, validSelection } from '../traits.ts';
import { batchSteps, checkpointSteps, schedule } from './schedule.ts';
import { shoppingSeconds, type Battle } from '../battle.ts';
import { capacity, type Config } from '../protocol.ts';
import { valid, power } from '../validation/config.ts';
import { canonical, checksum, logicalState } from '../simulation/state.ts';
import { createGame, rules, stepGame, type Inputs } from '../simulation/kernel.ts';
import { Commands, type Change } from './commands.ts';
import { encodeBatch, decodeBatch, startID } from './batch.ts';
import { load, save } from './checkpoint.ts';

export function initialClock(b: Battle) {
  return hasShop(b.mode) ? shoppingSeconds : 3;
}
export function controls(game: Battle, mask: number) {
  for (const f of game.fighters) f.human = !!(mask & (1 << f.id));
}
export function digest(game: Battle, clock: number, tick: number, commands: Commands) {
  return checksum(canonical([rules, tick, clock, logicalState(game), commands.held]));
}

export class Timeline {
  readonly commands: Commands;
  private base: Inputs = {};
  private readonly schedule: ReturnType<typeof schedule>;
  private pending: Change[] = [];
  private archive: Uint8Array[] = [];
  private bytes = 0;
  private point?: Uint8Array;
  private readonly origin: Config;
  readonly initial: number;
  tick = 0;
  constructor(
    config: Config,
    readonly seed: number,
    readonly relay = false,
    dedicated = false,
  ) {
    this.schedule = schedule(seed, dedicated && !relay);
    this.origin = {
      mode: config.mode,
      shopRefund: config.shopRefund,
      map: config.map,
      size: config.size,
      level: config.level,
      online: true,
      firstSide: config.firstSide,
      rotation: config.rotation,
      seats: config.seats.map((s) => (s ? {
        p: s.p,
        // Do not expose names or account cosmetics in the simulation header.
        look: s.look?.trait != null || s.look?.skin ? withSelection(plain(), s.look) : undefined,
      } : null)),
    };
    this.initial = config.seats.reduce((m, s, i) => (s && !s.away ? m | (1 << i) : m), 0);
    this.commands = new Commands(this.initial);
  }
  private boot(slot: number, base: number) {
    const data = new TextEncoder().encode(
      JSON.stringify([
        this.origin,
        this.seed,
        this.initial,
        slot,
        this.tick - this.pending.length,
        this.relay,
        base,
      ]),
    );
    return Uint8Array.from([startID, rules, ...data]);
  }
  // The unfinished batch is delivered by the next scheduled broadcast.
  recover(slot: number, since = 0) {
    const base =
      this.relay &&
      Number.isSafeInteger(since) &&
      since > 0 &&
      since % checkpointSteps === 0 &&
      since <= this.archive.length * batchSteps
        ? since
        : 0;
    return [
      this.boot(slot, base),
      ...(this.point ? [this.point] : []),
      ...this.archive.slice(base / batchSteps),
    ];
  }
  take(samples: Inputs, mask: number) {
    if (!this.pending.length) this.base = { ...this.commands.held };
    const change = this.commands.record(samples, mask);
    this.pending.push(change);
    this.tick++;
    return this.commands.apply(change);
  }
  flush(game: Battle | undefined, clock: number) {
    if (!this.pending.length) return;
    const final = !!game?.rank;
    const packet = encodeBatch(
      {
        first: this.tick - this.pending.length,
        steps: this.pending,
        final,
        digest:
          game && (this.schedule.digestAt(this.tick) || final)
            ? digest(game, clock, this.tick, this.commands)
            : undefined,
      },
      this.base,
    );
    this.pending = [];
    this.archive.push(packet);
    this.bytes += packet.length;
    if (game && (this.schedule.saveAt(this.tick) || this.bytes > 128 * 1024)) {
      this.point = save(game, this.tick, clock, this.commands.control, this.commands.held);
      this.archive = [];
      this.bytes = 0;
    }
    return packet;
  }
  get overflow() {
    return this.bytes > 4 * 1024 * 1024 || this.archive.length > 54000;
  }
}

export class Replica {
  slot = 0;
  tick = 0;
  target = 0;
  base = 0;
  relay = false;
  game?: Battle;
  clock = 0;
  commands = new Commands(0);
  start(data: Uint8Array) {
    if (data.length > 2048 || data[0] !== startID || data[1] !== rules) throw Error('Rules mismatch');
    const [config, seed, mask, slot, target, relay, base]: [
      Config,
      number,
      number,
      number,
      number,
      boolean,
      number,
    ] = JSON.parse(new TextDecoder().decode(data.subarray(2)));
    if (
      !valid(config) ||
      config.online !== true ||
      (config.shopRefund !== undefined && ((config.shopRefund !== true && config.shopRefund !== 'timed') || !hasShop(config.mode))) ||
      !Array.isArray(config.seats) ||
      config.seats.length !== capacity(config) ||
      !config.seats[0] ||
      config.seats.some((s) => s !== null && (s.p == null || !power(s.p) || (s.look !== undefined && !validSelection(s.look)))) ||
      !Number.isInteger(mask) ||
      mask < 0 ||
      mask >= 1 << config.seats.length ||
      !Number.isInteger(slot) ||
      slot < 0 ||
      slot >= config.seats.length ||
      !Number.isSafeInteger(target) ||
      target < 0 ||
      target > 0xffffff ||
      !Number.isInteger(base) ||
      base < 0 ||
      base > target ||
      (base && (!relay || base % checkpointSteps)) ||
      typeof relay !== 'boolean'
    )
      throw Error('Invalid bootstrap');
    this.game = createGame(config, seed);
    this.commands = new Commands(mask);
    controls(this.game, mask);
    this.clock = initialClock(this.game);
    this.tick = 0;
    this.target = target;
    this.base = base;
    this.relay = relay;
    this.slot = slot;
  }
  restore(data: Uint8Array) {
    const state = load(data);
    if (
      !this.game ||
      this.tick ||
      state.tick > this.target ||
      (this.relay && state.tick !== this.base) ||
      state.game.map !== this.game.map ||
      state.game.size !== this.game.size ||
      state.game.mode !== this.game.mode ||
      state.game.fighters.length !== this.game.fighters.length
    )
      throw Error('Unexpected checkpoint');
    this.game = state.game;
    this.tick = state.tick;
    this.clock = state.clock;
    this.commands = new Commands(state.control);
    this.commands.held = state.held;
  }
  advance(data: Uint8Array) {
    const game = this.game;
    if (!game) throw Error('Missing bootstrap');
    const batch = decodeBatch(data, game.fighters.length, this.commands.held);
    if (batch.first !== this.tick) throw Error('Out of order');
    for (const change of batch.steps) {
      const samples = this.commands.apply(change);
      controls(game, this.commands.control);
      if (!game.rank) this.clock = stepGame(game, this.clock, samples);
      this.tick++;
    }
    if (batch.digest != null && digest(game, this.clock, this.tick, this.commands) !== batch.digest)
      throw Error('Divergence at step ' + this.tick);
    if (!this.relay && batch.final !== !!game.rank) throw Error('Result mismatch');
  }
}
