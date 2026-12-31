import { openSlot, shooterWarning, towerConflict } from './tower-draft.ts';
import { plain } from './festival.ts';
import { canSwapTeam, hasShop } from './modes.ts';
import { validSelection, withSelection } from './traits.ts';
import {heldInput,inputTimeoutMs,mergeInput} from './input.ts';
import { Delivery, type RoomLink, type RoomMetrics } from './lockstep/delivery.ts';
import { batchSteps } from './lockstep/schedule.ts';
import { groupHistory } from './lockstep/history.ts';
import { freightSide } from './freight.ts';
import type { Battle } from './battle.ts';
import {createGame,stepGame} from './simulation/kernel.ts';
import {Timeline,initialClock,controls} from './lockstep/timeline.ts';
import {
  capacity, lockMs, startMs, quickLevel, afterDuel, competitiveQueue, requiresFullRoster,
  chatText,
  holdMs,
  type Command,
  type Notice,
  type Options,
  type Config,
  type Input,
} from './protocol.ts';

export type { RoomLink } from './lockstep/delivery.ts';
const randomInt = (limit: number) => Math.floor(Math.random() * limit);
import {power} from './validation/config.ts';
export {power,valid} from './validation/config.ts';
function send(ws: RoomLink | undefined, msg: Notice) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
}
export interface Seat {
  playerId?: number;
  slot: number;
  ws?: RoomLink;
  ticket: string;
  expires: number;
  /** Absolute server time (ms) while queuing. Not sent to other clients. */
  lockUntil: number;
  input?: Input;
  delivery?: Delivery;
  stamp: number;
  chatAt: number;
  resyncAt: number;
}

export class ArenaRoom {
  readonly config: Config;
  readonly members = new Map<number, Seat>();
  game?: Battle;
  timeline?: Timeline;
  protected dedicated = false;
  listed = false;
  metrics?: RoomMetrics;
  get started() { return !!this.game || !!this.timeline; }
  deadline = 0;
  clock = 0;
  tick = 0;
  next = 0;
  finished = 0;
  private votes = new Set<Seat>();
  private swaps = new Set<Seat>();
  private restarting = false;
  readonly watchers = new Set<Seat>();
  protected minimumPlayers = 1;

  private publishVotes() {
    const peers = [...this.members.values()].filter(s => s.ws?.readyState === 1);
    const ready = peers.filter(p => this.votes.has(p)).length;
    for (const peer of peers) send(peer.ws, {
      type: 'votes', ready, swap: this.swaps.size > 0 || undefined,
      total: peers.length, mine: this.votes.has(peer),
    });
    return peers;
  }

  protected resetResult() {
    if (this.config.directId) this.config.directId = crypto.randomUUID();
  }

  private get canRematch() {
    return !!this.finished && !this.quick && !this.config.queuedMatch;
  }

