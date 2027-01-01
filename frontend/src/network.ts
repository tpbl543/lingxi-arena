import { validBuild } from '../../shared/releases';
import { observeLink, transmit } from './debug';
import { tiers } from '../../shared/career';
import { controlPacket, type GamePacket } from '../../shared/game-route';
import { gameRTC } from './network/game-rtc';
import { pref } from './preferences';
import { InputStream } from './network/input';
import { Playback } from './network/playback';
import { clientRules as rules } from '../../shared/simulation/version';
import {
  assemblyMs,
  holdMs,
  probeByte,
  isProbe,
  numberedInput,
  type Input,
  type Frame,
  type Notice,
  type Command,
  type Hello,
} from '../../shared/protocol';
import { routes } from '../../shared/routes';
import { endpoints, storageScope } from './config';

type Ticket = { code: string; ticket: string; expires: number; quick: boolean; rtcOptIn: boolean };
// Auto-resume is local to this tab and account. A different tab requires explicit confirmation.
let accountId: number | undefined;
export let heldRoom = '';
export function selectRoomAccount(id?:number, code?:string) {
  accountId=id;
  rememberRoom(code);
}
export function rememberRoom(code='') {
  heldRoom = /^[A-Z2-9]{8}$/.test(code) ? code : '';
  const button=document.getElementById('returnGame');
  if(button) button.hidden=!heldRoom && !readReturn();
}
const ticketKey = () => 'lx.room.' + storageScope.rooms + '.' + accountId;
export function readReturn(): Ticket | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(ticketKey()) || 'null');
    if (accountId && saved && /^[A-Z2-9]{8}$/.test(saved.code) && saved.expires > Date.now() && typeof saved.ticket === 'string') return saved;
  } catch {}
  return null;
}
export interface Events {
  admission: () => Promise<string>;
  notice: (message: Notice) => void;
  world: (frame: Frame) => void;
  status: (retrying: boolean) => void;
  error: (message: string) => void;
}
export class Session {
  readonly rtcOptIn: boolean;
  private ws?: WebSocket;
  private direct?: ReturnType<typeof gameRTC>;
  private admitted = false;
  private timer?: number;
  private retry?: number;
  private ticket?: Ticket;
  private deadline = 0;
  private stream = new InputStream();
  private serial = 0;
  private lastSeen = 0;
  private probe = 0;
  private nonce = 0;
  private battling = false;
  private due = 0;
  private sent = 0;
  private received = 0;
  private pingAt = 0;
  private rtt?: number;
  private jitter = 0;
  private probes: boolean[] = [];
  averagePing?: number;
  constructor(
    private events: Events,
    allowRTC = false,
  ) {
    this.rtcOptIn = allowRTC && typeof RTCPeerConnection === 'function';
  }
  get open() {
    return this.admitted && this.ws?.readyState === WebSocket.OPEN;
  }
  connect(hello: Hello, repeat = false) {
    if (!endpoints.rooms) return this.events.error('请通过网页进入服务器房间，或选择好友直连。');
    if (hello.type === 'resume') this.ticket = readReturn() ?? this.ticket;
    this.openLink(hello, undefined, repeat ? 2 : 0);
  }
  private openLink(hello: Hello, transfer?: {url:string;ticket:string}, retries = 0) {
    const ws = (this.ws = new WebSocket(transfer?.url ?? endpoints.rooms));
    observeLink(ws, 'ws');
    ws.binaryType = 'arraybuffer';
    const attempt = !!transfer && typeof RTCPeerConnection === 'function' && pref('serverRTC', '1') !== '0';
    // Relay clients only restore their own state. No peer can upload a world
    // for other browsers to hydrate. A cold join still starts from the seed.
    const cacheKey = ticketKey() + '.point';
    let local: Uint8Array | undefined;
    if (hello.type === 'resume') {
      try {
        const saved = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
        if (saved?.ticket === hello.ticket && saved.rules === rules && saved.body.length < 200000) {
          local = Uint8Array.from(atob(saved.body), (c) => c.charCodeAt(0));
          hello = { ...hello, since: saved.tick };
        }
      } catch {
        /* A missing cache simply triggers a cold start. */
      }
    }
    const playback = new Playback(
      true,
      () => this.ws === ws,
      (frame) => this.events.world(frame),
      (m) => this.send(m),
      () => ws.close(4002),
      {
        local,
        put: (tick, data) => {
          if (data.length > 120000 || !this.ticket) return;
          try {
            let raw = '';
            for (let i = 0; i < data.length; i += 8192)
              raw += String.fromCharCode(...data.subarray(i, i + 8192));
            sessionStorage.setItem(
              cacheKey,
              JSON.stringify({ ticket: this.ticket.ticket, rules, tick, body: btoa(raw) }),
            );
          } catch {
            /* Storage is optional. */
          }
        },
      },
    );
    this.serial = 0;
    this.stream = new InputStream();
    this.probe = this.due = 0;
    this.lastSeen = performance.now();
    // 申请入场票和连接并行。确认席位之前，禁止心跳和战斗输入抢先成为首包。
    this.admitted = false;
    const admission = transfer ? transfer.ticket : this.events.admission().catch((e: unknown) => (e instanceof Error ? e : null));
    ws.onopen = async () => {
      const token = await admission;
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      if (token instanceof Error) return this.events.error(token.message);
      if (!token) return this.events.error('无法验证游戏账号，请重新登录或稍后再试。');
      const message = transfer
        ? { type: 'enter', ticket: token, serverRTC: attempt || undefined }
        : { ...hello, rules, admission: token, rtcOptIn: this.rtcOptIn };
      transmit(ws, 'ws', JSON.stringify(message));
    };
    let assemblyUntil = 0;
    const deliver = (data: GamePacket) => {
      if (this.ws !== ws) return;
      this.lastSeen = performance.now();
      if (typeof data !== 'string') {
        const packet = data;
        if (isProbe(packet)) {
          if (!this.probe || packet[0] !== this.nonce) return;
          const ms = Math.round(performance.now() - this.probe);
          if (this.rtt != null) this.jitter = this.jitter * 0.75 + Math.abs(ms - this.rtt) * 0.25;
          this.rtt = ms;
          this.averagePing = this.averagePing == null ? ms : this.averagePing * 0.8 + ms * 0.2;
          this.pingAt = performance.now();
          this.record(true);
          return;
        }
        this.received += data.byteLength;
        return playback.push(packet);
      }
      let m: Notice;
      try {
        m = JSON.parse(data);
        if (
          !m ||
          typeof m.type !== 'string' ||
          ((m.type==='occupied' || m.type==='released') && !/^[A-Z2-9]{8}$/.test(m.code)) ||
          (m.type === 'roster' && m.search !== undefined && (!m.search || !Number.isInteger(m.search.tier) ||
            !tiers[m.search.tier] || !Number.isFinite(m.search.elapsed) || m.search.elapsed < 0 ||
            (m.search.fillIn !== undefined && (!Number.isFinite(m.search.fillIn) || m.search.fillIn < 0)))) ||
          (m.type === 'assembly' && (!transfer || !Number.isFinite(m.remaining) || m.remaining < 0 ||
            m.remaining > assemblyMs || !Array.isArray(m.players) || !m.players.length ||
            m.players.length > 32 || m.players.some(p => !p || typeof p.name !== 'string' ||
              !Number.isInteger(p.p) || typeof p.online !== 'boolean'))) ||
          ((m.type === 'assembly' || m.type === 'roster' || m.type === 'begin') &&
            (!/^[A-Z2-9]{8}$/.test(m.code) || typeof m.ticket !== 'string' || typeof m.quick !== 'boolean'))
        )
          throw Error();
      } catch {
        return this.events.error('服务器响应异常，请检查高级设置中的地址。');
      }
      if (m.type === 'begin' && m.config.queuedMatch && m.config.queuedMatch === m.config.resultId)
        m.quick = true;
      if (m.type === 'transfer') {
        // The home server only receives the one-time pass. Reconnect via the lobby.
        const url = typeof m.url === 'string' && URL.canParse(m.url) ? new URL(m.url) : null;
        const local = url && ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
        if (transfer || !url || (url.protocol !== 'wss:' && !(local && url.protocol === 'ws:' && location.protocol === 'http:')) ||
            (m.generation !== undefined && !validBuild(m.generation)) || url.pathname !== routes.rooms || url.username || url.password || url.search || url.hash ||
            typeof m.ticket !== 'string' || !/^[0-9a-f-]{36}$/.test(m.ticket))
          return this.events.error('无法连接对战服务器，请稍后重试。');
        clearInterval(this.timer);
        ws.close();
        if (m.generation) url.searchParams.set('build', m.generation);
        this.openLink(hello, { url: url.href, ticket: m.ticket });
        return;
      }
      if (m.type === 'error') {
        // The lobby can still see the last game's seat until the next heartbeat.
        // Retry only a rejected requeue, never a transfer, draft or ambiguous disconnect.
        if (m.retryQueue === true && retries > 0 && hello.type === 'queue' && !transfer && !this.admitted) {
          this.close();
          this.retry = window.setTimeout(() => this.openLink(hello, undefined, retries - 1), retries === 2 ? 1200 : 1800);
          return;
        }
        return this.events.error(m.message);
      }
      if (m.type === 'liveChoices' || m.type === 'assembly' || m.type === 'begin' || m.type === 'roster') {
        this.admitted = true;
        this.deadline = 0;
        assemblyUntil = m.type === 'assembly' ? performance.now() + m.remaining + 5000 : 0;
        this.battling = m.type === 'begin';
        if (this.battling) this.stream = new InputStream();
        if (m.type !== 'liveChoices' && !(m.type === 'begin' && m.spectator)) {
          this.ticket = { code: m.code, ticket: m.ticket, expires: 0, quick: m.quick, rtcOptIn: this.rtcOptIn };
          this.save();
          this.events.status(false);
        }
      }
      this.events.notice(m);
    };
    ws.onmessage = ({ data }) => {
      if (this.ws !== ws) return;
      const packet = typeof data === 'string' ? data : new Uint8Array(data);
      if (attempt && !this.direct && controlPacket(packet)) this.direct = gameRTC(ws, deliver);
      if (this.direct) this.direct.receive(packet, false);
      else deliver(packet);
    };
    ws.onclose = (e) => {
      if (ws === this.ws) this.disconnected(e.code);
    };
    this.timer = window.setInterval(() => {
      const now = performance.now();
      // Confirmed seats use normal probes while waiting. A missing begin still has a hard deadline.
      if ((assemblyUntil && now > assemblyUntil) || now - this.lastSeen > (this.admitted ? 12000 : 18000)) {
        ws.close();
        this.disconnected(0);
        return;
      }
      if (!this.open) return;
      if (!this.deadline) this.save();
      if (this.probe && now - this.probe >= 3000) {
        this.record(false);
        this.due = 0;
      }
      if (!this.probe && now >= this.due && ws.bufferedAmount < 8192) {
        this.probe = now;
        this.nonce = probeByte(this.nonce + 1);
        this.write(Uint8Array.of(this.nonce));
        this.due =
          now + (this.probes.at(-1) === false || (this.rtt ?? 0) > 600 ? 1000 : this.battling ? 3000 : 5000);
      }
    }, 1000);
  }
  private record(ok: boolean) {
    this.probes.push(ok);
    if (this.probes.length > 30) this.probes.shift();
    this.probe = 0;
  }
  private save() {
    if (!this.ticket) return;
    this.ticket.expires = Date.now() + holdMs;
    try {
      sessionStorage.setItem(ticketKey(), JSON.stringify(this.ticket));
    } catch {}
  }
  private disconnected(code: number) {
    clearInterval(this.timer);
    this.direct?.dispose();
    this.direct = undefined;
    this.ws = undefined;
    const t = this.ticket;
    if (!t || code === 4001 || code === 4000 || code === 4004 || Date.now() > t.expires)
      return this.events.error(
        code === 4001 ? '该席位已在其他页面恢复。' : '连接已关闭，请检查网络后重新进房。',
      );
    this.admitted = false;
    this.deadline = t.expires;
    this.events.status(true);
    this.retry = window.setTimeout(
      () => this.connect({ type: 'resume', ticket: t.ticket, code: t.code }),
      800 + Math.random() * 500,
    );
  }
  retryNow(){
    if (!this.deadline || !this.ticket || this.ws) return;
    clearTimeout(this.retry);
    this.connect({type:'resume',code:this.ticket.code,ticket:this.ticket.ticket});
  }
  private write(data: string | Uint8Array<ArrayBuffer>) {
    if (this.direct) this.direct.send(data);
    else transmit(this.ws!, 'ws', data);
  }
  send(m: Command) {
    if (this.open) this.write(JSON.stringify(m));
  }
  input(input: Input, now: number, facing = false) {
    if (!this.open) return;
    const ws = this.ws!;
    const queued = (this.direct?.checkBacklog() ?? 0) + ws.bufferedAmount;
    if (queued > 65536) {
      ws.close();
      return;
    }
    const bytes = this.stream.next(input, now, queued, facing);
    if (!bytes) return;
    const packet = numberedInput(bytes, ++this.serial);
    this.sent += packet.length;
    this.write(packet);
  }
  ping(now: number) {
    return now - this.pingAt < 8500 ? this.rtt : null;
  }
  debug() {
    return (
      (this.direct?.active ? '游戏服 RTC' : 'WebSocket') + ' · 抖动 ' +
      Math.round(this.jitter) +
      ' ms\n最近 ' +
      this.probes.length +
      ' 次探测超时 ' +
      this.probes.filter((ok) => !ok).length +
      ' 次\n战斗收 / 发 ' +
      Math.round(this.received / 1024) +
      ' / ' +
      Math.round(this.sent / 1024) +
      ' KiB'
    );
  }
  close(leave = true) {
    clearInterval(this.timer);
    clearTimeout(this.retry);
    // Flush unconfirmed operations and explicit leave over the durable link.
    this.direct?.fallback();
    this.direct = undefined;
    if (leave) {
      this.send({ type: 'leave' });
      try {
        sessionStorage.removeItem(ticketKey());
      } catch {}
    } else if (!this.deadline) this.save();
    const ws = this.ws;
    this.ws = undefined;
    ws?.close();
  }
}
