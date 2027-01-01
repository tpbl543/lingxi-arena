import { target as homeTarget } from '../release';
import { shooterWarning, towerConflict } from '../../../shared/tower-draft';
import { tierIndex } from '../../../shared/career';
import { accepts, matchWaiting } from './matching';
import { withSelection } from '../../../shared/traits';
import { loadouts } from '../profile/collection';
import type { DurableObjectState, WebSocket } from '@cloudflare/workers-types';
import { validName } from '../../../shared/accounts';
import type { CloudPlayer, GameHeartbeat, GamePass, Launch } from '../../../shared/cloud';
import { allowsQueue } from '../../../shared/modes';
import {
  chatText,
  competitiveQueue,
  holdMs,
  isProbe,
  lockMs,
  type Command,
  type Notice,
  type PublicRoom,
} from '../../../shared/protocol';
import { clientRules as rules } from '../../../shared/simulation/version';
import { power, valid } from '../../../shared/validation/config';
import type { Env } from '../env';
import { duelScore, playerInfo } from '../profile/index';
import {
  addMember,
  allowsRTC,
  countdown,
  directory,
  draft,
  fillAt,
  launch,
  overview,
  pickRoom,
  removeMember,
  swap,
  type Draft,
  type Member,
} from './draft';
import { Fleet } from './fleet';
import { PublicationSchedule } from './publications';
import { Leases } from './leases';
import { signal } from './signals';

declare const WebSocketPair: typeof import('@cloudflare/workers-types').WebSocketPair;
type Attachment = { type: 'alerts' | 'presence' | 'directory' } | { type: 'seat'; code: string; id: number };
type Hello = Extract<Command, { type: 'create' | 'queue' | 'join' | 'resume' | 'recover' }>;

function send(ws: WebSocket | undefined, notice: Notice) {
  if (ws?.readyState === 1) ws.send(JSON.stringify(notice));
}
function reject(ws: WebSocket, message: string, retryQueue?: true) {
  send(ws, { type: 'error', message, retryQueue });
  ws.close(4000);
}
function code() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (n) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n & 31]).join('');
}

