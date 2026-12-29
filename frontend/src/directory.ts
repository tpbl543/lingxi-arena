import { observeLink, transmit } from './debug';
import { reactive, watch } from 'vue';
import { isProbe, probeByte, capacity, type PublicRoom } from '../../shared/protocol';
import { isMode, validSize } from '../../shared/modes';
import { LEVELS } from '../../shared/powers';
import { supportsMap } from '../../shared/maps';
import { endpoints, configReady } from './config';

export const directory = reactive({
  status: 'checking' as 'checking' | 'online' | 'offline',
  rooms: [] as PublicRoom[],
  browsing: false,
  previewing: false,
  inspecting: false,
  revision: 0,
  get online(): boolean {
    return this.status === 'online';
  },
  get label(): string {
    return this.online ? '服务器在线' : this.status === 'checking' ? '正在检测…' : '服务器不可用';
  },
});
function valid(r: PublicRoom) {
  return (
    r &&
    isMode(r.mode) &&
    /^[A-Z2-9]{8}$/.test(r.code) &&
    Number.isInteger(r.level) &&
    !!LEVELS[r.level] &&
    supportsMap(r.mode, r.map) &&
    validSize(r.mode, r.size) &&
    ['competitive', 'casual', 'custom'].includes(r.kind) &&
    typeof r.rtc === 'boolean' &&
    typeof r.playing === 'boolean' &&
    Number.isInteger(r.players) &&
    r.players > 0 &&
    (r.playing ? r.players <= capacity(r) : r.players < capacity(r))
  );
}
export function checkServer() {
  directory.revision++;
}

// Probe the same WebSocket route used for play. Never require a probe to start local or direct play.
watch(
  [() => directory.browsing || directory.inspecting || directory.previewing, () => directory.revision],
  ([active], _, cleanup) => {
    if (!active) return;
    let socket: WebSocket | undefined,
      timer: number | undefined,
      stopped = false;
    cleanup(() => {
      stopped = true;
      clearTimeout(timer);
      socket?.close();
    });
    function offline() {
      if (stopped) return;
      directory.status = 'offline';
      directory.rooms = [];
      clearTimeout(timer);
      if (socket) {
        socket.onclose = socket.onmessage = socket.onopen = null;
        socket.close();
      }
      if (endpoints.rooms) timer = window.setTimeout(connect, directory.previewing ? 15000 : 6000);
    }
    function connect() {
      if (stopped) return;
      if (!endpoints.rooms) return offline();
      try {
        const ws = (socket = new WebSocket(endpoints.rooms));
        timer = window.setTimeout(offline, 4500);
        let nonce = 0,
          version = -1;
        observeLink(ws, 'directory');
        ws.binaryType = 'arraybuffer';
        ws.onopen = () => transmit(ws, 'directory', JSON.stringify({ type: 'directory' }));
        ws.onclose = offline;
        ws.onmessage = ({ data }) => {
          try {
            const packet = data instanceof ArrayBuffer ? new Uint8Array(data) : null;
            if (packet && (!isProbe(packet) || packet[0] !== nonce)) return offline();
            const message = packet ? { type: 'pong' } : JSON.parse(data);
            if (
              (message.type === 'directory' || message.type === 'directoryDelta') &&
              Number.isSafeInteger(message.version) &&
              message.version >= 0 &&
              Array.isArray(message.rooms) &&
              message.rooms.length <= 200 &&
              message.rooms.every(valid)
            ) {
              if (message.type === 'directoryDelta') {
                if (version < 0 || message.version !== version + 1) {
                  checkServer();
                  return;
                }
                if (!Array.isArray(message.removed) || message.removed.length > 200) return offline();
                const next = new Map(directory.rooms.map((r) => [r.code, r]));
                for (const code of message.removed) next.delete(code);
                for (const r of message.rooms) next.set(r.code, r);
                if (next.size > 200) return offline();
                directory.rooms = [...next.values()];
              } else directory.rooms = message.rooms;
              version = message.version;
              directory.status = 'online';
            } else if (message.type !== 'pong' || !directory.online) return offline();
            clearTimeout(timer);
            timer = window.setTimeout(() => {
              if (ws.readyState !== WebSocket.OPEN) return offline();
              nonce = probeByte(nonce + 1);
              transmit(ws, 'directory', Uint8Array.of(nonce));
              timer = window.setTimeout(offline, 4500);
            }, directory.previewing && !directory.inspecting ? 30000 : 6000);
          } catch {
            offline();
          }
        };
      } catch {
        offline();
      }
    }
    directory.status = 'checking';
    void configReady.then(connect);
  },
);
