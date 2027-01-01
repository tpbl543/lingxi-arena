import { clientRules } from '../../../shared/simulation/version';
import { openSlot, towerConflict } from '../../../shared/tower-draft';
import { withSelection } from '../../../shared/traits';
import { canSwapTeam } from '../../../shared/modes';
import { competitiveLevel, fillAfterMs } from '../../../shared/matchmaking';
import { levelOf, tierIndex } from '../../../shared/career';
import type { CloudPlayer, GameHeartbeat, Launch } from '../../../shared/cloud';
import { freightSide } from '../../../shared/freight';
import { arenas } from '../../../shared/maps';
import {
  capacity,
  competitiveQueue,
  lockMs,
  quickLevel,
  requiresFullRoster,
  startMs,
  type Config,
  type Options,
  type PublicRoom,
} from '../../../shared/protocol';

// Plain records survive eviction. Absolute times use the Worker's wall clock,
// because a hibernated instance may wake on a different process.
export type Member = {
  player: CloudPlayer;
  slot: number;
  ticket: string;
  queuedAt: number;
  reselect?: true;
  lockUntil: number;
  rtc: boolean;
  awayUntil?: number;
};
export type Draft = {
  rules: number;
  waitingForBuild?: number;
  code: string;
  config: Config;
  quick: boolean;
  listed: boolean;
  opponent?: number;
  deadline: number;
  members: Member[];
  negotiating?: { id: string; expires: number; forwarded: string[]; ready: number[] };
};

export function draft(code: string, options: Options, quick: boolean, assisted: boolean): Draft {
  const { mode, size, map, level } = options;
  const config: Config = {
    mode,
    size,
    map,
    level: quick ? quickLevel : level,
    online: true,
    seats: Array(capacity(options)).fill(null),
  };
  if (quick && options.casual) config.casual = true;
  if (mode === 'freight') config.firstSide = quick ? Math.floor(Math.random() * 3) : (options.firstSide ?? 0);
  if (assisted) config.assisted = true;
  return { code, rules: clientRules, config, quick, listed: false, deadline: 0, members: [] };
}

export function allowsRTC(r: Draft) {
  return (
    !!r.config.assisted &&
    r.config.mode !== 'spy' &&
    (!r.quick || !!r.config.casual) &&
    r.members.every((m) => m.rtc && !m.awayUntil)
  );
}

export function pickRoom(rooms: Iterable<Draft>, options: Options, assisted: boolean, player: CloudPlayer) {
  const matching = [...rooms].filter(
    (r) =>
      r.quick &&
      !r.negotiating &&
      r.members.length > 0 &&
      r.members.length < capacity(options) &&
      r.config.mode === options.mode &&
      capacity(r.config) === capacity(options) &&
      !!r.config.casual === !!options.casual &&
      !!r.config.assisted === assisted &&
      !r.members.some((m) => m.awayUntil) &&
      (!assisted || allowsRTC(r)) &&
      (options.casual ||
        (!r.deadline && r.members.every((m) => tierIndex(m.player.points) === tierIndex(player.points)))),
  );
  if (!options.casual) matching.sort((a, b) => b.members.length - a.members.length || oldest(a) - oldest(b));
  return matching[assisted ? Math.floor(Math.random() * matching.length) : 0];
}

export function addMember(r: Draft, player: CloudPlayer, rtc: boolean, p?: number, now = Date.now()) {
  const slot = openSlot(r.config, p);
  if (slot < 0 || r.negotiating) throw Error('房间已满或已开局');
  const member = { player, slot, rtc, ticket: crypto.randomUUID(), queuedAt: now, lockUntil: now + lockMs };
  r.members.push(member);
  r.config.seats[slot] = {
    name: player.name,
    look: player.look,
    p: p === undefined || towerConflict(r.config, slot, p) || r.config.seats.some((s) => s?.p === p) ? null : p,
  };
  r.deadline = 0;
  return member;
}

function move(r: Draft, m: Member, slot: number) {
  r.config.seats[slot] = r.config.seats[m.slot];
  r.config.seats[m.slot] = null;
  m.slot = slot;
}