// Only the Worker forwards requests to this object. The public socket speaks
// lobby commands only. Game tickets are redeemed via the authenticated API.
export class Lobby {
  private drafts: Map<string, Draft>;
  private leases: Leases;
  private fleet: Fleet;
  private seats = new Map<number, WebSocket>();
  private notices: PublicationSchedule;
  private passive = new Set<WebSocket>();
  private presence = new Set<WebSocket>();
  private browsers = new Set<WebSocket>();
  private directory: PublicRoom[];
  private version: number;
  private limits = new WeakMap<WebSocket, { second: number; count: number; chatAt: number }>();
  private alarmAt = Infinity;
  private matchAt = Infinity;
  constructor(
    private ctx: DurableObjectState,
    private env: Env,
  ) {
    const kv = ctx.storage.kv;
    this.drafts = new Map(Array.from(kv.list<Draft>({ prefix: 'draft:' }), ([, r]) => [r.code, r]));
    for (const r of this.drafts.values()) {
      if (!competitiveQueue(r.quick, r.config)) continue;
      for (const m of r.members) m.queuedAt ??= m.lockUntil - lockMs;
      // Recompute on the first wake after hibernation, including older drafts.
      this.matchAt = Date.now();
    }
    this.leases = new Leases(kv);
    this.notices = new PublicationSchedule(kv);
    this.fleet = new Fleet(kv,this.leases,env.GAME_URL ?? '', homeTarget?.id);
    this.directory = kv.get<PublicRoom[]>('directory') ?? [];
    this.version = kv.get<number>('version') ?? 0;
    for (const ws of ctx.getWebSockets()) {
      const a: Attachment | null = ws.deserializeAttachment();
      if (a) this.attach(ws, a);
    }
    // A Worker release may wake a draft created under a different simulation.
    // Its members have no running battle to resume. Never mix their inputs.
    for (const room of this.drafts.values()) {
      if (room.rules === undefined || room.rules === rules) continue;
      for (const member of room.members) {
        const ws = this.seats.get(member.player.id);
        if (ws) reject(ws, '游戏版本已更新，请刷新后重新匹配。');
      }
      this.closeDraft(room);
    }
    if (Number.isFinite(this.matchAt)) this.schedule();
  }
  private attach(ws: WebSocket, a: Attachment) {
    ws.serializeAttachment(a);
    if (a.type === 'alerts') this.passive.add(ws);
    if (a.type === 'presence') this.presence.add(ws);
    if (a.type === 'directory') this.browsers.add(ws);
    if (a.type === 'seat') this.seats.set(a.id, ws);
  }
  private count() {
    for (const ws of this.presence) send(ws, { type: 'count', count: this.presence.size });
  }
  private publish(snapshot = false) {
    if (!this.browsers.size && !snapshot) return;
    const rooms = [...this.drafts.values()].flatMap(directory).concat(this.fleet.active().flatMap(s => s.beat.rules === rules ? s.beat.directory : []));
    const previous = new Map(this.directory.map((r) => [r.code, JSON.stringify(r)]));
    const changed = rooms.filter((r) => previous.get(r.code) !== JSON.stringify(r));
    for (const r of rooms) previous.delete(r.code);
    if (!changed.length && !previous.size) return;
    this.directory = rooms;
    this.ctx.storage.kv.put('directory', rooms);
    this.ctx.storage.kv.put('version', ++this.version);
    for (const ws of this.browsers)
      send(ws, {
        type: 'directoryDelta',
        version: this.version,
        rooms: changed,
        removed: [...previous.keys()],
      });
  }
  private schedule(reloaded = false) {
    const now = Date.now();
    if (this.notices.advance(now, reloaded)) {
      const update = JSON.stringify({ type: 'publications', active: this.notices.active });
      for (const subscribers of [this.presence, this.passive])
        for (const ws of subscribers) if (ws.readyState === 1) ws.send(update);
    }
    let at = Math.min(this.matchAt, this.leases.nextWake(), this.fleet.nextWake(), this.notices.nextWake);
    for (const r of this.drafts.values()) {
      at = Math.min(at, r.negotiating?.expires ?? (r.deadline || Infinity));
      for (const m of r.members) {
        if (m.awayUntil) at = Math.min(at, m.awayUntil);
        if (!r.config.seats[m.slot]?.locked) at = Math.min(at, m.lockUntil);
      }
    }
    // Earlier alarms are harmless. Never postpone another room's deadline.
    if (at < this.alarmAt) {
      this.alarmAt = at;
      this.ctx.waitUntil(this.ctx.storage.setAlarm(at));
    }
  }
  async fetch(request: Request) {
    const path = new URL(request.url).pathname;
    if (path === '/rooms' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      this.ctx.acceptWebSocket(pair[1]);
      return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
    }
    if (path === '/monitor' || path === '/network') {
      const id = Number(new URL(request.url).searchParams.get('server') ?? 1);
      return this.fleet.report(id,path === '/network');
    }
    if (path === '/servers') {
      if (request.method === 'GET') return Response.json({servers:this.fleet.list(true)});
      const data: Parameters<Fleet['edit']>[0] = await request.json();
      return this.ctx.blockConcurrencyWhile(async () => {
        const result = await this.fleet.edit(data);
        this.publish();
        this.schedule();
        return result;
      });
    }
    if (path === '/overview') {
      const active = this.fleet.active();
      const rooms = active.flatMap(s=>s.beat.rooms.map(r=>({...r,server:s.name})));
      return Response.json({
        rooms: [...this.drafts.values()].map(overview).concat(rooms),
        presence: this.presence.size,
        uptime: active[0]?.beat.uptime ?? 0,
        incidents: active.flatMap(s=>s.beat.incidents),
        serverOnline: !!active.length,
        onlineServers: active.length,
      });
    }
    if (request.method !== 'POST') return new Response(null, { status: 404 });
    if (path === '/publications') {
      await this.notices.reload(this.env.DB);
      this.schedule(true);
      return new Response(null, { status: 204 });
    }
    if (path === '/resolve') {
      const { hash }: {hash:string} = await request.json();
      return Response.json({ server:this.fleet.authenticate(hash) });
    }
    if (path === '/internal/heartbeat') {
      const { server, heartbeat }: {server:number;heartbeat:GameHeartbeat} = await request.json();
      if (heartbeat.rooms.some(r=>this.drafts.has(r.code))) return new Response(null,{status:409});
      const reply = this.fleet.beat(server,heartbeat);
      this.schedule();
      this.publish();
      return reply;
    }
    if (path === '/public-match') {
      const { server, matchId }: { server: number; matchId: string } = await request.json();
      return Response.json(this.leases.publicMatch(server, matchId));
    }
    const { id, ids, ticket, server, generation }: { generation?: string; id: number; ids?: number[]; ticket: string; server:number } = await request.json();
    if (path === '/internal/redeem') {
      const pass = typeof ticket === 'string' && this.leases.redeem(ticket,server,generation);
      if (pass && (pass.type === 'resume' || pass.type === 'recover')) {
        const beat = this.fleet.live(server);
        const room = !beat?.individualRating && beat?.rooms.find(r => r.code === pass.code);
        if (room) this.leases.recordAbsence(server, room, pass.player.id);
      }
      return pass ? Response.json(pass) : new Response(null, { status: 403 });
    }
    if (path === '/kick') {
      const targets = new Set((ids ?? [id]).filter(Number.isSafeInteger));
      this.leases.kick(targets);
      this.fleet.kick(targets);
      for (const r of this.drafts.values())
        for (const m of r.members) {
          if (!targets.has(m.player.id)) continue;
          this.seats.get(m.player.id)?.close(4000);
          this.drop(r, m, true);
        }
      return Response.json({ ok: true });
    }
    if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 400 });
    if (path === '/locate') return Response.json({ code: this.locate(id) ?? '' });
    if (path === '/invites')
      return Response.json(
        [...this.drafts.values()]
          .filter(
            (r) =>
              r.opponent === id &&
              r.members.length === 1 &&
              r.members[0].player.id !== id &&
              !r.members[0].awayUntil,
          )
          .map((r) => ({ code: r.code, name: r.members[0].player.name })),
      );
    if (path === '/admit') {
      const admission = this.leases.admit(id);
      this.schedule();
      return admission ? Response.json({ admission }) : new Response(null, { status: 429 });
    }
    return new Response(null, { status: 404 });
  }
  private save(r: Draft) {
    this.drafts.set(r.code, r);
    this.ctx.storage.kv.put('draft:' + r.code, r);
    this.schedule();
    this.publish();
  }
  private roster(r: Draft, membership = true) {
    const now = Date.now();
    if (membership && competitiveQueue(r.quick, r.config)) {
      this.drafts.set(r.code, r);
      this.match(now, r);
      return;
    }
    this.broadcast(r, now);
    this.schedule();
    this.publish();
  }
  private match(now: number, updated?: Draft) {
    const { changed, at } = matchWaiting(this.drafts.values(), now);
    this.matchAt = at;
    if (updated) changed.add(updated);
    for (const r of changed) {
      if (!r.members.length) {
        this.drafts.delete(r.code);
        this.ctx.storage.kv.delete('draft:' + r.code);
        continue;
      }
      for (const { player } of r.members) {
        const ws = this.seats.get(player.id);
        if (ws) this.attach(ws, { type: 'seat', code: r.code, id: player.id });
      }
      this.broadcast(r, now);
    }
    this.schedule();
    this.publish();
  }
  private broadcast(r: Draft, now: number) {
    countdown(r, now);
    this.drafts.set(r.code, r);
    this.ctx.storage.kv.put('draft:' + r.code, r);
    const fill = fillAt(r);
    for (const m of r.members)
      send(this.seats.get(m.player.id), {
        type: 'roster',
        code: r.code,
        slot: m.slot,
        ticket: m.ticket,
        quick: r.quick,
        config: r.config,
        search: competitiveQueue(r.quick, r.config) ? {
          tier: tierIndex(m.player.points),
          elapsed: Math.max(0, now - m.queuedAt),
          fillIn: Number.isFinite(fill) ? Math.max(0, fill - now) : undefined,
          reselect: m.reselect,
        } : undefined,
        lockRemaining: Math.max(0, m.lockUntil - now),
        remaining: r.deadline ? Math.max(0, r.deadline - now) : -1,
      });
  }
  private closeDraft(r: Draft) {
    this.drafts.delete(r.code);
    this.ctx.storage.kv.delete('draft:' + r.code);
    for (const { player } of r.members) {
      const ws = this.seats.get(player.id);
      this.seats.delete(player.id);
      ws?.serializeAttachment(null);
      ws?.close();
    }
    this.publish();
  }
  private cancelRTC(r: Draft) {
    if (!r.negotiating) return;
    for (const m of r.members) send(this.seats.get(m.player.id), { type: 'cancelRTC', id: r.negotiating.id });
    delete r.negotiating;
  }
  private drop(r: Draft, m: Member, leave: boolean) {
    this.cancelRTC(r);
    const ws = this.seats.get(m.player.id);
    ws?.serializeAttachment(null);
    this.seats.delete(m.player.id);
    if (leave) removeMember(r, m);
    else {
      m.awayUntil = Date.now() + holdMs;
      const pick = r.config.seats[m.slot]!;
      pick.away = true;
      if (pick.locked) {
        delete pick.locked;
        m.lockUntil = Date.now() + lockMs;
      }
    }
    if (r.members.length) this.roster(r);
    else this.closeDraft(r);
  }
  private transfer(ws: WebSocket, pass: GamePass) {
    const server = this.fleet.owner(pass.code);
    if (!server?.url) return reject(ws, '对战服务器暂时离线，请稍后再试或使用好友直连。');
    const generation = this.fleet.route(pass.code)?.generation;
    send(ws, { type: 'transfer', url: server.url, generation, ticket: this.leases.issue(pass, server.id, generation) });
    this.schedule();
  }
  private locate(id: number) {
    for (const r of this.drafts.values()) {
      const m = r.members.find((m) => m.player.id === id);
      if (!m) continue;
      if (!m.awayUntil || m.awayUntil > Date.now()) return r.code;
      this.drop(r, m, true);
    }
    for (const { beat } of this.fleet.active()) {
      const room = beat.rooms.find(r => r.status !== '已结束' && r.players.some(p=>p.id === id));
      if (room) return room.code;
    }
    return this.leases.occupied(id);
  }
  private async enter(ws: WebSocket, cmd: Hello) {
    const restoring = cmd.type === 'recover' || cmd.type === 'resume';
    const route = 'code' in cmd && typeof cmd.code === 'string' ? this.fleet.route(cmd.code) : undefined;
    // Only resume an existing seat under its original rules. A new page
    // may still surrender the old seat without simulating its battle.
    const expected = restoring && route && !(cmd.type === 'recover' && cmd.leave) ? route.rules : rules;
    if (cmd.rules !== expected || (cmd.type === 'join' && route && route.rules !== rules)) return reject(ws, '游戏版本已更新，请刷新网页后重新进入。');
    const id = typeof cmd.admission === 'string' && this.leases.consume(cmd.admission);
    const mode = cmd.type === 'queue' || cmd.type === 'create' ? cmd.options?.mode : 'code' in cmd ?
      this.drafts.get(cmd.code)?.config.mode ?? this.leases.pending(cmd.code)?.config.mode ??
      this.fleet.active().flatMap(s => s.beat.rooms).find(r => r.code === cmd.code)?.mode : undefined;
    const player = id && (await playerInfo(this.env.DB, id, mode));
    if (!player) return reject(ws, '请先注册并登录游戏账号。');
    if (cmd.type === 'recover') {
      if (typeof cmd.code !== 'string' || !/^[A-Z2-9]{8}$/.test(cmd.code) ||
          (cmd.leave !== undefined && typeof cmd.leave !== 'boolean') || this.locate(player.id) !== cmd.code)
        return reject(ws, '席位已过期');
      this.leases.revokePasses(player.id);
      if (!this.drafts.has(cmd.code))
        return this.transfer(ws, {
          type: 'recover', code: cmd.code, player, leave: !!cmd.leave, launch: this.leases.pending(cmd.code),
        });
    } else if (cmd.type !== 'resume') {
      const code = this.locate(player.id);
      if (code) {
        send(ws, { type: 'occupied', code });
        return ws.close(4000);
      }
      if (this.leases.transferring(player.id))
        return reject(ws, '正在连接对战服务器，请稍后重试。', cmd.type === 'queue' ? true : undefined);
    }
    const opted = cmd.rtcOptIn === true;
    let r: Draft | undefined;
    if (cmd.type === 'join' || cmd.type === 'resume' || cmd.type === 'recover') {
      if (typeof cmd.code !== 'string' || !/^[A-Z2-9]{8}$/.test(cmd.code))
        return reject(ws, '房间不存在或已关闭');
      r = this.drafts.get(cmd.code);
      if (!r) return cmd.type === 'recover' ? reject(ws, '席位已过期') : this.visit(ws, player, cmd);
      if (cmd.type === 'resume' || cmd.type === 'recover') {
        const m = r.members.find((m) => m.player.id === player.id);
        if (!m || (cmd.type === 'resume' && m.ticket !== cmd.ticket) ||
            (m.awayUntil && m.awayUntil <= Date.now())) return reject(ws, '席位已过期');
        this.cancelRTC(r);
        const old = this.seats.get(player.id);
        this.seats.delete(player.id);
        old?.serializeAttachment(null);
        old?.close(4001);
        if (cmd.type === 'recover' && cmd.leave) {
          this.drop(r, m, true);
          send(ws, { type: 'released', code: r.code });
          return ws.close(4000);
        }
        if (old || cmd.type === 'recover') m.ticket = crypto.randomUUID();
        m.rtc = opted;
        delete m.awayUntil;
        delete r.config.seats[m.slot]!.away;
      } else {
        if (r.negotiating) return reject(ws, '房间已开局');
        if (r.opponent && r.opponent !== player.id) return reject(ws, '房间不存在或已关闭');
        if ((r.quick || !this.fleet.choose()) && r.config.assisted && !opted)
          return reject(ws, '请先勾选「使用服务器辅助 RTC 直连」再加入此房间。');
        if (!r.config.seats.includes(null)) return reject(ws, '房间已满');
        if (competitiveQueue(r.quick,r.config) && !accepts(r,player.points,Date.now()))
          return reject(ws, '该房间正在搜索相近段位，建议使用竞技匹配。');
        addMember(r, player, opted);
      }
    } else {
      const o = cmd.options;
      if (!valid(o)) return reject(ws, '房间设置无效');
      const assisted = opted && o.mode !== 'spy' && (cmd.type === 'create' || !!o.casual);
      if (!assisted && !this.fleet.choose() && !this.fleet.upgrading())
        return reject(ws, '暂无可接收新对局的游戏服，请稍后重试或使用好友直连。');
      if (cmd.type === 'queue') {
        if (!power(cmd.p) || !allowsQueue(o.mode, !!o.casual)) return reject(ws, '匹配设置无效');
        r = pickRoom(this.drafts.values(), o, assisted, player);
      }
      if (!r) {
        if (this.drafts.size >= 200) return reject(ws, '房间已满');
        let key = code();
        while (
          this.drafts.has(key) ||
          this.leases.pending(key) ||
          this.fleet.owner(key)
        )
          key = code();
        r = draft(key, o, cmd.type === 'queue', assisted);
        if (cmd.type === 'create' && cmd.opponent !== undefined) {
          const target =
            o.mode === 'duel' &&
            validName(cmd.opponent) &&
            (await this.env.DB.prepare('SELECT id FROM players WHERE name=? AND disabled=0 AND id<>?')
              .bind(cmd.opponent, player.id)
              .first<{ id: number }>());
          if (!target) return reject(ws, '房间不存在或已关闭');
          r.opponent = target.id;
          r.config.opponent = cmd.opponent;
        }
        r.listed = cmd.type === 'create' && cmd.listed === true && !r.opponent;
      }
      addMember(r, player, opted, cmd.type === 'queue' ? cmd.p : undefined);
    }
    this.attach(ws, { type: 'seat', code: r.code, id: player.id });
    this.roster(r);
  }
  private visit(ws: WebSocket, player: CloudPlayer, cmd: Extract<Hello, { type: 'join' | 'resume' }>) {
    const code = cmd.code;
    const pending = this.leases.pending(code);
    if (
      cmd.type === 'resume' &&
      pending?.members.some((m) => m.player.id === player.id && m.ticket === cmd.ticket)
    )
      return this.transfer(ws, { type: 'start', player, code, launch: pending });
    const live = this.fleet.owner(code);
    if (!live) return reject(ws, '房间不存在或已关闭');
    if (cmd.type === 'join') this.transfer(ws, { type: 'join', player, code });
    else if (
      // Roster heartbeats can lag behind takeover. The game verifies account and seat ticket.
      typeof cmd.ticket === 'string' &&
      cmd.ticket.length <= 64 &&
      (cmd.since === undefined || (Number.isSafeInteger(cmd.since) && cmd.since >= 0))
    )
      this.transfer(ws, { type: 'resume', player, code, ticket: cmd.ticket, since: cmd.since });
    else return reject(ws, '席位已过期');
    ws.close();
  }
  private async start(r: Draft, allowRTC: boolean) {
    const id = crypto.randomUUID();
    const a = r.members.find((m) => m.slot === 0);
    const b = r.members.find((m) => m.slot === 1);
    if (r.config.mode === 'duel' && a && b)
      r.config.duelScore = await duelScore(this.env.DB, a.player.id, b.player.id);
    const plan = launch(r, id);
    if (allowRTC && r.members.length >= 2 && allowsRTC(r)) {
      r.negotiating = { id, expires: Date.now() + 12000, forwarded: [], ready: [] };
      this.save(r);
      for (const m of r.members)
        send(this.seats.get(m.player.id), {
          type: 'prepare',
          slot: m.slot,
          id,
          config: plan.config,
        });
    } else this.startHome(r, plan);
  }
  private startHome(r: Draft, plan: Launch) {
    console.info('lobby.transfer', { match: plan.matchId, expected: plan.members.length });
    const target = this.fleet.choose(true);
    if (!target && this.fleet.upgrading()) {
      // New pages can reach the lobby before the first compatible heartbeat.
      // Keep the locked draft and wake on its alarm rather than give it to old code.
      const now = Date.now();
      r.waitingForBuild ??= now + 90000;
      if (now < r.waitingForBuild) {
        r.deadline = now + 3000;
        this.broadcast(r, now);
        this.schedule();
        return;
      }
    }
    if (target) {
      // During a rolling home-server update, host partial non-duels through
      // its existing authoritative public-room path. Never downgrade to relay.
      if (competitiveQueue(plan.quick, plan.config) && plan.config.mode !== 'duel' &&
          plan.config.seats.includes(null) && !this.fleet.live(target.id)?.competitiveFill) {
        plan.config.queuedMatch = plan.matchId;
        plan.quick = false;
        plan.listed = true;
      }
      const live = this.fleet.live(target.id)!;
      this.leases.launch(r.code, plan, target.id, live.individualRating, live.managed?.active, live.rules);
    }
    for (const { player } of r.members) {
      const ws = this.seats.get(player.id);
      if (!ws) continue;
      if (target) this.transfer(ws, { type: 'start', code: r.code, player, launch: plan });
      else reject(ws, '暂无可接收新对局的游戏服，请稍后重试。');
    }
    this.closeDraft(r);
  }
  private fallback(r: Draft) {
    this.cancelRTC(r);
    this.startHome(r, launch(r, crypto.randomUUID()));
  }
  async alarm() {
    await this.ctx.blockConcurrencyWhile(async () => {
      this.alarmAt = Infinity;
      this.leases.cleanup();
      this.fleet.cleanup();
      if (Date.now() >= this.matchAt) this.match(Date.now());
      for (const r of this.drafts.values()) {
        const now = Date.now();
        if (r.negotiating) {
          if (now >= r.negotiating.expires) this.fallback(r);
          continue;
        }
        for (const m of [...r.members]) {
          if (
            (m.awayUntil && now >= m.awayUntil) ||
            (!r.config.seats[m.slot]?.locked && now >= m.lockUntil)
          ) {
            const ws = this.seats.get(m.player.id);
            if (ws) reject(ws, '60 秒内未锁定角色，已退出房间。');
            this.drop(r, m, true);
          }
        }
        if (r.members.length && r.deadline && now >= r.deadline) {
          // Alarms can wake an older draft after a deployment or race a socket close.
          const lost = r.members.filter(m => !m.awayUntil && this.seats.get(m.player.id)?.readyState !== 1);
          if (lost.length) {
            for (const m of lost) this.drop(r, m, false);
            continue;
          }
          countdown(r, now);
          if (r.deadline) await this.start(r, true);
          else this.roster(r);
        }
      }
      this.publish();
      this.schedule();
    });
  }
  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const now = Date.now();
    const limit = this.limits.get(ws) ?? { second: now, count: 0, chatAt: 0 };
    if (now - limit.second >= 1000) {
      limit.second = now;
      limit.count = 0;
    }
    this.limits.set(ws, limit);
    if (++limit.count > 40) return ws.close(4013);
    if (typeof data !== 'string') {
      if (isProbe(new Uint8Array(data)) && ws.deserializeAttachment()) return ws.send(data);
      return ws.close(4000);
    }
    if (data.length > 4096) return ws.close(4000);
    await this.ctx.blockConcurrencyWhile(async () => {
      try {
        if (ws.readyState !== 1) return;
        const cmd: Command = JSON.parse(data);
        const a: Attachment | null = ws.deserializeAttachment();
        if (!a) {
          if (cmd.type === 'presence' || cmd.type === 'alerts') {
            this.attach(ws, { type: cmd.type });
            if (cmd.type === 'presence') this.count();
            return send(ws, { type: 'publications', active: this.notices.active });
          }
          if (cmd.type === 'directory') {
            // Existing subscribers see the delta first, the newcomer sees a single snapshot.
            this.publish(true);
            this.attach(ws, { type: 'directory' });
            return send(ws, { type: 'directory', version: this.version, rooms: this.directory });
          }
          if (cmd.type === 'create' || cmd.type === 'join' || cmd.type === 'resume' || cmd.type === 'recover' || cmd.type === 'queue')
            return await this.enter(ws, cmd);
          return ws.close(4000);
        }
        if (cmd.type === 'ping' && Number.isFinite(cmd.stamp))
          return send(ws, { type: 'pong', stamp: cmd.stamp });
        if (a.type !== 'seat') return ws.close(4000);
        const r = this.drafts.get(a.code);
        const sender = r?.members.find((m) => m.player.id === a.id);
        if (!r || !sender || this.seats.get(a.id) !== ws) return ws.close(4000);
        if (cmd.type === 'leave') {
          this.drop(r, sender, true);
          return ws.close();
        }
        if (cmd.type === 'chat') {
          const text = chatText(cmd.text);
          if (!text || cmd.secret || now - limit.chatAt < 800) return;
          limit.chatAt = now;
          for (const m of r.members)
            send(this.seats.get(m.player.id), {
              type: 'chat',
              slot: sender.slot,
              text,
              secret: false,
            });
          return;
        }
        if (r.negotiating) {
          if (cmd.type !== 'rtc') return;
          const result = await signal(r, sender, cmd, this.env.DB, (m, notice) =>
            send(this.seats.get(m.player.id), notice),
          );
          if (result === 'cancel') this.fallback(r);
          if (result === 'commit') this.closeDraft(r);
          if (result === 'save') this.save(r);
          return;
        }
        const pick = r.config.seats[sender.slot]!;
        if (pick.locked || now >= sender.lockUntil) return;
        if (cmd.type === 'pick' && power(cmd.p)) {
          if (towerConflict(r.config, sender.slot, cmd.p)) return send(ws, { type: 'taken', message: shooterWarning });
          if (r.config.seats.some((s) => s?.p === cmd.p))
            return send(ws, { type: 'taken', message: '该能力已被选择，请另选一个。' });
          delete sender.reselect;
          pick.p = cmd.p;
          pick.look = sender.player.look;
        } else if (cmd.type === 'lock' && pick.p !== null) {
          sender.player.loadouts = await loadouts(this.env.DB, sender.player.id);
          pick.look = withSelection(sender.player.look, sender.player.loadouts[pick.p], Date.now());
          pick.locked = true;
        } else if (cmd.type === 'swap') {
          if (swap(r, sender) === false) return send(ws, { type: 'taken', message: shooterWarning });
        } else return;
        this.roster(r, false);
      } catch {
        reject(ws, '请求无效，请稍后重试。');
      }
    });
  }
  webSocketClose(ws: WebSocket) {
    if (this.presence.delete(ws)) this.count();
    this.passive.delete(ws);
    this.browsers.delete(ws);
    const a: Attachment | null = ws.deserializeAttachment();
    if (a?.type !== 'seat' || this.seats.get(a.id) !== ws) return;
    const r = this.drafts.get(a.code);
    const member = r?.members.find((m) => m.player.id === a.id);
    if (r && member) this.drop(r, member, false);
  }
  webSocketError(ws: WebSocket) {
    this.webSocketClose(ws);
  }
}
