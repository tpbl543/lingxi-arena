import { rules } from '../../../shared/simulation/version';
import { versionHistoryLimit, type HomeStatus, type UpdatePolicy } from '../../../shared/releases';
import type { SyncKvStorage } from '@cloudflare/workers-types';
import type { GameHeartbeat } from '../../../shared/cloud';
import { routes } from '../../../shared/routes';
import { digest, fail, json } from '../profile/auth';
import type { Leases } from './leases';
import { ResourceHistory } from './monitor';

const lifetime = 90000;
type Config = { id: number; name: string; url: string; limit: number; enabled: boolean };
type Registered = Config & { hash?: string; updates?: UpdatePolicy };
type Sample = { expires: number; value: GameHeartbeat; manualHistory?: HomeStatus['history'] };
type LastVersion = Pick<GameHeartbeat, 'managed' | 'rules'> & {
  received: number;
  manualHistory?: HomeStatus['history'];
};
export type ServerInfo = Config & {
  lastVersion?: LastVersion;
  manualHistory?: HomeStatus['history'];
  managed?: GameHeartbeat['managed'];
  target?: string;
  paused?: boolean;
  rules?: number;
  online: boolean;
  received: number | null;
  rooms: number;
  reserved: number;
  seats: number;
};
const key = (name: string, id: number) => (id === 1 ? name : name + ':' + id);
const historyKey = (id: number) => (id === 1 ? 'monitor:' : 'samples:' + id + ':');
const local = (url: string) => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);

function address(input: unknown, development: boolean) {
  if (typeof input !== 'string' || input.length > 512 || !URL.canParse(input)) return;
  const u = new URL(input);
  if (u.username || u.password || u.search || u.hash || !['/', routes.rooms].includes(u.pathname)) return;
  if (u.protocol === 'https:') u.protocol = 'wss:';
  if (u.protocol !== 'wss:' && !(development && local(input) && u.protocol === 'ws:')) return;
  if (!development && local(input)) return;
  return u.origin + routes.rooms;
}

// One lobby serializes allocation and server edits. Only the hashed credential
// is durable. Public room records never include addresses or credentials.
export class Fleet {
  private servers = new Map<number, Registered>();
  private samples = new Map<number, Sample>();
  private charts = new Map<number, ResourceHistory>();
  private versions = new Map<string, HomeStatus['history']>();
  private previous = 0;
  constructor(
    private kv: SyncKvStorage,
    private leases: Leases,
    private home: string,
    private target?: string,
  ) {
    const saved = kv.get<Registered[]>('servers') ?? [
      { id: 1, name: '家庭游戏服', url: home, limit: 200, enabled: true },
    ];
    for (const item of saved) {
      if (item.id === 1) item.url = home;
      this.servers.set(item.id, item);
      const sample = kv.get<Sample>(key('heartbeat', item.id));
      if (sample) this.samples.set(item.id, sample);
    }
  }

