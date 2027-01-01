import { createServer } from 'node:http';
import { connect } from 'node:net';
import { routes } from '../../../shared/routes';
import { validBuild } from '../../../shared/releases';

// Select the child once, at upgrade. Leave WebSocket framing, RTC negotiation,
// origin enforcement, message size limits and ticket redemption in the game.
export function gateway(lookup: (id?: string) => number | undefined) {
  const server = createServer((req, res) => {
    if (req.url !== '/healthz' || req.method !== 'GET') return res.writeHead(404).end();
    const ok = !!lookup();
    res.writeHead(ok ? 200 : 503, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok }));
  });
  server.on('upgrade', (req, socket, head) => {
    const url = req.url ?? '';
    const query = routes.rooms + '?build=';
    const id = url.startsWith(query) ? url.slice(query.length) : undefined;
    if ((url !== routes.rooms && !validBuild(id)) || req.method !== 'GET' ||
        req.headers.upgrade?.toLowerCase() !== 'websocket' || !req.headers.origin ||
        !req.headers['sec-websocket-key'] || req.headers['sec-websocket-version'] !== '13') return socket.destroy();
    const port = lookup(id);
    if (!port) return socket.destroy();
    const up = connect(port, '127.0.0.1');
    const stop = () => { socket.destroy(); up.destroy(); };
    up.on('error', stop).on('close', stop);
    socket.on('error', stop).on('close', stop);
    up.setNoDelay();
    up.write([
      'GET ' + routes.rooms + ' HTTP/1.1', 'Host: 127.0.0.1', 'Upgrade: websocket', 'Connection: Upgrade',
      'Origin: ' + req.headers.origin, 'Sec-WebSocket-Version: 13',
      'Sec-WebSocket-Key: ' + req.headers['sec-websocket-key'], '', '',
    ].join('\r\n'));
    if (head.length) up.write(head);
    socket.pipe(up).pipe(socket);
  });
  return server;
}
