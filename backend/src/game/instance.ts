import { towerConflict } from '../../../shared/tower-draft';
import { validSelection, withSelection } from '../../../shared/traits';
import { competitiveLevel } from '../../../shared/matchmaking';
import { levelOf } from '../../../shared/career';
import type { CloudPlayer, GameHeartbeat, GamePass, Launch, Settlement } from '../../../shared/cloud';
import { arenas } from '../../../shared/maps';
import { afterDuel, assemblyMs, capacity, competitiveQueue, holdMs, requiresFullRoster, type Notice } from '../../../shared/protocol';
import { valid, power, type RoomLink, type Seat } from '../../../shared/room';
import { BattleRoom } from '../rooms/host';
import { calculate } from './calculate';

function validLoadouts(rows: NonNullable<CloudPlayer['loadouts']>) {
  return !!rows && typeof rows === 'object' && !Array.isArray(rows) &&
    Object.entries(rows).every(([key, row]) => String(+key) === key && power(+key) &&
      validSelection(row) && row.skin !== undefined && row.trait !== undefined &&
      (row.expires === undefined || Number.isSafeInteger(row.expires)));
}

function playerValid(player: CloudPlayer) {
  return (
    Number.isSafeInteger(player.id) &&
    player.id > 0 &&
    Number.isSafeInteger(player.points) && player.points >= 0 &&
    typeof player.name === 'string' &&
    (player.loadouts === undefined || validLoadouts(player.loadouts)) &&
    Array.isArray(player.mastery)
  );
}

export function validatePass(pass: GamePass) {
  if (!playerValid(pass.player) || !/^[A-Z2-9]{8}$/.test(pass.code)) return false;
  if (pass.type === 'join') return true;
  if (pass.type === 'resume')
    return (
      typeof pass.ticket === 'string' &&
      (pass.since === undefined || (Number.isSafeInteger(pass.since) && pass.since >= 0))
    );
  if (pass.type === 'recover') {
    if (typeof pass.leave !== 'boolean') return false;
    if (pass.launch === undefined) return true;
  }
  if ((pass.type !== 'start' && pass.type !== 'recover') || !pass.launch) return false;
  const { config, matchId, members } = pass.launch;
  const n = capacity(config);
  return (
    valid(config) &&
    config.online &&
    !config.directId &&
    typeof matchId === 'string' &&
    !!matchId &&
    config.seats.length === n &&
    (!requiresFullRoster(pass.launch.quick, config) || members.length === n) &&
    (!competitiveQueue(pass.launch.quick, config) ||
      (!!config.seats[0] && config.seats.every(s => !s || (s.locked && !s.away && !s.takeover)))) &&
    config.seats.filter(Boolean).length === members.length &&
    members.some((m) => m.player.id === pass.player.id) &&
    new Set(members.map((m) => m.player.id)).size === members.length &&
    new Set(members.map((m) => m.slot)).size === members.length &&
    members.every(
      (m) =>
        playerValid(m.player) &&
        typeof m.ticket === 'string' &&
        m.ticket &&
        Number.isInteger(m.slot) &&
        power(config.seats[m.slot]?.p ?? -1) &&
        !towerConflict(config, m.slot, config.seats[m.slot]?.p),
    )
  );
}

// The lobby already chose every slot. No gameplay command can move a player
// between reservation and kickoff, or start a duel without both players.
export class Instance extends BattleRoom {
  private readonly profiles = new Map<number, CloudPlayer>();
  private readonly reservations = new Map<number, Launch['members'][number]>();
  private cancelled = false;
  private arrivalsUntil = performance.now() + assemblyMs;
  get assembling() {
    return this.arrivalsUntil > 0;
  }

  constructor(code: string, launch: Launch) {
    super(code, launch.config, launch.quick);
    this.listed = launch.listed;
    this.matchId = launch.matchId;
    Object.assign(this.config, launch.config);
    delete this.config.assisted;
    if (this.config.opponent) this.minimumPlayers = 2;
    for (const member of launch.members) {
      this.reservations.set(member.player.id, { ...member });
      this.profiles.set(member.player.id, member.player);
    }
    this.honors = (id, p) => {
      const profile = this.profiles.get(id)!;
      const row = profile.mastery.find((m) => m.power === p);
      return {
        mastery: levelOf(row?.xp ?? 0),
        points: profile.points,
        feat: !!row?.feat,
        // A mid-round substitute inherits the original AI slot exactly.
        look: withSelection(profile.look, this.started ? undefined : profile.loadouts?.[p], Date.now()),
        crystals: profile.crystals,
      };
    };
    let score = this.config.duelScore;
    this.scores = () => score ?? { wins: [0, 0], draws: 0 };
    this.nextScore = () => {
      if (this.game && this.config.mode === 'duel' && !this.config.seats.some((s) => s?.takeover) && this.players.size === 2)
        score = afterDuel(this.config.duelScore ?? { wins: [0, 0], draws: 0 }, this.game.winner);
    };
  }
  private nextScore: () => void;

