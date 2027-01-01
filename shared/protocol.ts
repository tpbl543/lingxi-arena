import {unpackInput} from './lockstep/input-codec.ts';
export {packInput,unpackInput} from './lockstep/input-codec.ts';
export type {Input} from './input.ts';

export type Mode = 'solo' | 'tower' | 'bomb' | 'spy' | 'freight' | 'duel' | 'gift' | 'city' | 'dispatch';
export type Options = { casual?: boolean; firstSide?: number; mode: Mode; size: number; map: number; level: number };
export type DuelScore = { wins: [number, number]; draws: number; local?: boolean };
export function afterDuel(score: DuelScore, winner: number | null): DuelScore {
  return { ...score, wins: [score.wins[0] + +(winner === 0), score.wins[1] + +(winner === 1)],
    draws: score.draws + +(winner === -1) };
}
export type Config = Options & {
  // Only the host enables purchase receipts at match start.
  shopRefund?: true | 'timed';
  duelScore?: DuelScore;
  online: true;
  rotation?: number;
  opponent?: string;
  resultId?: string;
  // A public, unranked AI match can be hosted on a server with full-roster queues.
  queuedMatch?: string;
  directId?: string;
  assisted?: boolean;
  seats: ({ p: number | null; name?: string; takeover?: true; away?: boolean; locked?: boolean; look?: import('./festival').Look; crystals?: number; mastery?: number; points?: number; feat?: boolean } | null)[];
};
export type PublicRoom = Pick<Options, 'mode' | 'size' | 'level' | 'map'> & {
  code: string;
  players: number;
  playing: boolean;
  kind: 'competitive' | 'casual' | 'custom';
  rtc: boolean;
};
export type Hello =
  | { type: 'create'; options: Options; listed?: boolean; opponent?: string }
  | { type: 'queue'; options: Options; p: number }
  | { type: 'join'; code: string }
  | { type: 'recover'; code: string; leave?: boolean }
  | { type: 'resume'; code: string; ticket: string; since?: number }
  | { type: 'directory' }
  | { type: 'presence' }
  | { type: 'alerts' };
export type Command =
  | (Hello & { admission?: string; rules?: number; rtcOptIn?: boolean })
  | ({ type:'rtc'; id:string } & ({ step:'ready'|'fail' } | { step:'signal'; to:number; data:string }))
  | { type:'summary'; tick:number; digest:number; available:(number|null)[]; end:boolean }
  | { type: 'rematch'; ready: boolean; swap?: boolean }
  | { type: 'pick'; p: number }
  | { type: 'takeover'; slot: number }
  | { type: 'lock'; loadout?: import('./traits.ts').Selection }
  | { type: 'watch' | 'swap' | 'leave' | 'resync' }
  | { type: 'ping'; stamp: number }
  | { type: 'chat'; text: string; secret: boolean };
export type Notice =
  | { type: 'occupied'; code: string }
  | { type: 'released'; code: string }
  | { type:'transfer'; url:string; ticket:string; generation?:string }
  | { type:'prepare'; id:string; slot:number; config:Config }
  | { type:'signal'; id:string; from:number; data:string }
  | { type:'cancelRTC'|'commitRTC'; id:string }
  | { type: 'directory'; version:number; rooms: PublicRoom[] }
  | { type: 'directoryDelta'; version:number; rooms:PublicRoom[]; removed:string[] }
  | { type: 'liveChoices'; available: (number | null)[]; remaining: number }
  | { type: 'assembly'; quick: boolean; code: string; ticket: string; slot: number; remaining: number;
      players: { slot: number; p: number; name: string; online: boolean }[] }
  | { type: 'roster'; search?: { tier: number; elapsed: number; fillIn?: number; reselect?: true }; lockRemaining: number; rematch?: boolean; quick: boolean; code: string; ticket: string; slot: number; config: Config; remaining: number }
  | { type: 'votes'; swap?: boolean; ready: number; total: number; mine: boolean }
  | { type: 'substitute'; slot: number; name: string }
  | { type: 'begin'; privateRoom?: true; spectator?: boolean; rematch?: boolean; code: string; ticket: string; quick: boolean; config: Config; slot: number; openingCarrier?: number }
  | { type: 'chat'; slot: number; text: string; secret: boolean }
  | { type: 'error'; message: string; retryQueue?: true }
  | { type: 'taken'; message: string }
  | { type: 'pong'; stamp: number }
  | { type: 'count'; count: number }
  | { type: 'publications'; active: string };

export const capacity = ({ mode, size }: Pick<Options, 'mode' | 'size'>) =>
  mode === 'duel' ? 2 : mode === 'freight' ? 10 : mode === 'solo' ? 8 : mode === 'spy' ? size : 2 * size;
export const competitiveQueue = (quick: boolean, config: Pick<Options, 'casual'>) => quick && !config.casual;
export const requiresFullRoster = (quick: boolean, config: Pick<Options, 'casual' | 'mode'>) =>
  competitiveQueue(quick, config) && config.mode === 'duel';
export const chatText = (s: unknown) =>
  typeof s === 'string' && s.length <= 80
    ? s.replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g, ' ').trim()
    : '';
export const lockMs = 60_000, startMs = 5_000;
export const quickLevel = 1;
export const assemblyMs = 30_000;
export const holdMs = 180_000;

// Numbered inputs are at least two bytes. Probes have an independent 7-bit nonce.
export const probeByte = (nonce: number) => 128 | (nonce & 127);
export const isProbe = (data: Uint8Array) => data.length === 1 && (data[0] & 128) !== 0;

export type Frame = { type: 'frame'; people: unknown[][]; state: { time: number }; result: number[] | null };
// Ordered WebSocket input stream. The counter advances only for frames actually sent.
export function numberedInput(payload: Uint8Array, serial: number) {
  const prefix = [];
  do {
    const n = serial & 127;
    serial >>>= 7;
    prefix.push(serial ? n | 128 : n);
  } while (serial);
  const data = new Uint8Array(prefix.length + payload.length);
  data.set(prefix);
  data.set(payload, prefix.length);
  return data;
}
export function readInput(data: Uint8Array, expected: number) {
  let serial = 0;
  for (let i = 0; i < 5 && i < data.length; i++) {
    const n = data[i];
    serial += (n & 127) * 2 ** (7 * i);
    if (n < 128) {
      if ((i && n === 0) || serial !== expected) return null;
      return unpackInput(data.subarray(i + 1));
    }
  }
  throw Error('Invalid serial');
}