  private rematch(s: Seat, ready: boolean, swap = false) {
    if (!this.canRematch || !s.ws || this.members.get(s.slot)!==s || typeof ready !== 'boolean' || this.votes.has(s) === ready) return;
    if (ready && swap === true && this.game?.teamGame) this.swaps.add(s);
    else this.swaps.delete(s);
    if (ready) this.votes.add(s);
    else this.votes.delete(s);
    const peers = this.publishVotes();
    if (peers.length < this.minimumPlayers || !peers.every(p => this.votes.has(p))) return;
    if (this.swaps.size) this.config.rotation = ((this.config.rotation ?? 0) + 1) % (this.config.mode === 'freight' ? 5 : 2);
    this.votes.clear();
    this.swaps.clear();
    if (this.game && this.config.duelScore?.local) this.config.duelScore = afterDuel(this.config.duelScore, this.game.winner);
    this.resetResult();
    for (const viewer of this.watchers) viewer.ws?.close(4004);
    this.watchers.clear();
    for (let i = 0; i < this.config.seats.length; i++) {
      const seat = this.members.get(i);
      if (!seat || !peers.includes(seat)) {
        this.members.delete(i);
        this.config.seats[i] = null;
        continue;
      }
      seat.input = undefined;
      seat.delivery = undefined;
      seat.ticket = crypto.randomUUID();
      delete this.config.seats[i]!.locked;
      delete this.config.seats[i]!.takeover;
      seat.lockUntil = performance.now() + lockMs;
      seat.resyncAt = -Infinity;
    }
    if (!this.members.has(0)) this.move(peers[0], 0);
    this.game = this.timeline = undefined;
    this.tick = this.finished = this.deadline = 0;
    this.restarting = true;
    this.roster();
  }
  constructor(
    readonly code: string,
    o: Options,
    readonly quick: boolean,
  ) {
    const { mode, size, map, level } = o;
    this.config = { mode, size, map, level: quick ? quickLevel : level, online: true, seats: Array(capacity(o)).fill(null) };
    if (quick && o.casual) this.config.casual = true;
    if (mode === 'freight') this.config.firstSide = quick ? randomInt(3) : (o.firstSide ?? 0);
  }
  join(ws: RoomLink, p?: number, name?: string, look?: import('./festival').Look) {
    const slot = openSlot(this.config, p);
    if (slot < 0 || this.started) throw Error('房间已满或已开局');
    const seat = this.assign(ws, slot, p != null && !this.taken(p) && !towerConflict(this.config, slot, p) ? p : null);
    if (name) this.config.seats[slot]!.name = name;
    this.deadline = 0;
    if (look) this.config.seats[slot]!.look=look;
    this.roster();
    return seat;
  }
  protected connection(ws: RoomLink | undefined, slot: number) {
    const seat: Seat = {
      ws,
      slot,
      lockUntil: performance.now() + lockMs,
      expires: 0,
      ticket: crypto.randomUUID(),
      stamp: 0,
      chatAt: -Infinity,
      resyncAt: -Infinity,
    };
    return seat;
  }
  watch(ws: RoomLink, playerId: number) {
    const seat = this.connection(ws, 0);
    seat.playerId = playerId;
    this.watchers.add(seat);
    this.begin(seat);
    return seat;
  }
  protected assign(ws: RoomLink, slot: number, p: number | null) {
    const seat = this.connection(ws, slot);
    this.members.set(slot, seat);
    this.config.seats[slot] = { p };
    return seat;
  }
  taken(p: number) {
    return this.config.seats.some((s) => s?.p === p);
  }
  roster(now = performance.now()) {
    const seats = [...this.members.values()];
    const required = requiresFullRoster(this.quick, this.config) ? capacity(this.config) : this.minimumPlayers;
    const ready = seats.length >= required && seats.every(s =>
      s.ws?.readyState === 1 && this.config.seats[s.slot]?.locked);
    this.deadline = ready ? this.deadline || now + startMs : 0;
    for (const s of seats)
      send(s.ws, {
        type: 'roster', rematch: this.restarting || undefined,
        lockRemaining: Math.max(0, s.lockUntil - now),
        quick: this.quick,
        slot: s.slot,
        code: this.code,
        ticket: s.ticket,
        config: this.config,
        remaining: this.deadline ? Math.max(0, this.deadline - now) : -1,
      });
  }
  protected prepareLaunch() {
    if (this.started || ![...this.members.values()].some(s => s.ws)) return;
    if (requiresFullRoster(this.quick, this.config) && this.members.size !== capacity(this.config)) return;
    for (const seat of this.members.values())
      if (seat.ws?.readyState !== 1 || this.config.seats[seat.slot]?.p == null ||
          (competitiveQueue(this.quick, this.config) && !this.config.seats[seat.slot]?.locked)) return;
    return true;
  }
  launch() {
    if (!this.prepareLaunch()) return;
    if (hasShop(this.config.mode)) this.config.shopRefund = 'timed';
    if (this.config.directId && this.config.mode === 'duel')
      this.config.duelScore ??= { wins: [0,0], draws: 0, local: true };
    const seed = randomInt(4294967296);
    const relay = this.dedicated && this.quick && !!this.config.casual && this.config.mode!=='spy';
    this.timeline = new Timeline(this.config, seed, relay, this.dedicated);
    if (!relay) {
      this.game = createGame(this.config,seed);
      controls(this.game, this.timeline.initial);
      this.clock = initialClock(this.game);
    }
    this.next = performance.now();
    for (const seat of this.members.values()) if (seat.ws) this.begin(seat);
    this.restarting = false;
  }
  carrier(_s: Seat): number | undefined {
    return this.game?.bomb?.owner;
  }
  protected announceSubstitute(seat: Seat, name: string) {
    const notice: Notice = { type: 'substitute', slot: seat.slot, name };
    for (const peer of this.members.values()) if (peer !== seat) send(peer.ws, notice);
    for (const viewer of this.watchers) send(viewer.ws, notice);
  }
  begin(s: Seat, since = 0) {
    send(s.ws, { type: 'begin', privateRoom: this.dedicated && !this.quick && !this.listed ? true : undefined, spectator: this.watchers.has(s) || undefined, rematch: this.restarting || undefined, code: this.code, ticket: s.ticket, quick: this.quick, config: this.config, slot: s.slot, openingCarrier: this.carrier(s) });
    this.recover(s,since);
  }
  private recover(s:Seat, since = 0) {
    if (!this.timeline || !s.ws) return;
    const recovery = this.timeline.recover(s.slot, since);
    const packets = this.timeline.relay && recovery.length > 4
      ? [recovery[0], ...groupHistory(recovery.slice(1))]
      : recovery;
    s.delivery = new Delivery(s.ws, packets, this.dedicated ? 5000 : Infinity, this.metrics);
    s.delivery.drain(performance.now());
  }
  resume(ws: RoomLink, ticket: string, playerId?: number, since = 0) {
    const s = [...this.members.values()].find((s) => s.ticket === ticket && s.playerId === playerId);
    if (!s || (!s.ws && s.expires <= performance.now())) throw Error('席位已过期');
    const old = s.ws;
    s.ws = ws;
    old?.close(4001);
    delete this.config.seats[s.slot]!.away;
    s.input = undefined;
    if (this.started) {
      if(this.game) this.game.fighters[s.slot].human = true;
      this.begin(s,since);
    } else this.roster();
    return s;
  }
  drop(s: Seat, leave: boolean) {
    // Confirm again when the group changes, especially if only one voter remains.
    this.votes.clear();
    this.swaps.clear();
    s.ws = undefined;
    s.delivery = undefined;
    s.input = undefined;
    s.expires = performance.now() + (leave ? 0 : holdMs);
    if (this.game) this.game.fighters[s.slot].human = false;
    const draft = this.config.seats[s.slot]!;
    if (!this.started && draft.locked) {
      delete draft.locked;
      s.lockUntil = performance.now() + lockMs;
    }
    draft.away = true;
    if (leave) this.remove(s);
    else if (!this.started) this.roster();
    if (this.canRematch) this.publishVotes();
  }
  remove(s: Seat) {
    this.members.delete(s.slot);
    if (this.started) return;
    this.config.seats[s.slot] = null;
    if (s.slot === 0 && this.members.size) {
      // Promote a connected player before publishing a new roster.
      const other = [...this.members.values()].find((x) => x.ws) ?? this.members.values().next().value!;
      const next = [...this.members.values()].find(x => x.ws && !towerConflict(this.config, 0, this.config.seats[x.slot]?.p)) ?? other;
      if (towerConflict(this.config, 0, this.config.seats[next.slot]?.p)) {
        this.config.seats[next.slot]!.p = null;
        delete this.config.seats[next.slot]!.locked;
        next.lockUntil = performance.now() + lockMs;
      }
      this.move(next, 0);
    }
    this.roster();
  }
  move(s: Seat, slot: number) {
    this.members.delete(s.slot);
    this.config.seats[slot] = this.config.seats[s.slot];
    this.config.seats[s.slot] = null;
    s.slot = slot;
    this.members.set(slot, s);
  }
  control(s: Seat, input: Input, now: number) {
    if (!this.started || this.finished) return;
    s.input = mergeInput(now - s.stamp < inputTimeoutMs ? s.input : undefined, input);
    s.stamp = now;
  }
  command(s: Seat, m: Command, now: number) {
    if (m.type === 'rematch') return this.rematch(s, m.ready, m.swap);
    if (m.type === 'ping' && Number.isFinite(m.stamp)) send(s.ws, { type: 'pong', stamp: m.stamp });
    if (m.type === 'chat') {
      const text = chatText(m.text),
        secret = m.secret === true;
      const spies = this.game?.secret?.spies;
      const allowed = (slot: number) => spies?.includes(slot) && !this.game!.fighters[slot].dead;
      if (
        !text ||
        now - s.chatAt < 800 ||
        (spies && this.game!.fighters[s.slot].dead) ||
        (secret && !allowed(s.slot))
      )
        return;
      s.chatAt = now;
      for (const peer of this.members.values())
        if (!secret || allowed(peer.slot)) send(peer.ws, { type: 'chat', text, secret, slot: s.slot });
    }
    if (this.started) {
      if (m.type === 'resync' && now - s.resyncAt > 500) {
        s.resyncAt = now;
        this.recover(s);
      }
      return;
    }
    const draft = this.config.seats[s.slot];
    if (!draft || draft.locked || !s.ws || now >= s.lockUntil) return;
    if (m.type === 'lock' && draft.p !== null) {
      if (!this.dedicated) {
        if (m.loadout !== undefined && !validSelection(m.loadout)) return;
        const { skin, trait } = m.loadout ?? {};
        draft.look = withSelection(draft.look ?? plain(), { skin, trait });
      }
      draft.locked = true;
      this.roster(now);
      return;
    }
    if (m.type === 'pick' && power(m.p)) {
      if (towerConflict(this.config, s.slot, m.p)) return send(s.ws, { type: 'taken', message: shooterWarning });
      if (this.taken(m.p)) return send(s.ws, { type: 'taken', message: '该能力已被选择，请另选一个。' });
      this.config.seats[s.slot]!.p = m.p;
      this.roster();
    }
    if (m.type === 'swap' && !this.quick && s.slot !== 0 && this.config.mode === 'freight') {
      const current = freightSide(s.slot, this.config.firstSide, this.config.rotation);
      for (const team of [(current + 1) % 3, (current + 2) % 3]) {
        const dest = this.config.seats.findIndex(
          (v, i) => !v && freightSide(i, this.config.firstSide, this.config.rotation) === team,
        );
        if (dest < 0) continue;
        this.move(s, dest);
        this.roster();
        return;
      }
    }
    if (m.type === 'swap' && !this.quick && s.slot !== 0 && canSwapTeam(this.config.mode)) {
      const dest = this.config.seats.findIndex((v, i) => !v && i % 2 !== s.slot % 2);
      if (dest >= 0 && towerConflict(this.config, dest, draft.p)) return send(s.ws, { type: 'taken', message: shooterWarning });
      if (dest >= 0) {
        this.move(s, dest);
        this.roster();
      }
    }
  }
  advance(now: number) {
    for (const s of this.members.values()) if (!s.ws && s.expires <= now) this.remove(s);
    if (!this.started) {
      for (const seat of [...this.members.values()]) {
        if (this.config.seats[seat.slot]?.locked || now < seat.lockUntil) continue;
        const link = seat.ws;
        this.drop(seat, true);
        if (this.deadline) this.deadline = now + startMs;
        send(link, {type:'error',message:'60 秒内未锁定角色，已退出房间。'});
        link?.close(4000);
      }
    }
    if (!this.members.size || (this.finished && now - this.finished > 90000)) return false;
    if (!this.started && this.deadline && this.deadline <= now) this.launch();
    const game = this.game;
    if (!this.started) return true;
    if(!this.timeline || this.timeline.overflow) return false;
    for(const s of this.members.values()) s.delivery?.drain(now);
    for(const s of this.watchers) s.delivery?.drain(now);
    if(this.finished) return true;
    if (![...this.members.values()].some((s) => s.ws)) {
      this.next = now;
      return true;
    }
    // Bound catch-up after event-loop stalls. Only send the latest display state.
    const dt = 1 / 60;
    this.next = Math.max(this.next, now - 5 * 1000 * dt);
    while (this.next <= now && !game?.rank) {
      const startedAt=this.metrics?performance.now():0;
      const inputs: Record<number, Input> = {};
      let mask=0;
      for (const s of this.members.values()) {
        if(!s.ws)continue;
        mask|=1<<s.slot;
        if (!s.input || now - s.stamp >= inputTimeoutMs) continue;
        inputs[s.slot] = s.input;
        s.input = heldInput(s.input);
      }
      const confirmed=this.timeline.take(inputs,mask);
      if(game) this.clock=stepGame(game,this.clock,confirmed);
      this.next+=1000*dt;
      this.tick++;
      if(this.tick % batchSteps === 0 || game?.rank) {
        const packet=this.timeline.flush(game,this.clock)!;
        const recipients = this.watchers.size ? [...this.members.values(), ...this.watchers] : this.members.values();
        for (const seat of recipients) seat.delivery?.push(packet, now);
      }
      this.metrics?.frame(performance.now()-startedAt);
    }
    if(game?.rank) this.finished=now;
    return true;
  }

}
