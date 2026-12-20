import { randomBytes, randomInt } from 'node:crypto';
import type { Server } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { freightSide } from '../../shared/freight.ts';
import { Battle, shoppingSeconds } from '../../shared/battle.ts';
import { POWERS, LEVELS, CAST } from '../../shared/powers.ts';
import { arenas } from '../../shared/maps.ts';
import { encodeWorld } from '../../shared/snapshot.ts';
import {
  capacity,
  chatText,
  FrameEncoder,
  holdMs,
  path,
  unpackInput,
  type Frame,
  type Command,
  type Notice,
  type Options,
  type Config,
  type Input,
} from '../../shared/protocol';

const power = (p: number) => Number.isInteger(p) && p >= 0 && p < POWERS.length;
function valid(o: Options) {
  return (
    o &&
    ['solo', 'bomb', 'tower', 'spy', 'freight'].includes(o.mode) &&
    (o.firstSide === undefined || [0, 1, 2].includes(o.firstSide)) &&
    Number.isInteger(o.level) &&
    !!LEVELS[o.level] &&
    Number.isInteger(o.map) &&
    !!arenas[o.map] &&
    (!arenas[o.map].freightOnly || o.mode === 'freight') &&
    (o.mode === 'spy' ? [5, 6, 7, 8, 9, 10] : o.mode === 'freight' ? [5] : [3, 5]).includes(o.size)
  );
}
function code() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 8 }, () => letters[randomInt(32)]).join('');
}
function send(ws: WebSocket | undefined, msg: Notice) {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}
interface Seat {
  playerId?: number;
  slot: number;
  ws?: WebSocket;
  ticket: string;
  expires: number;
  minimum: number;
  encoder: FrameEncoder;
  input?: Input;
  stamp: number;
  chatAt: number;
  resyncAt: number;
}

