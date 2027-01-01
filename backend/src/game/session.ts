import type { CloudPlayer, GamePass } from '../../../shared/cloud';
import { isProbe, lockMs, readInput, type Command, type Notice } from '../../../shared/protocol';
import type { RoomLink, Seat } from '../../../shared/room';
import type { Instance } from './instance';

type Hooks = {
  admit(ticket: string, ws: RoomLink): Promise<{ room: Instance; pass: GamePass }>;
  report(id: number, reason: string, strike: boolean): void;
  changed(): void;
  draining?(): boolean;
  admitted(id: number, target: Instance): void;
  released(): Promise<void>;
  startRTC?(): void;
  loadouts?(id: number): Promise<NonNullable<CloudPlayer['loadouts']>>;
};

export function session(ws: RoomLink, hooks: Hooks) {
  let room: Instance | undefined, player: CloudPlayer | undefined, seat: Seat | undefined;
  let spectator = false,
    authorizing = false,
    pendingRTC = false,
    locking = false,
    faults = 0,
    serial = 0;
  let last = performance.now(),
    count = 0,
    expires = 0,
    next = 0,
    choices = '';
  function send(message: Notice) {
    if (ws.readyState === 1) ws.send(JSON.stringify(message));
  }
  function fail(message: string) {
    send({ type: 'error', message });
    ws.close(4000);
  }
  async function enter(ticket: string, direct: boolean) {
    authorizing = true;
    const began = performance.now();
    let stage = 'ticket';
    try {
      const admission = await hooks.admit(ticket, ws);
      if (ws.readyState !== 1) return;
      stage = 'seat';
      const pass = admission.pass;
      if (pass.type === 'recover' && pass.leave) {
        admission.room.release(pass.player.id);
        await hooks.released();
        send({ type: 'released', code: pass.code });
        return ws.close(4000);
      }
      room = admission.room;
      player = pass.player;
      if (pass.type === 'join') {
        if (!room.started || room.finished) return fail('房间不存在或已关闭');
        expires = performance.now() + lockMs;
      } else {
        seat = room.enter(ws, pass);
        hooks.changed();
      }
      hooks.admitted(player.id, room);
      pendingRTC = direct;
      console.info('game.admit', { match: room.matchId, action: pass.type, slot: seat?.slot,
        elapsedMs: Math.round(performance.now() - began) });
    } catch {
      console.warn('game.admit.failed', { stage, elapsedMs: Math.round(performance.now() - began) });
      if (ws.readyState === 1) fail('对局连接已失效，请重新加入。');
    }
  }
  function visitor(target: Instance, user: CloudPlayer, action: Command, now: number) {
    if (now >= expires || !target.started || target.finished) return ws.close(4000);
    if (action.type === 'watch') {
      seat = target.watch(ws, user.id);
      spectator = true;
    } else if (action.type === 'takeover' && Number.isInteger(action.slot)) {
      if (target.choices()[action.slot] == null) {
        choices = '';
        return send({ type: 'taken', message: '该 AI 已不可接管，请重新选择。' });
      }
      seat = target.takeover(ws, user, action.slot);
      hooks.changed();
    } else if (action.type === 'ping' && Number.isFinite(action.stamp))
      send({ type: 'pong', stamp: action.stamp });
  }
  function fault(reason: string, fatal = false) {
    const strike = fatal || ++faults >= 3;
    if (player) hooks.report(player.id, reason, strike);
    if (strike) ws.close(4000);
  }
  function message(raw: string | Buffer) {
    if (ws.readyState !== 1) return;
    const now = performance.now();
    if (now - last >= 1000) {
      last = now;
      count = 0;
    }
    if (++count > 100) return fault('发包过频', true);
    try {
      if (authorizing && typeof raw !== 'string' && isProbe(raw)) return ws.send(raw);
      if (!room || !player) {
        if (authorizing || typeof raw !== 'string') return ws.close(4000);
        const hello = JSON.parse(raw);
        if (
          hello.type !== 'enter' ||
          typeof hello.ticket !== 'string' ||
          !/^[0-9a-f-]{36}$/.test(hello.ticket)
        )
          return ws.close(4000);
        void enter(hello.ticket, hello.serverRTC === true);
        return;
      }
      if (seat && seat.ws !== ws) return;
      if (typeof raw !== 'string') {
        if (!seat || spectator || room.assembling) return;
        const input = readInput(raw, serial + 1);
        if (!input) return fault('输入序号异常');
        serial++;
        return room.acceptInput(seat, input, now);
      }
      const m: Command = JSON.parse(raw);
      if (m.type === 'leave') return leave();
      if (!seat) return visitor(room, player, m, now);
      if (room.assembling) return;
      if (spectator) {
        if (m.type === 'resync' && room.watchers.has(seat)) room.command(seat, m, now);
        return;
      }
      if (m.type === 'summary') return room.summary(seat, m, now);
      if (!['chat', 'resync', 'ping', 'pick', 'lock', 'swap', 'rematch'].includes(m.type))
        return fault('无效房间指令');
      if (m.type === 'rematch' && hooks.draining?.()) return fail('游戏已更新，请刷新后开始下一局。');
      if (locking && ['pick', 'lock', 'swap'].includes(m.type)) return;
      if (m.type === 'lock' && !room.started && hooks.loadouts) {
        const draft = room.config.seats[seat.slot];
        if (!draft || draft.locked || draft.p === null || now >= seat.lockUntil) return;
        // Only same-room rematches lock on this server. The initial lock belongs to the lobby.
        const target = room, owner = seat, id = player.id;
        locking = true;
        void hooks.loadouts(id).then((rows) => {
          if (owner.ws === ws && !target.started) target.updateLoadouts(id, rows);
        }).catch(() => {
          // A temporary control outage must not strand the room. Use the previous verified selection.
        }).finally(() => {
          locking = false;
          if (owner.ws === ws && target.members.get(owner.slot) === owner && !target.started)
            target.command(owner, m, performance.now());
        });
        return;
      }
      room.command(seat, m, now);
    } catch {
      fault('消息格式异常', true);
    }
  }
  function drop(leave: boolean) {
    if (!room || !seat || seat.ws !== ws) return;
    if (spectator) room.watchers.delete(seat);
    else room.drop(seat, leave);
    hooks.changed();
  }
  function leave() {
    drop(true);
    ws.close(4000);
  }
  return {
    source: () => room,
    id: () => player?.id,
    message,
    displaceVisitor(current: RoomLink) {
      if (ws !== current && (!seat || spectator)) {
        drop(false);
        ws.close(4001);
      }
    },
    kick: leave,
    closed: () => drop(false),
    refresh(now: number) {
      if (ws.readyState !== 1 || !room) return;
      // Begin and the initial command history always go over the WebSocket.
      if (pendingRTC && room.started && seat?.ws === ws) {
        pendingRTC = false;
        try {
          hooks.startRTC?.();
        } catch {
          console.warn('game.rtc.unavailable', { match: room.matchId, slot: seat.slot });
        }
      }
      if (seat) return;
      if (now >= expires || room.finished || !room.started)
        return fail(room.finished ? '对局已结束' : '选角超时，已退出房间。');
      if (now < next) return;
      next = now + 500;
      const available = room.choices(),
        signature = available.join(',');
      if (signature !== choices) {
        choices = signature;
        send({ type: 'liveChoices', available, remaining: expires - now });
      }
    },
  };
}
