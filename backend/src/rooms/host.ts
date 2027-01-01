import { actionFor } from '../../../shared/actions.ts';
import { hasShop } from '../../../shared/modes.ts';
import type { Input } from '../../../shared/input.ts';
import { Witnesses } from './relay';
import { rankedRoster } from '../../../shared/career';
import { phase } from '../../../shared/festival';
import type { Command } from '../../../shared/protocol.ts';
import { ArenaRoom, type RoomLink, type Seat } from '../../../shared/room.ts';

export class BattleRoom extends ArenaRoom {
  protected override dedicated = true;
  // Choose once at launch. Only a simulated match can attest personal deliveries.
  protected override get relayOnly() {
    const { casual, mode } = this.config;
    return this.quick && !!casual && mode !== 'spy' && !(mode === 'gift' && phase(Date.now()));
  }
  private witnesses = new Witnesses();
  private connected() {
    return [...this.members.values()].filter((s) => s.ws?.readyState === 1);
  }
  acceptInput(seat: Seat, input: Input, now: number) {
    if (!this.started || this.finished) return;
    const game = this.game;
    if (game) {
      input.keys = input.keys.filter((key) => {
        const scope = actionFor(key)?.scope;
        if (scope === 'shop') return hasShop(game.mode) && !game.pauseRound &&
          (this.clock > 0 || key !== 'ready');
        return this.clock <= 0 && (scope === 'battle' || scope === game.mode);
      });
    }
    this.control(seat, input, now);
  }
  summary(s: Seat, m: Extract<Command, { type: 'summary' }>, now: number) {
    if (!this.timeline?.relay || this.finished) return;
    if (Array.isArray(m.available))
      m.available = m.available.map((v, i) => (this.config.seats[i] ? null : v));
    const peers = this.connected();
    const result = this.witnesses.accept(m, s, peers, this.tick, this.config.seats.length, now);
    if (result === 'end') this.witnesses.endAt = now;
    if (result === 'recover') for (const peer of peers) this.command(peer, { type: 'resync' }, now);
  }
  readonly players = new Map<number, number>();
  matchId: string = crypto.randomUUID();
  rated = false;
  // Server-only settlement state. Resuming restores control, never the lost eligibility.
  protected readonly aiPlayed = new Set<number>();
  honors?: (player: number, power: number) => { mastery: number; points: number; feat: boolean };
  scores?: (a: number, b: number) => import('../../../shared/protocol').DuelScore;
  protected override resetResult() {
    this.matchId = crypto.randomUUID();
    this.players.clear();
    this.aiPlayed.clear();
    this.listed = this.rated = false;
    this.witnesses.reset();
  }

  // Only original AI seats are empty in config. A disconnected player's fighter
  // can also be AI-controlled, but its ticket and settlement must stay intact.
  choices() {
    const relay = this.witnesses.choices(this.tick, this.connected());
    return this.config.seats.map((seat, i) => {
      if (seat || this.finished) return null;
      const f = this.game?.fighters[i];
      return f ? (f.dead || f.human ? null : f.p) : (relay[i] ?? null);
    });
  }
  takeSlot(ws: RoomLink, playerId: number, slot: number, name?: string) {
    const choice = this.started ? this.choices()[slot] : null;
    if (choice == null) throw Error('暂无可接管的 AI 席位');
    const seat = this.assign(ws, slot, choice);
    seat.playerId = playerId;
    this.config.seats[slot]!.takeover = true;
    if (name) this.config.seats[slot]!.name = name;
    if (this.honors) Object.assign(this.config.seats[slot]!, this.honors(playerId, choice));
    this.players.set(slot, playerId);
    if (this.game) {
      const actor = this.game.fighters[slot];
      actor.human = true;
      actor.name = actor.name.replace(/^AI·/, 'P' + (slot + 1) + '·');
    }
    this.witnesses.reset();
    this.begin(seat);
    if (name) this.announceSubstitute(seat, name);
    return seat;
  }

  override carrier(s: Seat) {
    if (!this.game) return;
    const b = this.game;
    return b.fighters[s.slot].team === b.attacking ? super.carrier(s) : undefined;
  }
  override drop(s: Seat, leave: boolean) {
    this.witnesses.reset();
    if ((this.rated || (this.config.casual && this.config.mode === 'gift')) &&
        this.started && !this.finished && this.game?.fighters[s.slot]?.human)
      this.aiPlayed.add(s.slot);
    super.drop(s, leave);
  }
  override advance(now: number) {
    if (this.timeline?.relay && this.witnesses.timedOut(now)) return false;
    if (this.witnesses.endAt && !this.finished) this.finished = this.witnesses.endAt;
    return super.advance(now);
  }
  override launch() {
    if (this.started || (this.config.opponent && !this.members.get(1)?.ws) || !this.prepareLaunch()) return;
    for (const s of this.members.values()) {
      const pick = this.config.seats[s.slot]!;
      if (this.honors && s.playerId) Object.assign(pick, this.honors(s.playerId, pick.p!));
    }
    this.config.resultId = this.matchId;
    const a = this.members.get(0)?.playerId,
      b = this.members.get(1)?.playerId;
    if (this.config.mode === 'duel') this.config.duelScore = a && b ? this.scores?.(a, b) : undefined;
    this.rated =
      this.quick &&
      !this.config.casual &&
      rankedRoster(this.config.mode, this.members.size) &&
      [...this.members.values()].every((s) => s.playerId && s.ws?.readyState === 1);
    super.launch();
    if (this.started)
      for (const seat of this.members.values()) if (seat.playerId) this.players.set(seat.slot, seat.playerId);
  }
}
