import { pref, save } from './preferences';
import type { Mode } from '../../shared/protocol';

type Link = 'presence' | 'directory' | 'ws' | 'gameRTC' | 'peerRTC';
type EventName = 'start' | 'stop' | 'sample' | 'hidden' | 'visible' | 'contextLost' | 'contextRestored'
  | 'floorLost' | 'noSurface' | 'blankWhite' | 'blankBlack' | 'recovered' | 'probeFailed'
  | 'stall' | 'error' | 'rejection' | 'open' | 'close' | 'transportError';
type Metric = Record<string, number | string | boolean | null>;
type Traffic = { tx: number; rx: number; txBytes: number; rxBytes: number; peakQueued: number };
const entries: { at: number; event: EventName; data?: Metric; traffic?: Partial<Record<Link, Traffic>> }[] = [];
const encoder = new TextEncoder();
let traffic: Partial<Record<Link, Traffic>> = {};
let sampleScreen: (() => void) | undefined;
let probeTimer = 0;
let timer = 0, since = 0, previous = 0, frames = 0, elapsed = 0, peak = 0, gap = 0;
let screen: Metric | undefined;
let ping: number | null = null;
export let debugging = false;
const round = (n: number) => Math.round(n * 10) / 10;

export function debugEvent(event: EventName, data?: Metric) {
  if (!debugging) return;
  if (entries.length >= 1200) entries.splice(0, 120);
  entries.push({ at: Date.now(), event, data });
}
function flush() {
  const now = performance.now();
  if (frames || Object.keys(traffic).length) {
    debugEvent('sample', { ...screen, intervalMs: round(now - since), frames,
      fps: round(frames * 1000 / Math.max(1, now - since)), meanRenderMs: round(elapsed / (frames || 1)),
      maxRenderMs: round(peak), maxGapMs: round(gap), pingMs: ping });
    entries.at(-1)!.traffic = traffic;
  }
  traffic = {};
  since = now;
  frames = elapsed = peak = gap = 0;
  screen = undefined;
  ping = null;
}
export function setDebug(on: boolean) {
  if (on === debugging) return;
  previous = 0;
  if (on) {
    debugging = true;
    since = performance.now();
    debugEvent('start', { dpr: window.devicePixelRatio, width: innerWidth, height: innerHeight });
    timer = window.setInterval(flush, 1000);
    if (sampleScreen) probeTimer = window.setInterval(sampleScreen, 200);
  } else {
    clearInterval(timer);
    clearInterval(probeTimer);
    flush();
    debugEvent('stop');
    debugging = false;
  }
}
export function initDebug(probe: () => void) {
  sampleScreen = probe;
  const flag = new URLSearchParams(location.search).get('debug');
  setDebug(flag === '1' || (flag == null && pref('debug', '0') === '1'));
  document.addEventListener('visibilitychange', () => {
    previous = 0;
    debugEvent(document.hidden ? 'hidden' : 'visible');
  });
  // Never serialize browser error messages, URLs or stack traces.
  window.addEventListener('error', () => debugEvent('error'));
  window.addEventListener('unhandledrejection', () => debugEvent('rejection'));
}
export function bindDebug(form: HTMLElement) {
  const toggle = form.querySelector<HTMLInputElement>('#debugMode')!;
  const button = form.querySelector<HTMLButtonElement>('#exportDebug')!;
  toggle.checked = debugging;
  button.disabled = !entries.length;
  toggle.onchange = () => {
    setDebug(toggle.checked);
    save('debug', +debugging);
    button.disabled = !entries.length;
    const overlay = document.getElementById('debugButton');
    if (overlay) overlay.hidden = !debugging;
    const panel = document.getElementById('netDebug');
    if (panel && !debugging) panel.hidden = true;
  };
  button.onclick = () => {
    if (debugging) flush();
    const url = URL.createObjectURL(new Blob([JSON.stringify({ exported: Date.now(), entries }, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.download = 'lingxi-debug-' + Date.now() + '.json';
    a.href = url;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
}

export function debugPing(ms: number | null) {
  ping = ms;
}
export function debugFrame(start: number, mode: Mode, canvas: HTMLCanvasElement, wire: boolean, models: boolean) {
  const duration = performance.now() - start;
  if (!frames) screen = { mode, width: canvas.width, height: canvas.height, wire, models };
  frames++;
  peak = Math.max(peak, duration);
  elapsed += duration;
  if (previous) {
    gap = Math.max(gap, start - previous);
    if (start - previous > 250) debugEvent('stall', { gapMs: round(start - previous), mode });
  }
  previous = start;
}
export function resetDebugFrame() { previous = 0; }

type Socket = WebSocket | RTCDataChannel;
type Payload = string | ArrayBuffer | Uint8Array | Blob;
function count(key: Link, direction: 'tx' | 'rx', data: Payload, queued: number) {
  const t = traffic[key] ??= { tx: 0, rx: 0, txBytes: 0, rxBytes: 0, peakQueued: 0 };
  const bytes = typeof data === 'string' ? encoder.encode(data).length : 'size' in data ? data.size : data.byteLength;
  t[direction]++;
  t[direction === 'tx' ? 'txBytes' : 'rxBytes'] += bytes;
  t.peakQueued = Math.max(t.peakQueued, queued);
}
// Observe only physical transports. No protocol parsing and no counting local host loopback.
export function observeLink(socket: Socket, link: Link) {
  const target: EventTarget = socket;
  target.addEventListener?.('message', event => {
    if (debugging) count(link, 'rx', (event as MessageEvent<Payload>).data, socket.bufferedAmount);
  });
  target.addEventListener?.('open', () => debugEvent('open', { link }));
  target.addEventListener?.('close', () => debugEvent('close', { link }));
  target.addEventListener?.('error', () => debugEvent('transportError', { link }));
}
export function transmit(socket: Socket, link: Link, data: string | Uint8Array) {
  if (typeof data === 'string') socket.send(data);
  else socket.send(data as Uint8Array<ArrayBuffer>);
  if (debugging) count(link, 'tx', data, socket.bufferedAmount);
}
