import { observeLink, transmit } from '../debug';
import {Playback} from '../network/playback';
import { ArenaRoom, valid, type Seat, type RoomLink } from '../../../shared/room';
import {
  numberedInput,readInput,
  type Command,
  type Input,
  type Notice,
  type Options,
} from '../../../shared/protocol';
import { describe, parseSignal } from './signaling';
import type { Events } from '../network';
import { InputStream } from '../network/input';

// The host renders its own simulation directly. Only guests need serialized frames.
class Host extends ArenaRoom {
  silent = false;
  protected override minimumPlayers = 2;
  protected override resetResult() { super.resetResult(); this.silent = false; }
  protected override prepareLaunch() {
    if (this.members.size < 2) return;
    return super.prepareLaunch();
  }
  override roster() { if (!this.silent) super.roster(); }

}
export class DirectSession {
  host?: Host;
  automatic = false;
  private peers = new Set<RTCPeerConnection>();
  private channel?: RTCDataChannel;
  private pending?: { peer: RTCPeerConnection; id: string };
  private timer?: number;
  private draftTimer?: number;
  private probe?: number;
  private latency: number | null = null;
  private serial=0;
  private stream = new InputStream(true);
  private closed = false;
  dismiss = () => {};
  leaveGuest() {
    this.events.error('已取消直连。');
  }
  progress = (text: string) => {
    void text;
  };
  constructor(private events: Events, private ice: RTCConfiguration) {}
  private plan?: import('./handoff').Negotiation['plan'];
  adopt(negotiation: import('./handoff').Negotiation) {
    const links=negotiation.take();
    const plan=this.plan=negotiation.plan;
    this.automatic=true;
    if (!plan.slot) this.create(plan.config);
    if (plan.slot) this.timer=window.setTimeout(()=>{
      if (!this.closed) this.events.error('房主未能开战，请重新进入房间。');
    },10000);
    for (const [slot,{peer,channel,early}] of links) {
      this.peers.add(peer);
      peer.onconnectionstatechange=()=>{ if (peer.connectionState==='failed') this.drop(peer); };
      this.attach(peer,channel!,undefined,slot);
      for (const e of early) channel!.onmessage?.(e);
    }
    if (this.host) {
      Object.assign(this.host.config,plan.config,{directId:plan.id});
      this.host.launch();
      this.host.silent=false;
    }
  }
  create(o: Options) {
    this.host = new Host('DIRECT', o, false);
    this.host.silent=this.automatic;
    this.draftTimer = window.setInterval(() => {
      if (this.host && !this.host.started) this.host.advance(performance.now());
    },100);
    this.host.config.directId = crypto.randomUUID();
    this.host.join({
      readyState: 1,
      bufferedAmount: 0,
      send: (data) => {
        if (typeof data !== 'string') return;
        const m: Notice = JSON.parse(data);
        if (m.type === 'error') this.events.error(m.message);
        else this.events.notice(m);
      },
      close: () => {},
      terminate: () => {},
    });
  }
  private peer() {
    const pc = new RTCPeerConnection(this.ice);
    this.peers.add(pc);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed') this.drop(pc);
    };
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      if (pc.connectionState !== 'connected') {
        this.drop(pc);
        this.progress('邀请已过期，请重新生成。');
      }
    }, 300000);
    return pc;
  }
  private drop(pc: RTCPeerConnection) {
    if (!this.peers.delete(pc)) return;
    pc.close();
    if (this.pending?.peer === pc) {
      this.pending = undefined;
      if (!this.closed) this.progress('未能建立直连，请重新邀请或切换网络。');
    }
    if (!this.host && !this.closed) this.events.error('与房主的直连已中断，请联系房主重新邀请。');
  }
  cancelPending() {
    if (this.pending) this.drop(this.pending.peer);
    this.pending = undefined;
  }
  async invite(restore?: number) {
    const host = this.host!;
    this.cancelPending();
    if (host.game && restore == null) throw Error('暂时没有需要返房的好友。');
    if (!host.game && !host.config.seats.includes(null)) throw Error('房间已满。');
    const seat = restore == null ? undefined : host.members.get(restore);
    if (restore != null && (!seat || seat.ws)) throw Error('该位置无法返房。');
    const id = crypto.randomUUID(),
      peer = this.peer();
    this.pending = { peer, id };
    this.attach(peer, peer.createDataChannel('arena'), seat);
    return describe(peer, id);
  }
  async accept(raw: string) {
    const { id, sdp, type } = parseSignal(raw, 'answer');
    const p = this.pending;
    if (!p || p.id !== id) throw Error('回执与当前邀请不匹配，请核对后重试。');
    await p.peer.setRemoteDescription({ type, sdp });
  }
  async join(raw: string) {
    const { id, type, sdp } = parseSignal(raw, 'offer');
    const peer = this.peer();
    peer.ondatachannel = (e) => this.attach(peer, e.channel);
    await peer.setRemoteDescription({ type, sdp });
    return describe(peer, id);
  }
  private attach(peer: RTCPeerConnection, ch: RTCDataChannel, restore?: Seat, assigned?:number) {
    const h = this.host;
    let seat: Seat | undefined;
    let serial=0;
    const playback=new Playback(false,()=>!this.closed&&this.peers.has(peer),frame=>this.events.world(frame),
      m=>this.send(m),()=>ch.close());
    const link: RoomLink = {
      get readyState() {
        return ch.readyState === 'open' ? 1 : 3;
      },
      get bufferedAmount() {
        return ch.bufferedAmount;
      },
      send(data) {
        try {
          transmit(ch, 'peerRTC', data);
        } catch {
          ch.close();
        }
      },
      close: () => ch.close(),
      terminate: () => ch.close(),
    };
    observeLink(ch, 'peerRTC');
    ch.binaryType = 'arraybuffer';
    const opened = () => {
      if (this.closed || !this.peers.has(peer)) return ch.close();
      if (!this.automatic) clearTimeout(this.timer);
      if (h) {
        if (assigned===undefined && peer !== this.pending?.peer) return ch.close();
        this.pending = undefined;
        try {
          seat = restore ? h.resume(link, restore.ticket) : h.join(link);
          if (assigned!==undefined && assigned!==seat.slot) h.move(seat,assigned);
          this.progress('好友已连接');
        } catch {
          ch.close();
        }
      } else {
        this.channel = ch;
        this.dismiss();
        this.probe = window.setInterval(() => this.send({ type: 'ping', stamp: performance.now() }), 1500);
      }
    };
    ch.onopen=opened;
    if (assigned!==undefined) opened();
    ch.onclose = () => {
      if (h && seat?.ws === link) h.drop(seat, !h.game);
      this.drop(peer);
    };
    let messages=0, since=performance.now();
    ch.onmessage = ({ data }) => {
      try {
        if (this.closed || !this.peers.has(peer)) return;
        if (h || typeof data==='string') {
          const now=performance.now();
          if (now-since>=1000) { since=now; messages=0; }
          if (++messages>120 || (h && data instanceof ArrayBuffer && data.byteLength>4096)) throw Error();
        }
        if (h) {
          if (!seat || seat.ws !== link) return;
          const now = performance.now();
          if(data instanceof ArrayBuffer) {
            const input=readInput(new Uint8Array(data),++serial);
            if(!input)throw Error();
            return h.control(seat,input,now);
          }
          if (typeof data !== 'string' || data.length > 4096) throw Error();
          const m: Command = JSON.parse(data);
          if (m.type === 'leave') return ch.close();
          return h.command(seat, m, now);
        }
        if(data instanceof ArrayBuffer)return playback.push(new Uint8Array(data));
        if (typeof data !== 'string' || data.length>4096) throw Error();
        const m: Notice = JSON.parse(data);
        if (this.plan) {
          if (m.type==='begin') {
            if (m.slot!==this.plan.slot) throw Error();
            clearTimeout(this.timer);
            m.config={...this.plan.config,directId:this.plan.id};
            this.plan=undefined;
          } else if (m.type!=='chat' && m.type!=='pong') return;
        }
        if (m.type === 'error') return this.events.error(m.message);
        if (m.type === 'pong') {
          this.latency = Math.round(performance.now() - m.stamp);
          return;
        }
        if ((m.type === 'roster' || m.type === 'begin') && (!valid(m.config) || !m.config.seats[m.slot]))
          throw Error();
        this.events.notice(m);
      } catch {
        ch.close();
      }
    };
  }
  send(m: Command) {
    if (this.host) this.host.command(this.host.members.get(0)!, m, performance.now());
    else if (this.channel?.readyState === 'open') transmit(this.channel, 'peerRTC', JSON.stringify(m));
  }
  input(input: Input, now: number) {
    if (this.host) {
      this.host.control(
        this.host.members.get(0)!,
        { ...input, keys: [...input.keys], casts: { ...input.casts } },
        now,
      );
      this.host.advance(now);
      return;
    }
    const ch = this.channel;
    if (!ch || ch.readyState !== 'open') return;
    if (ch.bufferedAmount > 65536) return ch.close();
    const data = this.stream.next(input, now, ch.bufferedAmount);
    if (data) transmit(ch, 'peerRTC', numberedInput(data,++this.serial));
  }
  get open() {
    return !!this.host || this.channel?.readyState === 'open';
  }
  ping() {
    return this.host ? 0 : this.latency;
  }
  debug() {
    if (this.automatic) return this.host ? 'WebRTC · 服务器辅助直连 · 房主' : 'WebRTC · 服务器辅助直连';
    return this.host ? '好友直连 · 房主' : '好友直连';
  }
  close() {
    this.closed = true;
    clearInterval(this.draftTimer);
    this.dismiss();
    clearTimeout(this.timer);
    clearInterval(this.probe);
    const disconnect = () => {
      for (const pc of this.peers) this.drop(pc);
    };
    if (this.host?.finished) window.setTimeout(disconnect, 1000);
    else disconnect();
  }
}
