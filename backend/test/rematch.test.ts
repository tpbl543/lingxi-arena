import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleRoom as Room } from '../src/rooms/host';
import { Receiver } from '../../shared/lockstep/receiver';

function duel(quick = false) {
  const room = new Room('ABCDEFGH', { mode: 'duel', size: 2, level: 1, map: 0 }, quick);
  const join = (p: number) => {
    const seat = room.join({ readyState: 1, bufferedAmount: 0, send() {}, close() {}, terminate() {} }, p);
    seat.playerId = p + 1;
    return seat;
  };
  const a = join(0),
    b = join(1);
  for (const seat of [a, b]) room.command(seat, { type: 'lock' }, performance.now());
  room.launch();
  const vote = (s: typeof a, ready = true) => room.command(s, { type: 'rematch', ready }, performance.now());
  return { room, a, b, vote };
}

test('rematch requires fresh unanimous votes and resets settlement and reconnect state', () => {
  const { room, a, b, vote } = duel();
  const { matchId, game, timeline } = room;
  const ticket = a.ticket;
  vote(a);
  room.finished = 1;
  room.tick = 123;
  vote(b);
  vote(b, false);
  vote(a);
  vote(a);
  assert.equal(room.matchId, matchId);
  vote(b);
  assert.notEqual(room.matchId, matchId);
  assert.notEqual(room.game, game);
  assert.notEqual(room.timeline, timeline);
  assert.notEqual(a.ticket, ticket);
  assert.equal(room.tick, 0);
  assert.equal(room.finished, 0);
  assert.equal(room.started, false);
  assert.deepEqual(
    room.config.seats.map((s) => s?.p),
    [0, 1],
  );
  for (const seat of [a, b]) room.command(seat, { type: 'lock' }, performance.now());
  room.advance(room.deadline);
  assert.deepEqual(
    [...room.players],
    [
      [0, 1],
      [1, 2],
    ],
  );
});

test('a departing host invalidates votes and the remaining player can start again', () => {
  const { room, a, b, vote } = duel();
  room.finished = 1;
  vote(b);
  room.drop(a, true);
  assert.equal(room.finished, 1);
  vote(b);
  assert.equal(room.finished, 0);
  assert.equal(b.slot, 0);
  room.command(b, { type: 'lock' }, performance.now());
  room.advance(room.deadline);
  assert.deepEqual([...room.players], [[0, 2]]);
  assert.equal(room.config.seats[1], null);
});

test('unanimous competitive rematches return to draft without ranked queue privileges', () => {
  const { room, a, b, vote } = duel(true);
  room.finished = 1;
  vote(a);
  vote(b);
  assert.equal(room.finished, 0);
  assert.equal(room.started, false);
  assert.equal(room.quick, false);
  assert.equal(room.rated, false);
  assert.equal(room.listed, false);
});

for (const mode of ['tower', 'freight', 'bomb', 'duel'] as const)
  test(mode + ' 再战重置房间、重新发种子，阵营与客户端一致', () => {
    const r = new Room(
      'ABCD2345',
      { mode, size: mode === 'duel' ? 2 : mode === 'freight' ? 5 : 3, level: 1, map: 0 },
      mode === 'duel',
    );
    const boot: Uint8Array[] = [];
    const seats = [0, 1].map((i) =>
      r.join(
        {
          readyState: 1,
          bufferedAmount: 0,
          send(data) {
            if (i === 1 && data instanceof Uint8Array) boot.push(data);
          },
          close() {},
          terminate() {},
        },
        i,
      ),
    );
    seats.forEach((seat, i) => (seat.playerId = i + 1));
    for (const seat of seats) r.command(seat, { type: 'lock' }, performance.now());
    r.launch();
    const old = r.matchId,
      previous = r.game!.fighters.map((f) => f.team);
    assert.equal(r.rated, mode === 'duel');
    r.finished = 10;
    r.tick = 122;
    r.command(seats[0], { type: 'rematch', ready: true, swap: mode !== 'duel' }, 12);
    assert.equal(r.matchId, old);
    r.command(seats[1], { type: 'rematch', ready: true }, 14);
    assert.notEqual(r.matchId, old);
    assert.equal(r.tick, 0);
    assert.equal(r.finished, 0);
    assert.equal(r.quick, false);
    assert.equal(r.rated, false);
    assert.equal(r.started, false);
    for (const seat of seats) r.command(seat, { type: 'lock' }, performance.now());
    r.launch();
    assert.equal(r.players.size, 2);
    assert.equal(boot.length, 2);
    const guest = new Receiver();
    guest.decode(boot[1]);
    const next = r.game!.fighters.map((f) => f.team);
    assert.deepEqual(
      guest.replica.game!.fighters.map((f) => f.team),
      next,
    );
    if (mode !== 'duel') assert.ok(next.every((team, i) => team !== previous[i]));
    assert.deepEqual([...next].sort(), [...previous].sort());
    r.finished = 20;
    r.command(seats[1], { type: 'rematch', ready: true }, 21);
    r.command(seats[0], { type: 'rematch', ready: true }, 22);
    assert.ok(!r.started && !r.finished);
    assert.deepEqual(
      r.config.seats.slice(0, 2).map((s) => s?.p),
      [0, 1],
    );
    assert.equal(r.players.size, 0);
  });
