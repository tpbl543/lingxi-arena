import { fork, type ChildProcess } from 'node:child_process';
import type { GameHeartbeat } from '../../../shared/cloud';
import { validBuild, versionHistoryLimit, type HeartbeatReply, type HomeStatus, type Release } from '../../../shared/releases';
import { control, type GameOptions } from '../game/control';
import { aggregate } from './aggregate';
import { gateway } from './gateway';
import { trustedKeys, verifyTarget } from './release';
import { releaseStore } from './store';

type Options = Pick<GameOptions, 'url' | 'secret' | 'outbox'> & {
  dir: string;
  initial: string;
  key: string;
  env: NodeJS.ProcessEnv;
};
type Slot = {
  id: string;
  child: ChildProcess;
  port: number;
  beat?: GameHeartbeat;
  serial?: number;
  kick: Set<number>;
  ready: boolean;
  served: boolean;
  started: number;
  last: number;
  retireAt?: number;
};
type Sample = Slot & { beat: GameHeartbeat };
type Candidate = { id: string; rollback: boolean; release?: Release };

export function manager(options: Options) {
  trustedKeys(options.key);
  const files = releaseStore(options.dir, options.initial, options.key);
  const { journal } = files;
  const remote = control(options);
  const slots = new Map<string, Slot>();
  let state: HomeStatus['state'] = 'starting';
  let candidate: Candidate | undefined;
  let stopped = false, sending = false, dirty = true, probing = false, retry = 0, check = 0;
  let acknowledged: HomeStatus['history'][number] | undefined;
  let lastReport = 0, restartAt = 0;
  function record(code: HomeStatus['state'], id: string, from = journal.active) {
    state = code;
    journal.history.unshift({ state, from, id, at: Date.now() });
    journal.history.length = Math.min(versionHistoryLimit, journal.history.length);
    try { files.save(); }
    catch { console.warn('无法保存更新记录，请检查目录权限和可用空间'); }
    dirty = true;
    console.log('[家庭服]', code, id.slice(0, 12));
  }
  function send(slot: Slot, message: object) {
    if (slot.child.connected) slot.child.send(message, () => {});
  }
  function stop(slot: Slot) {
    slots.delete(slot.id);
    slot.child.kill('SIGTERM');
    const timeout = setTimeout(() => slot.child.kill('SIGKILL'), 6000);
    timeout.unref();
    return new Promise<void>(resolve => slot.child.once('exit', () => { clearTimeout(timeout); resolve(); }));
  }
  function fail(id: string) {
    if (candidate?.id === id) candidate = undefined;
    retry = Date.now() + 120000;
    record('failed', id);
  }
  function spawn(id: string) {
    if (slots.has(id)) return;
    const child = fork(files.prepare(id), [], {
      execArgv: [],
      env: {
        ...options.env, GAME_GENERATION: id, GAME_OUTBOX: options.outbox, GAME_SECRET: options.secret,
        CONTROL_URL: options.url, HOST: '127.0.0.1', PORT: '0', ARENA_SIGNING_KEY: undefined, ARENA_CI_SIGNING_KEY: undefined,
      },
    });
    const slot: Slot = { id, child, port: 0, ready: false, served: id === journal.active, started: Date.now(), last: Date.now(), kick: new Set() };
    slots.set(id, slot);
    child.on('message', (message: { port?: number; serial?: number; beat?: GameHeartbeat }) => {
      if (slots.get(id) !== slot) return;
      if (message.port) slot.port = message.port;
      if (message.beat && message.serial) {
        slot.beat = message.beat;
        slot.serial = message.serial;
        slot.last = Date.now();
        dirty = true;
      }
    });
    child.once('error', () => console.warn('家庭服子进程启动失败'));
    child.once('exit', () => {
      if (stopped || slots.get(id) !== slot) return;
      slots.delete(id);
      fail(id);
      if (journal.active !== id) return;
      // Restart the exact version if rollback would change the simulation.
      const previous = journal.previous && slots.get(journal.previous);
      if (previous && previous.ready && previous.beat?.rules === slot.beat?.rules) switchTo(previous, true);
      else restartAt = Date.now() + 3000;
    });
  }
  function switchTo(slot: Slot, rollback: boolean, issued = 0) {
    const old = journal.active;
    if (old !== slot.id) journal.previous = old;
    journal.active = slot.id;
    slot.served = true;
    journal.issued = Math.max(journal.issued, issued);
    candidate = undefined;
    for (const other of slots.values()) {
      // Retirement starts only once the lobby acknowledges this routing change.
      other.retireAt = undefined;
      send(other, { retiring: other !== slot });
    }
    record(rollback ? 'rollback' : 'ready', slot.id, old);
  }
  async function inspect(slot: Sample) {
    if (probing || !slot.port || slot.ready) return;
    probing = true;
    try {
      const res = await fetch('http://127.0.0.1:' + slot.port + '/healthz', { signal: AbortSignal.timeout(2000) });
      if (!res.ok || !(await res.json()).ok || stopped || slots.get(slot.id) !== slot) return;
      slot.ready = true;
      if (slot.id === journal.active) record('ready', slot.id);
      else dirty = true;
    } catch {
      // Its first heartbeat can still be in flight. Never promote on timeout.
    } finally { probing = false; }
  }
  async function update(reply: HeartbeatReply, active: Sample) {
    const { policy, target } = reply;
    const manual = !!policy?.check && check !== policy.check;
    if (policy?.check) check = policy.check;
    const rollback = policy?.rollback;
    const id = rollback ?? target?.id;
    if (id !== undefined && !validBuild(id)) return;
    if (candidate && (candidate.id !== id || (policy?.paused && !rollback))) {
      const aborted = slots.get(candidate.id);
      if (aborted && !aborted.served) void stop(aborted);
      candidate = undefined;
      record('ready', active.id);
    }
    if (!id || !active.ready || (policy?.paused && !rollback) || (!manual && Date.now() < retry)) return;
    if (id === journal.active) {
      // Advance the replay boundary even on a fresh installation whose
      // bootstrap is already the published build. No restart is needed.
      if (!rollback && target && target.issued > journal.issued) {
        try {
          verifyTarget(target, options.key);
          journal.issued = target.issued;
          files.save();
        } catch { fail(id); }
      }
      return;
    }
    if (candidate) {
      const slot = slots.get(id);
      if (!slot?.ready || !slot.beat) return;
      if (slot.beat.rules !== (candidate.release?.rules ?? active.beat.rules)) {
        if (!slot.served) void stop(slot);
        return fail(id);
      }
      return switchTo(slot, candidate.rollback, candidate.release?.issued);
    }
    if (slots.size >= 3 && !slots.has(id)) return;
    if (rollback && rollback !== journal.previous) return;
    const item: Candidate = { id, rollback: !!rollback, release: rollback ? undefined : target };
    try {
      if (!rollback && target) {
        verifyTarget(target, options.key);
        if (target.issued < journal.issued) throw Error('版本过期');
      }
      candidate = item;
      if (target && !rollback && !slots.has(id)) {
        record('downloading', id);
        const file = await remote.download(id);
        if (stopped || item !== candidate) return;
        if (file.id !== id || file.signature !== target.signature) throw Error('版本清单已变化');
        files.install(file);
      }
      record('starting', id);
      spawn(id);
    } catch {
      if (!stopped && (!candidate || item === candidate)) fail(id);
    }
  }
  async function report(active: Sample) {
    sending = true;
    dirty = false;
    const live = [...slots.values()].filter((s): s is Sample => !!s.beat);
    const sent = new Map(live.filter(s => s.serial).map(s => [s.id, s.serial!]));
    const others = live.filter(s => s !== active);
    // Bootstrap once, then include only unacknowledged events and at least the latest status.
    const latest = journal.history[0];
    const cursor = acknowledged ? journal.history.indexOf(acknowledged) : -1;
    const history = journal.history.slice(0, cursor < 0 ? undefined : Math.max(1, cursor));
    const managed: HomeStatus = {
      active: active.id, accepting: active.ready && Date.now() - active.last < 90000, previous: journal.previous, state, pending: remote.pending(),
      draining: others.reduce((n, s) => n + s.beat.rooms.length, 0), history,
    };
    const data = aggregate(active, others, new Set(sent.keys()), managed);
    let reply: HeartbeatReply | undefined;
    try {
      reply = await remote.heartbeat(data);
      if (stopped) return;
      acknowledged = latest;
      lastReport = Date.now();
      for (const s of live) {
        for (const id of reply.kick) s.kick.add(id);
        if (s !== active && s.id !== candidate?.id && !s.retireAt)
          s.retireAt = Date.now() + 65000;
      }
      if (slots.get(active.id) === active && active.id === journal.active) void update(reply, active);
    } catch {
      if (!stopped) console.warn('控制服务暂不可用，保留当前对局');
    } finally {
      for (const s of live) {
        if (!s.serial || s.serial !== sent.get(s.id)) continue;
        send(s, { serial: s.serial, reply: reply && { origins: reply.origins, kick: [...s.kick] } });
        if (reply) s.kick.clear();
        s.serial = undefined;
      }
      sending = false;
    }
  }
  function tick() {
    const now = Date.now();
    if (stopped) return;
    if (!slots.has(journal.active) && now >= restartAt) {
      try { spawn(journal.active); }
      catch {
        restartAt = now + 30000;
        fail(journal.active);
      }
    }
    const active = slots.get(journal.active);
    for (const s of slots.values()) {
      if (!s.ready && s.beat) void inspect(s as Sample);
      if (!s.ready && s !== active && now - s.started > 30000) {
        stop(s);
        fail(s.id);
      } else if (s !== active && s.id !== candidate?.id && s.retireAt && now >= s.retireAt &&
          !s.beat?.rooms.length && !s.serial && !remote.pending() && !sending) {
        void stop(s);
        try { files.clean(slots.keys()); }
        catch { console.warn('历史版本文件未清理，下一次退出旧版本时重试'); }
        dirty = true;
      }
    }
    if (active?.beat && !sending && dirty) void report(active as Sample);
  }
  const publicServer = gateway(id => {
    const s = slots.get(id ?? journal.active);
    return s?.ready && Date.now() - s.last < 90000 && (id || Date.now() - lastReport < 90000) ? s.port : undefined;
  });
  publicServer.once('listening', () => {
    try { spawn(journal.active); }
    catch {
      journal.active = files.original;
      delete journal.previous;
      spawn(journal.active);
    }
  });
  const loop = setInterval(tick, 200);
  const retryOutbox = setInterval(() => { if (!stopped) void remote.drain(); }, 1000);
  async function close() {
    if (stopped) return;
    stopped = true;
    clearInterval(loop);
    clearInterval(retryOutbox);
    const closing = [...slots.values()].map(stop);
    publicServer.close();
    remote.close();
    await Promise.all(closing);
  }
  return { server: publicServer, close };
}
