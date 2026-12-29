import { observeLink, transmit } from './debug';
import type { Notice } from '../../shared/protocol';
import { endpoints } from './config';

type Count = number | false | null;
type Update = Extract<Notice, { type: 'publications' }> | Count;

function connect(counted: boolean, report: (event: Update) => void) {
  let ws: WebSocket | undefined, retry: number, delay = 5000;
  function start() {
    if (!endpoints.rooms) return report(false);
    const socket = (ws = new WebSocket(endpoints.rooms));
    observeLink(socket, 'presence');
    socket.onopen = () => transmit(socket, 'presence', JSON.stringify({ type: counted ? 'presence' : 'alerts' }));
    socket.onmessage = ({ data }) => {
      if (ws !== socket) return;
      const m: Notice = JSON.parse(data);
      delay = 5000;
      if (m.type === 'count' && Number.isInteger(m.count)) report(m.count);
      if (m.type === 'publications' && typeof m.active === 'string') report(m);
    };
    socket.onclose = () => {
      if (ws !== socket) return;
      report(false);
      retry = window.setTimeout(start, delay);
      delay = Math.min(60000, delay * 2);
    };
  }
  start();
  return () => {
    clearTimeout(retry);
    const old = ws;
    ws = undefined;
    old?.close();
  };
}

// Tabs share one socket per endpoint and visibility. A hidden tab only
// subscribes to publications and never contributes to the public count.
export function joinPresence(counted: boolean, render: (count: Count) => void, changed: (active: string) => void) {
  const receive = (event: Update) => {
    if (event && typeof event === 'object') changed(event.active);
    else if (counted) render(event);
  };
  receive(null);
  if (!navigator.locks || !window.BroadcastChannel) return connect(counted, receive);

  const key = (counted ? 'lx.presence.' : 'lx.alerts.') + endpoints.rooms;
  const channel = new BroadcastChannel(key);
  const controller = new AbortController();
  let release: (() => void) | undefined;
  channel.onmessage = ({ data }) => {
    if (data !== 'sync') receive(data);
  };
  channel.postMessage('sync');
  navigator.locks.request(key, { signal: controller.signal }, () => {
    let last: Count = null, notices: Update = null;
    channel.onmessage = ({ data }) => {
      if (data !== 'sync') return;
      channel.postMessage(last);
      if (notices) channel.postMessage(notices);
    };
    const stop = connect(counted, event => {
      receive(event);
      channel.postMessage(event);
      if (event && typeof event === 'object') notices = event;
      else last = event;
    });
    return new Promise<void>(resolve => {
      release = () => {
        stop();
        resolve();
      };
    });
  }).catch(() => {
    if (!controller.signal.aborted) receive(false);
  });
  return () => {
    controller.abort();
    release?.();
    channel.close();
  };
}
