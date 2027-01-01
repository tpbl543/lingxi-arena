import { rankedRoster } from '../../../shared/career';
import type { SyncKvStorage } from '@cloudflare/workers-types';
import type { GameHeartbeat, GamePass, Launch } from '../../../shared/cloud';

type Lease = { expires: number } & (
  | { kind: 'admit'; id: number }
  | { kind: 'publicMatch'; server: number; eligible?: number[] }
  | { kind: 'pass'; pass: GamePass; server: number; generation?: string }
  | { kind: 'launch'; launch: Launch; server: number; generation?: string; rules?: number }
);

// Persist short-lived capabilities across hibernation, never in D1 or in public
// directory records. Consume synchronously before any database/network awaits.
export class Leases {
  private entries: Map<string, Lease>;
  constructor(private kv: SyncKvStorage) {
    this.entries = new Map(kv.list<Lease>({ prefix: 'lease:' }));
    for (const lease of this.entries.values()) if (lease.kind !== 'admit') lease.server ??= 1;
  }
  private put(key: string, lease: Lease) {
    this.entries.set(key, lease);
    this.kv.put(key, lease);
  }
  private remove(key: string) {
    this.entries.delete(key);
    this.kv.delete(key);
  }
  private take(token: string) {
    const key = 'lease:' + token;
    const value = this.entries.get(key);
    if (!value || value.kind === 'launch' || value.kind === 'publicMatch') return;
    this.remove(key);
    if (Date.now() < value.expires) return value;
  }
  admit(id: number) {
    if (this.entries.size >= 4096) return;
    const admission = crypto.randomUUID();
    this.put('lease:' + admission, { kind: 'admit', expires: Date.now() + 30000, id });
    return admission;
  }
  consume(admission: string) {
    const value = this.take(admission);
    if (value?.kind === 'admit') return value.id;
  }
  issue(pass: GamePass, server: number, generation?: string) {
    const ticket = crypto.randomUUID();
    this.put('lease:' + ticket, { kind: 'pass', server, generation, expires: Date.now() + 30000, pass });
    return ticket;
  }
  redeem(ticket: string, server: number, generation?: string) {
    const lease = this.entries.get('lease:' + ticket);
    if (lease?.kind !== 'pass' || lease.server !== server || lease.generation !== generation) return;
    const value = this.take(ticket);
    if (value?.kind === 'pass') return value.pass;
  }
  launch(code: string, launch: Launch, server: number, individualRating = false, generation?: string, rules?: number) {
    const { config, members, matchId } = launch;
    const listed = config.queuedMatch === matchId;
    // Older homes report only a room-wide rating. Keep their original roster
    // on the lobby side until settlement, scoped to a single server and match.
    if (listed || (!individualRating && launch.quick && !config.casual && rankedRoster(config.mode, members.length)))
      this.put('lease:public:' + matchId, {
        kind: 'publicMatch', server, eligible: members.map(m => m.player.id), expires: Date.now() + 86400000,
      });
    this.put('lease:' + code, { kind: 'launch', server, generation, rules, expires: Date.now() + 30000, launch });
  }
  publicMatch(server: number, matchId?: string) {
    if (!matchId) return null;
    const entry = this.entries.get('lease:public:' + matchId);
    return entry?.kind === 'publicMatch' && entry.server === server && entry.expires > Date.now()
      ? entry.eligible ?? [] : null;
  }
  recordAbsence(server: number, room: GameHeartbeat['rooms'][number], returning?: number) {
    if (!room.matchId || (room.status !== '对战中' && room.status !== '暂停')) return;
    const key = 'lease:public:' + room.matchId;
    const entry = this.entries.get(key);
    if (entry?.kind !== 'publicMatch' || entry.server !== server || !entry.eligible?.length) return;
    const eligible = entry.eligible.filter(id =>
      !room.players.some(p => p.id === id && (!p.online || returning === id)));
    if (eligible.length !== entry.eligible.length) this.put(key, { ...entry, eligible });
  }
  pending(code: string) {
    const lease = this.entries.get('lease:' + code);
    if (lease?.kind === 'launch' && Date.now() < lease.expires) return lease.launch;
  }
  route(code: string) {
    const entry = this.entries.get('lease:' + code);
    if (entry?.kind === 'launch' && entry.expires > Date.now()) return entry;
  }
  owner(code: string) {
    return this.route(code)?.server;
  }
  arrived(code: string, server: number) {
    if (this.owner(code) === server) this.remove('lease:' + code);
  }
  reservations() {
    const counts = new Map<number, number>();
    const now = Date.now();
    for (const lease of this.entries.values()) {
      if (lease.kind === 'launch' && lease.expires > now)
        counts.set(lease.server, (counts.get(lease.server) ?? 0) + 1);
    }
    return counts;
  }
  occupied(id: number) {
    for (const [key, lease] of this.entries) {
      if (
        lease.kind === 'launch' &&
        lease.expires > Date.now() &&
        lease.launch.members.some((m) => m.player.id === id)
      )
        return key.slice('lease:'.length);
    }
  }
  transferring(id: number) {
    // An unredeemed visitor pass alone does not prove seat ownership.
    for (const lease of this.entries.values()) {
      if (lease.kind === 'pass' && lease.expires > Date.now() && lease.pass.player.id === id) return true;
    }
    return false;
  }
  revokePasses(id: number) {
    for (const [key, lease] of this.entries)
      if (lease.kind === 'pass' && lease.pass.player.id === id) this.remove(key);
  }
  kick(ids: Set<number>) {
    for (const [key, lease] of this.entries) {
      if (
        (lease.kind === 'pass' && ids.has(lease.pass.player.id)) ||
        (lease.kind === 'admit' && ids.has(lease.id))
      )
        this.remove(key);
    }
  }
  nextWake() {
    let next = Infinity;
    for (const value of this.entries.values()) next = Math.min(next, value.expires);
    return next;
  }
  cleanup() {
    for (const [key, value] of this.entries) if (Date.now() >= value.expires) this.remove(key);
  }
}
