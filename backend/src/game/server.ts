import { rules } from '../../../shared/simulation/version';
import { createServer } from 'node:http';
import type { GameHeartbeat } from '../../../shared/cloud';
import { gameStun } from '../../../shared/game-ice';
import { listenLinks } from '../rooms/transport';
import { Incidents } from '../anticheat/incidents';
import { control, type GameOptions } from './control';
import { Instance, validatePass } from './instance';
import { resourceMonitor } from './resources';
import { meter } from './meter';
import { session } from './session';

export function createGameServer(options: GameOptions) {
  const remote = control(options);
  const origins = new Set<string>();
  const usage = meter();
  const monitor = resourceMonitor();
  const rooms = new Map<string, Instance>();
  const clients = new Set<ReturnType<typeof session>>();
  const incidents = new Incidents();
  const releases: (() => void)[] = [];
  const server = createServer((req, res) => {
    if (req.url === '/healthz' && req.method === 'GET') {
      res.writeHead(origins.size ? 200 : 503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: origins.size > 0 }));
    }
    res.writeHead(404).end();
  });
  let stopped = false,
    posting = false,
    dirty = false,
    next = 0;
  function changed() {
    dirty = true;
  }
  function kick(id: number) {
    for (const client of clients) if (client.id() === id) client.kick();
    for (const room of rooms.values()) {
      const seat = [...room.members.values()].find((s) => s.playerId === id);
      if (seat && !room.assembling) room.drop(seat, true);
    }
  }
  function report(player: number, reason: string, strike: boolean) {
    if (incidents.report(player, reason, strike)) {
      kick(player);
      changed();
    }
  }
  // Heartbeats only carry aggregate counters and public room metadata. A slow
  // or offline lobby cannot delay the fixed-step loop or mutate a running game.
  async function heartbeat() {
    posting = true;
    const resources = await monitor.sample();
    if (stopped) return;
    const waiting = releases.splice(0);
    dirty = false;
    const beat: GameHeartbeat = {
      manualBuild: options.manualBuild,
      competitiveFill: true,
      individualRating: true,
      resources,
      rules,
      uptime: Math.floor(process.uptime()),
      rooms: [],
      directory: [],
      incidents: incidents.drain(),
      traffic: { ...usage.snapshot(), buckets: [...usage.pending.values()] },
    };
    usage.clear();
    for (const room of rooms.values()) room.describe(beat);
    try {
      const reply = await remote.heartbeat(beat);
      if (stopped) return;
      incidents.confirm(beat.incidents, true);
      origins.clear();
      for (const origin of reply.origins) origins.add(origin);
      for (const id of reply.kick) kick(id);
      next = performance.now() + 30000;
    } catch {
      incidents.confirm(beat.incidents, false);
      next = performance.now() + 5000;
      if (!stopped) console.warn('大厅暂时不可用，已有对局继续运行。');
    } finally {
      posting = false;
      for (const done of waiting) done();
    }
  }
  const stopLinks = listenLinks(server, origins, usage, (ws, startRTC) => {
    const client = session(ws, {
      startRTC,
      loadouts: remote.loadouts,
      draining: options.child?.draining,
      changed,
      admitted(id, target) {
        // Only a successful admission may retire old visitors or result screens.
        for (const c of clients) if (c.id() === id) c.displaceVisitor(ws);
        for (const other of rooms.values()) {
          if (other === target || !other.finished) continue;
          const seat = other.member(id);
          if (seat) other.release(id);
        }
      },
      released() {
        // Batch simultaneous departures. A follow-up queue should see the
        // updated roster, even if an older heartbeat is already in flight.
        changed();
        return new Promise((resolve) => releases.push(resolve));
      },
      report,
      async admit(ticket) {
        const pass = await remote.redeem(ticket);
        if (stopped || ws.readyState !== 1 || !validatePass(pass)) throw Error('Invalid pass');
        const id = pass.player.id;
        if (incidents.suspended(id)) throw Error('Suspended');
        let room = rooms.get(pass.code);
        for (const other of rooms.values()) {
          if (other === room && pass.type !== 'join') continue;
          const seat = other.member(id);
          // A departed player's settlement record outlives their seat.
          // Only block them from re-entering that match as a different AI.
          if (!other.finished && (seat || (other === room && [...other.players.values()].includes(id))))
            throw Error('Duplicate seat');
        }
        if (!room && (pass.type === 'start' || pass.type === 'recover') && pass.launch && rooms.size < 200) {
          room = new Instance(pass.code, pass.launch);
          room.metrics = usage;
          rooms.set(pass.code, room);
        }
        if (!room) throw Error('Room missing');
        return { pass, room };
      },
    });
    clients.add(client);
    return {
      ...client,
      closed() {
        clients.delete(client);
        client.closed();
      },
    };
  }, options.serverRTC ?? { stun: gameStun });
  function save(room: Instance) {
    const result = room.result();
    if (result) remote.settle(result);
  }
  function remove(room: Instance) {
    rooms.delete(room.code);
    for (const client of clients) if (client.source() === room) client.kick();
    changed();
  }
  const period = 10;
  const loop = setInterval(() => {
    const now = performance.now();
    monitor.tick(now, period);
    for (const client of clients) client.refresh(now);
    for (const room of rooms.values()) {
      try {
        const ended = !!room.finished;
        const before = room.members.size;
        const assembling = room.assembling;
        const keep = room.advance(now);
        if (before !== room.members.size || assembling !== room.assembling) changed();
        if (!ended && (room.finished || !keep)) {
          save(room);
          changed();
        }
        if (!keep) remove(room);
      } catch (error) {
        console.error('Game room failed', error);
        remove(room);
      }
    }
  }, period);
  const sync = setInterval(() => {
    if (!posting && (dirty || performance.now() >= next)) void heartbeat();
  }, 1000);
  server.once('listening', () => void heartbeat());
  const close = server.close.bind(server);
  server.close = (callback) => {
    if (!stopped) {
      stopped = true;
      clearInterval(loop);
      clearInterval(sync);
      for (const done of releases.splice(0)) done();
      for (const room of rooms.values()) if (!room.finished) save(room);
      stopLinks();
      remote.close();
    }
    return close(callback);
  };
  return server;
}