  updateLoadouts(id: number, rows: NonNullable<CloudPlayer['loadouts']>) {
    const profile = this.profiles.get(id);
    if (profile && !this.started && validLoadouts(rows)) profile.loadouts = rows;
  }

  member(id: number) {
    return [...this.members.values()].find((s) => s.playerId === id);
  }

  private progress(event: string, slot?: number) {
    console.info('game.assembly', {
      match: this.matchId, event, slot, expected: this.reservations.size,
      connected: [...this.members.values()].filter(s => s.ws?.readyState === 1).length,
      elapsedMs: Math.round(performance.now() - this.arrivalsUntil + assemblyMs),
    });
  }

  private updateAssembly() {
    const players = Array.from(this.reservations.values(), ({ slot, player }) => ({
      slot, p: this.config.seats[slot]!.p!, name: player.name,
      online: this.members.get(slot)?.ws?.readyState === 1,
    }));
    if (players.length && players.every((p) => p.online)) {
      this.kickoff(performance.now());
      return;
    }
    const remaining = Math.max(0, this.arrivalsUntil - performance.now());
    for (const { ws, slot, ticket } of this.members.values()) {
      if (ws?.readyState !== 1) continue;
      const notice: Notice = { type: 'assembly', code: this.code, quick: this.quick, slot, ticket, players, remaining };
      ws.send(JSON.stringify(notice));
    }
  }

  private cancelAssembly() {
    this.cancelled = true;
    this.progress('cancelled');
    const notice: Notice = { type: 'error', message: '单挑需要两名真人，本局已取消，不计战绩。请重新匹配。' };
    const text = JSON.stringify(notice);
    for (const { ws } of this.members.values()) if (ws?.readyState === 1) ws.send(text);
    return false;
  }

  private kickoff(now: number) {
    if (requiresFullRoster(this.quick, this.config) &&
        (this.reservations.size !== capacity(this.config) ||
         [...this.reservations.values()].some(m => this.members.get(m.slot)?.ws?.readyState !== 1)))
      return this.cancelAssembly();
    const waiting: Seat[] = [];
    for (const { slot, player, ticket } of this.reservations.values()) {
      if (this.members.get(slot)?.ws?.readyState === 1) continue;
      this.members.delete(slot);
      this.config.seats[slot] = { p: this.config.seats[slot]!.p, away: true };
      const seat = this.connection(undefined, slot);
      Object.assign(seat, { ticket, playerId: player.id, expires: now + holdMs });
      waiting.push(seat);
    }
    if (!this.members.size) {
      this.progress('empty');
      return false;
    }
    this.progress(waiting.length ? 'timeout' : 'ready');
    if (competitiveQueue(this.quick, this.config)) {
      const points = [...this.members.values()].map(s => this.profiles.get(s.playerId!)!.points);
      this.config.level = competitiveLevel(points, this.config.mode);
    }
    // Keep the locked powers for deterministic replay, including seat zero.
    // Only connected players count for the opening roster and rating.
    if (this.members.size < 2) delete this.config.opponent;
    this.arrivalsUntil = 0;
    this.launch();
    this.reservations.clear();
    for (const seat of waiting) this.members.set(seat.slot, seat);
    return this.started;
  }

  override drop(seat: Seat, leave: boolean) {
    if (this.cancelled) return;
    if (!this.assembling) return super.drop(seat, leave);
    if (leave) return this.release(seat.playerId!);
    seat.ws = undefined;
    this.progress('disconnected', seat.slot);
    this.updateAssembly();
  }

  release(id: number) {
    if (this.assembling) {
      const reserved = this.reservations.get(id);
      if (!reserved) throw Error('Missing reservation');
      const { slot } = reserved;
      const seat = this.members.get(slot);
      this.reservations.delete(id);
      this.members.delete(slot);
      this.config.seats[slot] = { p: this.config.seats[slot]!.p, away: true };
      if (seat) {
        const old = seat.ws;
        seat.ws = undefined;
        old?.close(4001);
      }
      this.progress('left', slot);
      if (requiresFullRoster(this.quick, this.config)) {
        this.cancelAssembly();
        return;
      }
      this.updateAssembly();
      return;
    }
    const seat = this.member(id);
    if (!seat) throw Error('Missing seat');
    const old = seat.ws;
    this.drop(seat, true);
    old?.close(4001);
  }