  authenticate(hash: string) {
    return hash && [...this.servers.values()].find((s) => s.hash === hash)?.id;
  }
  private history(id: number) {
    if (!this.charts.has(id)) this.charts.set(id, new ResourceHistory(this.kv, historyKey(id)));
    return this.charts.get(id)!;
  }
  live(id: number) {
    const sample = this.samples.get(id);
    if (sample && Date.now() < sample.expires) return sample.value;
  }
  private received(id: number) {
    const sample = this.samples.get(id);
    return sample ? sample.expires - lifetime : null;
  }
  private lastVersion(id: number): LastVersion | undefined {
    const sample = this.samples.get(id);
    if (!sample) return this.kv.get<LastVersion>(key('lastVersion', id));
    const { managed, rules } = sample.value;
    return { managed, rules, received: sample.expires - lifetime, manualHistory: sample.manualHistory };
  }
  // Keep the journal out of frequently rewritten heartbeat samples and matchmaking responses.
  private journal(id: number, manual: boolean, recent: HomeStatus['history'] = []) {
    const k = key(manual ? 'manualVersions' : 'managedVersions', id);
    let saved = this.versions.get(k);
    if (!saved) {
      const previous = this.lastVersion(id);
      const legacy = manual ? previous?.manualHistory : previous?.managed?.history;
      saved = this.kv.get<HomeStatus['history']>(k) ?? legacy ?? [];
      this.versions.set(k, saved);
      if (legacy?.length && saved === legacy) this.kv.put(k, saved);
    }
    const head = recent[0], last = saved[0];
    if (!head || (recent.length <= saved.length && last && head.at === last.at &&
        head.id === last.id && head.state === last.state && head.from === last.from)) return saved;
    // Older managers send overlapping snapshots. Preserve distinct stages of the same update.
    const events = new Map<string, typeof head>();
    for (const e of [...recent, ...saved]) {
      const token = [e.at, e.id, e.state].join(':');
      if (!events.has(token)) events.set(token, { at: e.at, id: e.id, state: e.state, from: e.from });
    }
    const history = [...events.values()].slice(0, versionHistoryLimit);
    this.kv.put(k, history);
    this.versions.set(k, history);
    return history;
  }
  list(includeVersions = false): ServerInfo[] {
    const counts = this.leases.reservations();
    return [...this.servers.values()].map(({ id, name, url, enabled, limit }) => {
      const beat = this.live(id);
      const report = includeVersions ? this.lastVersion(id) : undefined;
      if (report?.managed) report.managed = { ...report.managed, history: this.journal(id, false) };
      if (report?.manualHistory) report.manualHistory = this.journal(id, true);
      return {
        id,
        name,
        url,
        enabled,
        limit,
        rules: beat?.rules,
        managed: beat && (report?.managed ?? beat.managed),
        lastVersion: !beat ? report : undefined,
        manualHistory: beat && report?.manualHistory,
        target: this.target,
        paused: this.servers.get(id)?.updates?.paused,
        online: !!beat,
        received: this.received(id),
        rooms: beat?.rooms.length ?? 0,
        reserved: counts.get(id) ?? 0,
        seats: beat?.rooms.reduce((n, r) => n + r.online, 0) ?? 0,
      };
    });
  }
  report(id: number, network: boolean) {
    if (!this.servers.has(id)) return fail('服务器不存在', 404);
    const beat = this.live(id);
    const data = network
      ? { rooms: beat?.rooms ?? [], traffic: beat?.traffic }
      : this.history(id).report(beat, this.received(id), Date.now());
    return json({ ...data, servers: this.list() });
  }
  private clear(id: number, expired = false) {
    // Keep only the last version report on timeout. Never retain it across host replacement.
    const snapshot = expired && this.lastVersion(id);
    if (snapshot) this.kv.put(key('lastVersion', id), snapshot);
    else this.kv.delete(key('lastVersion', id));
    if (!expired) for (const name of ['managedVersions', 'manualVersions']) {
      this.versions.delete(key(name, id));
      this.kv.delete(key(name, id));
    }
    this.samples.delete(id);
    this.kv.delete(key('heartbeat', id));
    this.kv.delete(key('kick', id));
  }