export class Room {
  readonly config: Config;
  readonly members = new Map<number, Seat>();
  game?: Battle;
  deadline = 0;
  clock = 0;
  tick = 0;
  next = 0;
  finished = 0;
  constructor(
    readonly code: string,
    o: Options,
    readonly quick: boolean,
  ) {
    const { mode, size, map, level } = o;
    this.config = { mode, size, map, level, online: true, minimum: 2, seats: Array(capacity(o)).fill(null) };
    if (mode === 'freight') this.config.firstSide = quick ? randomInt(3) : o.firstSide ?? 0;
  }
  join(ws: WebSocket, minimum = 2, p?: number) {
    const slot = this.config.seats.indexOf(null);
    if (slot < 0 || this.game) throw Error('房间已满或已开局');
    const seat: Seat = {
      ws,
      slot,
      minimum,
      expires: 0,
      encoder: new FrameEncoder(),
      ticket: randomBytes(24).toString('hex'),
      stamp: 0,
      chatAt: -Infinity,
      resyncAt: -Infinity,
    };
    this.members.set(slot, seat);
    this.config.seats[slot] = { p: p != null && !this.taken(p) ? p : null };
    this.roster();
    return seat;
  }
  taken(p: number) {
    return this.config.seats.some((s) => s?.p === p);
  }
  roster() {
    const now = performance.now(),
      seats = [...this.members.values()];
    this.config.minimum = Math.max(2, ...seats.map((s) => s.minimum));
    if (this.quick && seats.length >= this.config.minimum && seats.every((s) => s.ws))
      this.deadline ||= now + 15000;
    else this.deadline = 0;
    for (const s of seats)
      send(s.ws, {
        type: 'roster',
        slot: s.slot,
        code: this.code,
        ticket: s.ticket,
        config: this.config,
        remaining: this.deadline ? Math.max(0, this.deadline - now) : -1,
      });
  }
  launch() {
    if (this.game || this.members.size < this.config.minimum) return;
    const free = POWERS.map((_, i) => i).filter((i) => !this.taken(i));
    for (const seat of this.members.values()) {
      const s = this.config.seats[seat.slot]!;
      if (!seat.ws || (!this.quick && s.p === null)) return;
      if (s.p === null) s.p = free.splice(randomInt(free.length), 1)[0];
    }
    this.game = new Battle(this.config.seats[0]!.p!, this.config.level, () => {}, CAST, this.config);
    this.clock = this.game.teamGame ? shoppingSeconds : 3;
    this.next = performance.now();
    for (const seat of this.members.values()) this.begin(seat);
  }
  begin(s: Seat) {
    send(s.ws, { type: 'begin', config: this.config, slot: s.slot, openingCarrier: this.game?.bomb?.owner });
    s.encoder.reset();
    this.snapshot(s);
  }
  resume(ws: WebSocket, ticket: string, playerId?: number) {
    const s = [...this.members.values()].find((s) => s.ticket === ticket && s.playerId === playerId);
    if (!s || (!s.ws && s.expires <= performance.now())) throw Error('席位已过期');
    const old = s.ws;
    s.ws = ws;
    old?.close(4001);
    delete this.config.seats[s.slot]!.away;
    s.input = undefined;
    if (this.game) {
      this.game.fighters[s.slot].human = true;
      this.begin(s);
    } else this.roster();
    return s;
  }
  drop(s: Seat, leave: boolean) {
    s.ws = undefined;
    s.input = undefined;
    s.expires = performance.now() + (leave ? 0 : holdMs);
    if (this.game) this.game.fighters[s.slot].human = false;
    this.config.seats[s.slot]!.away = true;
    if (leave) this.remove(s);
    else if (!this.game) this.roster();
  }
  remove(s: Seat) {
    this.members.delete(s.slot);
    if (this.game) return;
    this.config.seats[s.slot] = null;
    if (s.slot === 0 && this.members.size) {
      // Promote a connected player before publishing a new roster.
      const other = [...this.members.values()].find((x) => x.ws) ?? this.members.values().next().value!;
      this.move(other, 0);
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
    if (!this.game || this.finished) return;
    // Merge one-shot actions arriving before the next simulation step.
    if (s.input && now - s.stamp < 350) {
      input.keys = [...new Set([...s.input.keys, ...input.keys])];
      input.casts = { ...s.input.casts, ...input.casts };
    }
    s.input = input;
    s.stamp = now;
  }
  command(s: Seat, m: Command, now: number) {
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
    if (this.game) {
      if (m.type === 'resync' && now - s.resyncAt > 500) {
        s.resyncAt = now;
        s.encoder.reset();
        this.snapshot(s);
      }
      return;
    }
    if (m.type === 'launch' && !this.quick && s.slot === 0) this.launch();
    if (m.type === 'pick' && power(m.p)) {
      if (this.taken(m.p)) return send(s.ws, { type: 'taken', message: '该能力已被选择，请另选一个。' });
      this.config.seats[s.slot]!.p = m.p;
      this.roster();
    }
    if (m.type === 'swap' && !this.quick && s.slot !== 0 && this.config.mode === 'freight') {
      const current = freightSide(s.slot, this.config.firstSide);
      for (const team of [(current + 1) % 3, (current + 2) % 3]) {
        const dest = this.config.seats.findIndex((v, i) => !v && freightSide(i, this.config.firstSide) === team);
        if (dest < 0) continue;
        this.move(s, dest);
        this.roster();
        return;
      }
    }
    if (m.type === 'swap' && !this.quick && s.slot !== 0 && ['tower', 'bomb'].includes(this.config.mode)) {
      const dest = this.config.seats.findIndex((v, i) => !v && i % 2 !== s.slot % 2);
      if (dest >= 0) {
        this.move(s, dest);
        this.roster();
      }
    }
  }
  snapshot(s: Seat, shared?: Frame, cache?: Map<Frame | null, Uint8Array>) {
    const ws = s.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (ws.bufferedAmount > 512000) return ws.terminate();
    if (ws.bufferedAmount > 16384 && !this.game!.rank) return;
    const frame = shared ?? JSON.parse(encodeWorld(this.game!, this.clock, s.slot));
    ws.send(s.encoder.encode(frame, this.tick, cache));
  }
  advance(now: number) {
    for (const s of this.members.values()) if (!s.ws && s.expires <= now) this.remove(s);
    if (!this.members.size || (this.finished && now - this.finished > 30000)) return false;
    if (!this.game && this.deadline && this.deadline <= now) this.launch();
    const game = this.game;
    if (!game || this.finished) return true;
    if (![...this.members.values()].some((s) => s.ws)) {
      this.next = now;
      return true;
    }
    // Bound catch-up after event-loop stalls. Only send the latest display state.
    const dt = 1 / 60;
    this.next = Math.max(this.next, now - 5 * 1000 * dt);
    let publish = false;
    while (this.next <= now && !game.rank) {
      const inputs: Record<number, Input> = {};
      for (const s of this.members.values()) {
        if (!s.input || now - s.stamp >= 350) continue;
        inputs[s.slot] = s.input;
        s.input = { ...s.input, keys: [], casts: {} };
      }
      if (this.clock > 0)
        this.clock = game.teamGame
          ? game.shoppingStep(this.clock, dt, inputs[0] ?? {}, inputs)
          : Math.max(0, this.clock - dt);
      else {
        const round = game.round;
        game.step(dt, inputs[0] ?? {}, inputs);
        if (game.mode === 'bomb' && round !== game.round) this.clock = shoppingSeconds;
      }
      this.next += 1000 * dt;
      publish = ++this.tick % 4 === 0 || publish;
    }
    if (game.rank) this.finished = now;
    if (publish || game.rank) {
      const common = game.mode === 'spy' ? undefined : JSON.parse(encodeWorld(game, this.clock, undefined));
      const cache = common ? new Map<Frame | null, Uint8Array>() : undefined;
      for (const s of this.members.values()) this.snapshot(s, common, cache);
    }
    return true;
  }
}

export function listenRooms(server: Server, origins: Set<string>, consume: (token: string) => number | undefined) {
  const rooms = new Map<string, Room>(),
    presence = new Set<WebSocket>();
  const hub = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    if (req.url !== path || !origins.has(req.headers.origin ?? '') || hub.clients.size >= 360)
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, (ws) => hub.emit('connection', ws));
  });
  function broadcast() {
    for (const ws of presence) send(ws, { type: 'count', count: presence.size });
  }
  const loop = setInterval(() => {
    const now = performance.now();
    for (const [key, r] of rooms) {
      try {
        if (r.advance(now)) continue;
      } catch (e) {
        console.error('Room simulation failed', e);
      }
      rooms.delete(key);
      for (const seat of r.members.values()) seat.ws?.close(4004);
    }
  }, 10);
  hub.on('connection', (ws) => {
    let room: Room | undefined,
      seat: Seat | undefined,
      last = performance.now(),
      count = 0,
      alive = true;
    const timer = setTimeout(() => ws.terminate(), 8000);
    const heartbeat = setInterval(() => {
      if (!alive) return ws.terminate();
      alive = false;
      ws.ping();
    }, 15000);
    ws.on('pong', () => {
      alive = true;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => {
      clearInterval(heartbeat);
      clearTimeout(timer);
      if (presence.delete(ws)) broadcast();
      if (seat?.ws === ws) room?.drop(seat, false);
    });
    ws.on('message', (raw, binary) => {
      try {
        if (ws.readyState !== WebSocket.OPEN) return;
        const now = performance.now();
        if (now - last >= 1000) {
          last = now;
          count = 0;
        }
        if (++count > 100 || presence.has(ws)) return ws.close(4013);
        if (binary) {
          if (!seat || seat.ws !== ws || !Buffer.isBuffer(raw)) return ws.close(4000);
          return room!.control(seat, unpackInput(raw), now);
        }
        const m: Command = JSON.parse(raw.toString());
        if (seat && room) {
          if (seat.ws !== ws) return;
          if (m.type === 'leave') {
            room.drop(seat, true);
            ws.close();
            return;
          }
          return room.command(seat, m, now);
        }
        clearTimeout(timer);
        if (m.type === 'presence') {
          presence.add(ws);
          broadcast();
          return;
        }
        const playerId = 'admission' in m && typeof m.admission === 'string' && consume(m.admission);
        if (!playerId) {
          send(ws, { type: 'error', message: '请先注册并登录游戏账号。' });
          return ws.close(4000);
        }
        if (m.type === 'join' || m.type === 'resume') {
          room = rooms.get(m.code);
          if (!room || (room.quick && m.type === 'join')) throw Error('房间不存在或已关闭');
          seat = m.type === 'resume' ? room.resume(ws, m.ticket, playerId) : room.join(ws);
          seat.playerId = playerId;
          return;
        }
        if ((m.type !== 'create' && m.type !== 'queue') || !valid(m.options)) return ws.close(4000);
        const o = m.options;
        if (m.type === 'queue') {
          if (!power(m.p) || !Number.isInteger(m.minimum) || m.minimum < 2 || m.minimum > capacity(o))
            return ws.close(4000);
          room = [...rooms.values()].find(
            (r) =>
              r.quick &&
              !r.game &&
              r.config.mode === o.mode &&
              capacity(r.config) === capacity(o) &&
              r.members.size < capacity(o) &&
              ![...r.members.values()].some((s) => !s.ws),
          );
        }
        if (!room) {
          if (rooms.size >= 200) throw Error('房间已满');
          let key = code();
          while (rooms.has(key)) key = code();
          room = new Room(key, o, m.type === 'queue');
          rooms.set(key, room);
        }
        seat = m.type === 'queue' ? room.join(ws, m.minimum, m.p) : room.join(ws);
        seat.playerId = playerId;
      } catch (e) {
        const message =
          e instanceof Error &&
          ['房间已满', '房间不存在或已关闭', '席位已过期', '房间已满或已开局'].includes(e.message)
            ? e.message
            : '请求无效';
        send(ws, { type: 'error', message });
        ws.close(4000);
      }
    });
  });
  return () => {
    clearInterval(loop);
    for (const ws of hub.clients) ws.terminate();
    hub.close();
  };
}