export function removeMember(r: Draft, member: Member) {
  r.members = r.members.filter((m) => m !== member);
  r.config.seats[member.slot] = null;
  if (member.slot === 0 && r.members.length) {
    const next = r.members.find(m => !m.awayUntil && !towerConflict(r.config, 0, r.config.seats[m.slot]?.p))
      ?? r.members.find(m => !m.awayUntil) ?? r.members[0];
    if (towerConflict(r.config, 0, r.config.seats[next.slot]?.p)) {
      r.config.seats[next.slot] = { p: null, name: next.player.name, look: next.player.look };
      next.lockUntil = Date.now() + lockMs;
      next.reselect = true;
    }
    move(r, next, 0);
  }
  r.deadline = 0;
}

export function swap(r: Draft, member: Member) {
  if (!member.slot || r.quick) return;
  const { mode, seats, firstSide } = r.config;
  if (mode === 'freight') {
    const current = freightSide(member.slot, firstSide);
    for (const team of [(current + 1) % 3, (current + 2) % 3]) {
      const slot = seats.findIndex((s, i) => !s && freightSide(i, firstSide) === team);
      if (slot >= 0) return move(r, member, slot);
    }
  } else if (canSwapTeam(mode)) {
    const slot = seats.findIndex((s, i) => !s && i % 2 !== member.slot % 2);
    if (slot >= 0 && towerConflict(r.config, slot, seats[member.slot]?.p)) return false;
    if (slot >= 0) move(r, member, slot);
  }
}

export function oldest(r: Draft) {
  return Math.min(...r.members.map((m) => m.queuedAt));
}

export function fillAt(r: Draft) {
  return competitiveQueue(r.quick, r.config) && !requiresFullRoster(r.quick, r.config)
    ? oldest(r) + fillAfterMs
    : Infinity;
}

export function countdown(r: Draft, now: number) {
  const competitive = competitiveQueue(r.quick, r.config);
  // Both queues use the same difficulty ladder. Only ranked rooms wait for peers.
  if (r.quick) {
    const points = r.members.filter((m) => !m.awayUntil).map((m) => m.player.points);
    if (points.length) r.config.level = competitiveLevel(points, r.config.mode);
  }
  const ready =
    r.members.length >= (r.opponent ? 2 : 1) &&
    (!competitive || r.members.length === capacity(r.config) || now >= fillAt(r)) &&
    r.members.every((m) => !m.awayUntil && r.config.seats[m.slot]?.locked);
  r.deadline = ready ? r.deadline || now + startMs : 0;
}

export function launch(r: Draft, matchId: string): Launch {
  const config = structuredClone(r.config);
  config.resultId = matchId;
  const members = r.members.map(({ slot, player, ticket }) => {
    const seat = config.seats[slot]!;
    const mastery = player.mastery.find((m) => m.power === seat.p);
    Object.assign(seat, {
      mastery: levelOf(mastery?.xp ?? 0),
      points: player.points,
      feat: !!mastery?.feat,
      look: withSelection(player.look, player.loadouts?.[seat.p!], Date.now()),
      crystals: player.crystals,
    });
    return { slot, player, ticket };
  });
  return { config, quick: r.quick, listed: r.listed, matchId, members };
}

export function directory(r: Draft): PublicRoom[] {
  if (
    (!r.quick && !r.listed) ||
    (competitiveQueue(r.quick, r.config) && !!r.deadline) ||
    r.negotiating ||
    !r.members.length ||
    r.members.length >= capacity(r.config) ||
    r.members.some((m) => m.awayUntil)
  )
    return [];
  const { mode, size, level, map } = r.config;
  return [
    {
      code: r.code,
      mode,
      size,
      level,
      map,
      players: r.members.length,
      playing: false,
      kind: !r.quick ? 'custom' : r.config.casual ? 'casual' : 'competitive',
      rtc: allowsRTC(r),
    },
  ];
}

export function overview(r: Draft): GameHeartbeat['rooms'][number] {
  const players = r.members
    .map((m) => ({
      slot: m.slot,
      id: m.player.id,
      name: m.player.name,
      online: !m.awayUntil,
    }))
    .sort((a, b) => a.slot - b.slot);
  const online = players.filter((p) => p.online).length;
  return {
    code: r.code,
    listed: r.listed,
    quick: r.quick,
    casual: !!r.config.casual,
    mode: r.config.mode,
    map: arenas[r.config.map].name,
    status: r.negotiating ? '连接中' : r.deadline ? '倒计时' : '等待中',
    seconds: 0,
    online,
    away: players.length - online,
    capacity: r.config.seats.length,
    players,
  };
}
