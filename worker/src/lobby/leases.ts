import type { SyncKvStorage } from '@cloudflare/workers-types';
import type { GameHeartbeat, GamePass, Launch } from '../../../shared/cloud';

const lifetime = 90000;

type Lease = { expires: number } & (
  | { kind: 'admit'; id: number }
  | { kind: 'pass'; pass: GamePass }
  | { kind: 'launch'; launch: Launch }
);

// Persist short-lived capabilities across hibernation, never in D1 or in public
// directory records. Consume synchronously before any database/network awaits.
export class Leases {
  private entries: Map<string, Lease>;
  private heartbeat?: { expires: number; value: GameHeartbeat };
  constructor(private kv: SyncKvStorage) {
    this.entries = new Map(kv.list<Lease>({ prefix: 'lease:' }));
    this.heartbeat = kv.get('heartbeat');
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
    if (!value || value.kind === 'launch') return;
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
  issue(pass: GamePass) {
    const ticket = crypto.randomUUID();
    this.put('lease:' + ticket, { kind: 'pass', expires: Date.now() + 30000, pass });
    return ticket;
  }
  redeem(ticket: string) {
    const value = this.take(ticket);
    if (value?.kind === 'pass') return value.pass;
  }
  launch(code: string, launch: Launch) {
    this.put('lease:' + code, { kind: 'launch', expires: Date.now() + 30000, launch });
  }
  pending(code: string) {
    const lease = this.entries.get('lease:' + code);
    if (lease?.kind === 'launch' && Date.now() < lease.expires) return lease.launch;
  }
  occupied(id: number) {
    const live = this.home?.rooms.find(
      (r) => r.status !== '已结束' && r.players.some((p) => p.id === id),
    );
    if (live) return live.code;
    for (const [key, lease] of this.entries) {
      if (lease.kind === 'launch' && lease.expires > Date.now() &&
          lease.launch.members.some((m) => m.player.id === id)) return key.slice('lease:'.length);
    }
  }
  transferring(id: number) {
    // An unredeemed visitor pass alone does not prove seat ownership.
    for (const lease of this.entries.values()) {
      if (lease.kind === 'pass' && lease.expires > Date.now() && lease.pass.player.id === id)
        return true;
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
    // Do not evict a later login for a command issued while the game server was offline.
    if (this.home) this.kv.put('kick', [...new Set([...(this.kv.get<number[]>('kick') ?? []), ...ids])]);
  }
  beat(value: GameHeartbeat, now = Date.now()) {
    const wasOnline = !!this.home;
    if (value.traffic) value.traffic.buckets = [];
    this.heartbeat = { expires: now + lifetime, value };
    this.kv.put('heartbeat', this.heartbeat);
    for (const r of value.rooms) if (this.pending(r.code)) this.remove('lease:' + r.code);
    const kick = this.kv.get<number[]>('kick') ?? [];
    if (kick.length) this.kv.delete('kick');
    return wasOnline ? kick : [];
  }
  get received() {
    return this.heartbeat ? this.heartbeat.expires - lifetime : null;
  }
  get home() {
    if (this.heartbeat && Date.now() < this.heartbeat.expires) return this.heartbeat.value;
  }
  nextWake() {
    let next = this.heartbeat?.expires ?? Infinity;
    for (const value of this.entries.values()) next = Math.min(next, value.expires);
    return next;
  }
  cleanup() {
    if (this.heartbeat && !this.home) {
      this.heartbeat = undefined;
      this.kv.delete('heartbeat');
    }
    for (const [key, value] of this.entries) if (Date.now() >= value.expires) this.remove(key);
  }
}
