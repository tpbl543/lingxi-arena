import type { Server } from 'node:http';
import { WebSocketServer } from 'ws';
import type { RoomLink, RoomMetrics } from '../../../shared/lockstep/delivery.ts';
import { batchID } from '../../../shared/lockstep/batch.ts';
import { isProbe } from '../../../shared/protocol.ts';
import { controlPacket, type GamePacket } from '../../../shared/game-route';
import { gameRTC, type ServerRTC } from './game-rtc';
import { routes } from '../../../shared/routes.ts';

export type TrafficSource = { config: { mode: string }; matchId: string };
export interface NetworkObserver extends RoomMetrics {
  packet(kind: string, bytes: number, up: boolean, source?: TrafficSource): void;
  pong(ms: number): void;
}
interface Connection {
  source(): TrafficSource | undefined;
  message(data: string | Buffer): void;
  closed(): void;
}

function classify(data: GamePacket, up: boolean, rtc: boolean) {
  if (controlPacket(data)) return rtc ? 'RTC 探测' : 'WS RTC 协商';
  const prefix = rtc ? 'RTC ' : 'WS ';
  if (typeof data !== 'string')
    return prefix + (isProbe(data) ? '心跳' : up ? '输入' : data[0] === batchID ? '广播' : '启动与恢复');
  const type = /"type"\s*:\s*"([a-zA-Z]+)"/.exec(data.slice(0, 100))?.[1];
  switch (type) {
    case 'ping':
    case 'pong':
      return prefix + '心跳';
    case 'enter':
    case 'begin':
    case 'resync':
      return prefix + '启动与恢复';
    default:
      return prefix + '房间控制';
  }
}

// Keep the WebSocket and its lifecycle private. Game code and fan-out always
// use the same RoomLink, so each message is counted exactly once.
export function listenLinks(
  server: Server,
  origins: Set<string>,
  observer: NetworkObserver | undefined,
  attach: (link: RoomLink, startRTC: () => void) => Connection,
  options?: ServerRTC | false,
) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 4096, perMessageDeflate: false });
  const upgrade = (
    req: import('node:http').IncomingMessage,
    socket: import('node:stream').Duplex,
    head: Buffer,
  ) => {
    if (req.url !== routes.rooms || !origins.has(req.headers.origin ?? '') || hub.clients.size >= 360)
      return socket.destroy();
    hub.handleUpgrade(req, socket, head, (ws) => hub.emit('connection', ws));
  };
  server.on('upgrade', upgrade);
  hub.on('connection', (socket) => {
    let direct: ReturnType<typeof gameRTC> | undefined;
    function count(data: GamePacket, up: boolean, rtc = false) {
      if (!observer) return;
      const kind = classify(data, up, rtc);
      observer.packet(kind, Buffer.byteLength(data), up, client.source());
    }
    function ws(data: GamePacket) {
      if (socket.readyState !== 1) return;
      socket.send(data);
      count(data, false);
    }
    function deliver(data: GamePacket) {
      client.message(typeof data === 'string' || Buffer.isBuffer(data) ? data : Buffer.from(data));
    }
    const link: RoomLink = {
      get readyState() {
        return socket.readyState;
      },
      get bufferedAmount() {
        return (direct?.checkBacklog() ?? 0) + socket.bufferedAmount;
      },
      send(data) {
        if (direct) direct.send(data);
        else ws(data);
        observer?.backlog(link.bufferedAmount);
      },
      close: (code) => socket.close(code),
      terminate: () => socket.terminate(),
    };
    const client = attach(link, () => {
      if (!options || direct) return;
      direct = gameRTC(options, {
        ws,
        deliver,
        direct: (data, up) => count(data, up, true),
        disconnect: () => socket.close(4000),
      });
    });
    // A client must present its one-time ticket in the first message.
    const timer = setTimeout(() => socket.terminate(), 18000);
    let pingAt: number | undefined;
    const heartbeat = setInterval(() => {
      if (pingAt != null) return socket.terminate();
      pingAt = performance.now();
      socket.ping();
    }, 15000);
    socket.on('pong', () => {
      if (pingAt != null) observer?.pong(performance.now() - pingAt);
      pingAt = undefined;
    });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearTimeout(timer);
      clearInterval(heartbeat);
      direct?.dispose();
      client.closed();
    });
    socket.on('message', (raw, binary) => {
      clearTimeout(timer);
      if (!Buffer.isBuffer(raw)) return socket.close(4000);
      const data = binary ? raw : raw.toString();
      count(data, true);
      if (direct) direct.receive(data, false);
      else client.message(data);
    });
  });
  return () => {
    server.off('upgrade', upgrade);
    for (const socket of hub.clients) socket.terminate();
    hub.close();
  };
}
