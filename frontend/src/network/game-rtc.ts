import { observeLink, transmit } from '../debug';
import { GameRoute, signal, type GamePacket } from '../../../shared/game-route';
import { gameCandidate, gameSDP, gameStun } from '../../../shared/game-ice';

// A server offer is tied to this game's authenticated WebSocket. Never use
// the browser-hosted room's TURN credentials or a remote-supplied STUN URL.
export function gameRTC(ws: WebSocket, deliver: (data: GamePacket) => void) {
  let peer: RTCPeerConnection | undefined, channel: RTCDataChannel | undefined;
  let candidates = 0,
    local = 0,
    lan = false;
  const buffered = () => channel?.bufferedAmount ?? 0;
  const send = (data: GamePacket) => {
    if (ws.readyState === WebSocket.OPEN) transmit(ws, 'ws', data);
  };
  const route = new GameRoute(true, {
    ws: send,
    buffered,
    deliver,
    disconnect: () => ws.close(4002),
    rtc(data) {
      if (channel?.readyState !== 'open') throw Error();
      transmit(channel, 'gameRTC', data);
    },
    negotiate([type, value, stun, allowLan]) {
      if (type === 'offer' && !peer) {
        lan = allowLan === true && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
        peer = new RTCPeerConnection({ iceServers: stun === true ? [{ urls: gameStun }] : [] });
        void answer(peer, gameSDP(value)).catch(fail);
      } else if (type === 'ice' && peer && ++candidates <= 24) {
        const candidate = gameCandidate(value, lan);
        if (candidate) void peer.addIceCandidate({ candidate, sdpMid: '0' }).catch(fail);
      } else fail();
    },
    stop() {
      clearInterval(timer);
      peer?.close();
      peer = channel = undefined;
    },
  });
  const timer = window.setInterval(() => route.tick(), 150);
  const fail = () => route.fallback();

  async function answer(pc: RTCPeerConnection, sdp: string) {
    pc.onconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) fail();
    };
    pc.oniceconnectionstatechange = () => {
      if (['failed', 'closed', 'disconnected'].includes(pc.iceConnectionState)) fail();
    };
    pc.ondatachannel = ({ channel: dc }) => {
      if (
        route.closed ||
        channel ||
        dc.label !== 'arena' ||
        !dc.ordered ||
        dc.maxRetransmits != null ||
        dc.maxPacketLifeTime != null
      )
        return fail();
      channel = dc;
      observeLink(dc, 'gameRTC');
      dc.binaryType = 'arraybuffer';
      dc.onerror = dc.onclose = fail;
      dc.onmessage = ({ data }) =>
        route.receive(typeof data === 'string' ? data : new Uint8Array(data), true);
      if (dc.readyState === 'open') route.ready();
      else dc.onopen = () => route.ready();
    };
    await pc.setRemoteDescription({ type: 'offer', sdp });
    const reply = await pc.createAnswer();
    if (route.closed) return;
    pc.onicecandidate = ({ candidate }) => {
      const value = gameCandidate(candidate?.candidate, lan);
      if (!route.closed && value && ++local <= 24) send(signal('ice', value));
    };
    await pc.setLocalDescription(reply);
    if (!route.closed) send(signal('answer', gameSDP(reply.sdp)));
  }

  return route;
}