  enter(ws: RoomLink, pass: Exclude<GamePass, { type: 'join' }>) {
    const id = pass.player.id;
    if (this.cancelled) throw Error('Assembly cancelled');
    if (pass.type === 'recover' && pass.leave) throw Error('Release only');
    if (pass.type !== 'resume' && pass.launch && this.matchId !== pass.launch.matchId)
      throw Error('Expired launch');
    const existing = this.member(id);
    const reserved = this.reservations.get(id);
    const owner = this.assembling ? reserved : existing;
    if (!owner) throw Error('Missing seat');
    if (pass.type === 'resume' && pass.ticket !== owner.ticket) throw Error('Wrong seat');
    if (pass.type === 'start' && pass.launch.members.find((m) => m.player.id === id)?.ticket !== owner.ticket)
      throw Error('Expired launch ticket');
    // Rotate before the roster or begin message goes out. A displaced tab
    // cannot use its cached ticket to win back the seat on automatic retry.
    if (pass.type === 'recover' || existing?.ws) owner.ticket = crypto.randomUUID();
    if (!this.assembling) {
      const { slot } = owner;
      const late = this.started && !this.players.has(slot);
      if (late) {
        if (this.finished || !existing || existing.expires <= performance.now()) throw Error('Expired seat');
        const pick = this.config.seats[slot]!;
        Object.assign(pick, this.honors?.(id, pick.p!), { name: pass.player.name, takeover: true });
      }
      const seat = this.resume(ws, owner.ticket, id, pass.type === 'resume' ? pass.since : 0);
      if (late) {
        this.players.set(slot, id);
        this.announceSubstitute(seat, pass.player.name);
      }
      return seat;
    }
    const { slot, ticket } = owner;
    const draft = this.config.seats[slot]!;
    const old = existing?.ws;
    if (existing) existing.ws = undefined;
    old?.close(4001);
    const seat = this.assign(ws, slot, draft.p);
    this.config.seats[slot] = draft;
    Object.assign(seat, { playerId: id, ticket });
    this.progress('arrived', slot);
    this.updateAssembly();
    return seat;
  }

  takeover(ws: RoomLink, player: CloudPlayer, slot: number) {
    this.profiles.set(player.id, player);
    return this.takeSlot(ws, player.id, slot, player.name);
  }

  override advance(now: number) {
    if (this.cancelled) return false;
    if (this.assembling) return now < this.arrivalsUntil || this.kickoff(now);
    return super.advance(now);
  }

  private resultRoster(): Settlement['roster'] {
    return {
      individualRating: true,
      source: this.config.casual ? 'casual' : this.quick ? 'quick' : 'room',
      arena: this.config.map,
      room: this.code,
      capacity: this.config.seats.length,
      reason: this.game?.reason || null,
      members: Array.from(this.players, ([slot, player]) => ({
        slot,
        player,
        power: this.config.seats[slot]?.p ?? null,
        takeover: this.config.seats[slot]?.takeover ? 1 : 0,
      })),
    };
  }

  result(): Settlement | undefined {
    if (!this.started || !this.players.size) return;
    const roster = this.resultRoster();
    if (this.finished && this.game) {
      const scores = calculate(
        this.game,
        this.players,
        this.matchId,
        this.tick / 60,
        this.config.casual,
        new Set(roster.members.filter((m) => m.takeover).map((m) => m.slot)),
        this.rated,
        this.aiPlayed,
      );
      if (!scores) return;
      this.nextScore();
      return { ...scores.session, roster, rows: scores.rows, details: [...scores.details] };
    }
    if (!this.finished) Object.assign(roster, { source: 'aborted', reason: '对局中断，未结算' });
    return {
      uuid: this.matchId,
      mode: this.config.mode,
      played: Date.now(),
      participants: this.players.size,
      seconds: Math.round(this.tick / 60),
      roster,
      rows: [],
      details: [],
    };
  }

  describe(beat: GameHeartbeat) {
    const {
      code,
      listed,
      quick,
      config: { casual, mode, map, level, size, seats },
    } = this;
    // Keep every reserved player visible to the lobby during staggered transfers,
    // so a reconnect after the first heartbeat can still claim its original seat.
    const players = this.assembling
      ? Array.from(this.reservations.values(), ({ slot, player }) => ({
          slot,
          id: player.id,
          name: player.name,
          online: this.members.get(slot)?.ws?.readyState === 1,
        }))
      : Array.from(this.members.values(), (s) => ({
          slot: s.slot,
          id: s.playerId,
          name: seats[s.slot]?.name,
          online: s.ws?.readyState === 1,
        }));
    const online = players.filter((p) => p.online).length;
    const status = this.finished ? '已结束' : !this.started ? '等待中' : online ? '对战中' : '暂停';
    beat.rooms.push({
      matchId: this.matchId,
      code,
      listed,
      quick,
      casual: !!casual,
      mode,
      map: arenas[map].name,
      status,
      seconds: Math.floor(this.tick / 60),
      online,
      away: players.length - online,
      capacity: seats.length,
      players,
    });
    if ((listed || quick) && this.started && !this.finished && online)
      beat.directory.push({
        code,
        mode,
        map,
        level,
        size,
        players: online,
        playing: true,
        rtc: false,
        kind: !quick ? 'custom' : casual ? 'casual' : 'competitive',
      });
  }
}