  async edit(body: Config & { action: string }) {
    const adding = body?.action === 'add';
    const server = adding ? undefined : this.servers.get(body?.id);
    if (!adding && !server) return fail('服务器不存在', 404);
    const id = adding ? (this.kv.get<number>('lastServerId') ?? 1) + 1 : body.id;
    const inUse = !!this.live(id)?.rooms.length || !!this.leases.reservations().get(id);
    let secret: string | undefined;
    if (server && ['pauseUpdates', 'resumeUpdates', 'checkUpdate', 'rollback'].includes(body.action)) {
      const home = this.live(id)?.managed;
      if (!home) return fail('请先连接家庭服更新管理进程', 409);
      const prior = server.updates;
      if (body.action === 'rollback') {
        if (!home.previous || home.previous === home.active) return fail('没有可回退版本', 409);
        server.updates = { paused: true, rollback: home.previous, check: Date.now() };
      } else if (body.action === 'checkUpdate') {
        server.updates = { paused: prior?.paused, check: Date.now() };
      } else server.updates = { paused: body.action === 'pauseUpdates', check: Date.now() };
    } else if (body.action === 'remove' || body.action === 'rotate') {
      if (id === 1) return fail('默认服由部署配置管理');
      if (inUse || server!.enabled) return fail('请先暂停接收新局并等待对局全部结束', 409);
      if (body.action === 'remove') {
        this.servers.delete(id);
        this.charts.delete(id);
        for (const [k] of this.kv.list({ prefix: historyKey(id) })) this.kv.delete(k);
      } else {
        secret = freshSecret();
        server!.hash = await digest(secret);
      }
      this.clear(id);
    } else if (adding || body.action === 'update') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const url = id === 1 ? this.home : address(body.url, !!this.home && local(this.home));
      if (
        !name ||
        name.length > 36 ||
        /[\x00-\x1f]/.test(name) ||
        !url ||
        !Number.isInteger(body.limit) ||
        body.limit < 1 ||
        body.limit > 200 ||
        typeof body.enabled !== 'boolean'
      )
        return fail('请检查名称、WSS 地址和房间上限');
      if ([...this.servers.values()].some((s) => s.id !== id && (s.name === name || s.url === url)))
        return fail('名称或地址已被使用', 409);
      if (server && server.url !== url) {
        if (inUse || server.enabled) return fail('请先暂停接收新局并等待对局全部结束', 409);
        this.clear(id);
      }
      if (adding) {
        secret = freshSecret();
        this.kv.put('lastServerId', id);
      }
      const hash = secret ? await digest(secret) : server?.hash;
      this.servers.set(id, { id, name, url, hash, limit: body.limit, enabled: body.enabled, updates: server?.updates });
    } else return fail('无效操作');
    this.kv.put('servers', [...this.servers.values()]);
    return json({ id, secret, servers: this.list(true) });
  }
  beat(id: number, value: GameHeartbeat) {
    if (!this.servers.has(id)) return fail('服务器不存在', 403);
    const now = Date.now();
    const claimed = new Set<string>();
    for (const other of this.active()) {
      if (other.id !== id) for (const room of other.beat.rooms) claimed.add(room.code);
    }
    for (const room of value.rooms) {
      const reserved = this.leases.owner(room.code);
      if ((reserved && reserved !== id) || claimed.has(room.code)) return fail('房间归属冲突', 409);
      claimed.add(room.code);
    }
    // Preserve the original queue label when the host ran a public AI match.
    for (const room of value.rooms) {
      if (!value.individualRating) this.leases.recordAbsence(id, room);
      if (room.quick || !room.listed || !this.leases.publicMatch(id, room.matchId)) continue;
      room.quick = true;
      const entry = value.directory.find(r => r.code === room.code);
      if (entry) entry.kind = 'competitive';
    }
    const wasOnline = !!this.live(id);
    const sample: Sample = { value, expires: now + lifetime };
    if (value.managed) {
      value.managed.history = this.journal(id, false, value.managed.history).slice(0, 1);
    } else if (value.manualBuild) {
      const previous = this.lastVersion(id);
      const from = previous?.managed?.active ?? this.journal(id, true)[0]?.id;
      const recent = value.manualBuild === previous?.manualHistory?.[0]?.id ? [] :
        [{ id: value.manualBuild, from, state: 'ready' as const, at: now }];
      sample.manualHistory = this.journal(id, true, recent).slice(0, 1);
    }
    this.samples.set(id, sample);
    this.kv.put(key('heartbeat', id), sample);
    this.history(id).record(value, now);
    for (const room of value.rooms) this.leases.arrived(room.code, id);
    const k = key('kick', id);
    const kick = this.kv.get<number[]>(k) ?? [];
    if (kick.length) this.kv.delete(k);
    return json({ kick: wasOnline ? kick : [], policy: this.servers.get(id)?.updates });
  }
  kick(ids: Set<number>) {
    for (const { id } of this.active()) {
      const k = key('kick', id);
      this.kv.put(k, [...new Set([...(this.kv.get<number[]>(k) ?? []), ...ids])]);
    }
  }
  active() {
    return [...this.servers.values()].flatMap(({ id, name, url }) => {
      const beat = this.live(id);
      return beat ? [{ id, name, url, beat }] : [];
    });
  }
  route(code: string) {
    const lease = this.leases.route(code);
    if (lease) return { generation: lease.generation, rules: lease.rules ?? rules };
    const owner = this.owner(code);
    const live = owner && this.live(owner.id);
    const room = live?.rooms.find(r => r.code === code);
    if (room) return { generation: room.generation, rules: room.rules ?? live!.rules };
  }
  owner(code: string) {
    const id = this.leases.owner(code);
    if (id) return this.live(id) ? this.servers.get(id) : undefined;
    return this.active().find((s) => s.beat.rooms.some((r) => r.code === code));
  }
  // Count transfers immediately, before the first game heartbeat. Rotate equal
  // loads so a sequence of short matches does not always land on server one.
  upgrading() {
    return !!this.target && this.list().some(s => s.enabled && s.online && !!s.managed &&
      !s.paused && s.rules !== rules && s.managed.state !== 'failed' && s.rooms + s.reserved < s.limit);
  }
  choose(allocate = false) {
    const candidates = this.list().filter(
      (s) => s.enabled && s.online && s.managed?.accepting !== false && s.rules === rules && s.url && s.rooms + s.reserved < s.limit,
    );
    const load = (s: ServerInfo) => (s.rooms + s.reserved) / s.limit;
    const next = candidates.sort(
      (a, b) =>
        load(a) - load(b) || Number(a.id <= this.previous) - Number(b.id <= this.previous) || a.id - b.id,
    )[0];
    if (allocate && next) this.previous = next.id;
    return next;
  }
  nextWake() {
    let at = Infinity;
    for (const sample of this.samples.values()) at = Math.min(at, sample.expires);
    return at;
  }
  cleanup() {
    for (const [id, sample] of this.samples) if (sample.expires <= Date.now()) this.clear(id, true);
  }
}

function freshSecret() {
  return 'lxg_' + (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '');
}
