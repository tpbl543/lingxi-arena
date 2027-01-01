import type { Config, PublicRoom, Mode } from './protocol';
import type { Look } from './festival';
import type { Mastery } from './career';
import type { Score } from './accounts';

export type CloudPlayer = {
  id: number;
  name: string;
  look: Look;
  loadouts?: Record<number, import('./collection').Loadout>;
  crystals: number;
  points: number;
  mastery: Mastery[];
};
export type Launch = {
  config: Config;
  quick: boolean;
  listed: boolean;
  matchId: string;
  members: { player: CloudPlayer; slot: number; ticket: string }[];
};
export type GamePass = { code: string; player: CloudPlayer } & (
  | { type: 'start'; launch: Launch }
  | { type: 'resume'; ticket: string; since?: number }
  | { type: 'recover'; leave: boolean; launch?: Launch }
  | { type: 'join' }
);
export type TrafficTotals = { up: number; down: number; rx: number; tx: number };
export type GameHeartbeat = {
  managed?: import('./releases').HomeStatus;
  // Standalone builds identify their running game file without enabling remote updates.
  manualBuild?: string;
  // Only a game server can advertise that it accepts partial competitive launches.
  competitiveFill?: true;
  individualRating?: true;
  resources?: import('./monitor').Resources;
  rules: number;
  uptime: number;
  rooms: {
    generation?: string;
    rules?: number;
    matchId?: string; // Only matches handed off to the game server have an ID.
    code: string;
    listed: boolean;
    quick: boolean;
    casual: boolean;
    mode: Mode;
    map: string;
    status: string;
    seconds: number;
    online: number;
    away: number;
    capacity: number;
    players: { slot: number; id?: number; name?: string; online: boolean }[];
  }[];
  directory: PublicRoom[];
  incidents: {
    player: number;
    reason: string;
    minute: number;
    hits: number;
    level: number;
    banUntil?: number;
  }[];
  traffic?: {
    // The tunnel carries WS messages (including signaling). Direct RTC payloads are separate.
    recent: TrafficTotals & { rtc?: TrafficTotals };
    peak: number;
    p95: number | null;
    p99: number | null;
    rtt: number | null;
    buckets: (TrafficTotals & {
      hour: number;
      kind: string;
      mode: string;
      room: string;
    })[];
  };
};
export type Settlement = {
  city?: import('./city-score').CityFinal;
  // Authenticated home-server settlement only. Never accepted from a browser host.
  festivalGifts?: [player: number, score: import('./gift-score').GiftScore][];
  uuid: string;
  mode: string;
  played: number;
  participants: number;
  seconds: number;
  roster: {
    source: string;
    individualRating?: true;
    arena: number;
    room: string;
    capacity: number;
    reason: string | null;
    members: { slot: number; player: number; power: number | null; takeover: number }[];
  };
  duel?: { a: number; b: number; result: number };
  rows: [number, Score][];
  details: [
    number,
    {
      journey?: { skin?: number; gifts: number; dodges: number; reversals: number };
      team: number;
      feat: boolean;
      rated: boolean;
      win: boolean;
      disconnected?: true; // Only the game server flags an absent player at settlement.
    },
  ][];
};
