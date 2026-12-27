import type { SyncKvStorage } from '@cloudflare/workers-types';
import type { GamePass, Launch } from '../../../shared/cloud';

type Lease = { expires: number } & (
  | { kind: 'admit'; id: number }
  | { kind: 'publicMatch'; server: number }
  | { kind: 'pass'; pass: GamePass; server: number }
  | { kind: 'launch'; launch: Launch; server: number }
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
  issue(pass: GamePass, server: number) {
    const ticket = crypto.randomUUID();
    this.put('lease:' + ticket, { kind: 'pass', server, expires: Date.now() + 30000, pass });
    return ticket;
  }
  redeem(ticket: string, server: number) {
    const lease = this.entries.get('lease:' + ticket);
    if (lease?.kind !== 'pass' || lease.server !== server) return;
    const value = this.take(ticket);
    if (value?.kind === 'pass') return value.pass;
  }
  launch(code: string, launch: Launch, server: number) {
    if (launch.config.queuedMatch === launch.matchId)
      this.put('lease:public:' + launch.matchId, { kind: 'publicMatch', server, expires: Date.now() + 86400000 });
    this.put('lease:' + code, { kind: 'launch', server, expires: Date.now() + 30000, launch });
  }
  publicMatch(server: number, matchId?: string) {
    if (!matchId) return false;
    const entry = this.entries.get('lease:public:' + matchId);
    return entry?.kind === 'publicMatch' && entry.server === server && entry.expires > Date.now();
  }
  pending(code: string) {
    const lease = this.entries.get('lease:' + code);
    if (lease?.kind === 'launch' && Date.now() < lease.expires) return lease.launch;
  }
  owner(code: string) {
    const entry = this.entries.get('lease:' + code);
    if (entry?.kind === 'launch' && Date.now() < entry.expires) return entry.server;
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
