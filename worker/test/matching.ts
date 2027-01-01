import assert from 'node:assert/strict';
import { competitiveLevel, fillAfterMs, searchRadius } from '../../shared/matchmaking';
import { LEVELS } from '../../shared/powers';
import { plain } from '../../shared/festival';
import { accepts, matchWaiting } from '../src/lobby/matching';
import { addMember, countdown, directory, draft, launch, pickRoom, removeMember, swap, type Member } from '../src/lobby/draft';

export function testMatching() {
  const options = { mode: 'tower', size: 3, map: 0, level: 3 } as const;
  const player = (id: number, points = 0) => ({
    id,
    name: '玩家' + id,
    mastery: [],
    points,
    crystals: 0,
    look: plain(),
  });
  const begin = (id: number, points: number, p: number, now = 0) => {
    const r = draft('TEST' + id, options, true, false);
    addMember(r, player(id, points), false, p, now);
    r.config.seats[0]!.locked = true;
    countdown(r, now);
    return r;
  };
  {
    const r = draft('ARCHER', options, false, false);
    addMember(r, player(21), false, 13);
    addMember(r, player(22), false, 0);
    const archer = addMember(r, player(23), false, 22);
    assert.equal(archer.slot, 3);
    assert.equal(swap(r, archer), false);
    assert.equal(archer.slot, 3);
    const group = begin(24, 0, 13);
    addMember(group, player(25), false, 1, 0);
    const second = begin(26, 0, 22, 10);
    matchWaiting([group, second], 20);
    assert.equal(group.config.seats[3]?.p, 22);
  }
  assert.deepEqual([0, 4999, 5000, 9999, 10000, 30000, 60000].map(searchRadius), [0, 0, 1, 1, 2, 6, 6]);
  assert.deepEqual(
    [0, 100, 200, 300, 400, 500, 600, 9999].map((p) => LEVELS[competitiveLevel([p])].name),
    ['入门', '新手', '新手', '普通', '普通', '普通', '困难', '困难'],
  );
  for (const mode of ['tower', 'city', 'dispatch'] as const) {
    assert.deepEqual(
      [0, 100, 200, 300, 400, 500, 600, 9999].map(p => LEVELS[competitiveLevel([p], mode)].name),
      ['入门', '新手', '普通', '普通', '困难', '困难', '极限', '极限'],
    );
    assert.equal(competitiveLevel([600, 599], mode), 2);
    assert.equal(competitiveLevel([0, 600, 600], mode), 3);
  }
  assert.equal(competitiveLevel([600, 599]), 1);
  assert.equal(competitiveLevel([100, 110, 9000]), 0);
  for (const mode of ['solo', 'gift', 'spy'] as const) {
    for (const points of [[0], [900], [0, 600, 800]]) {
      assert.equal(LEVELS[competitiveLevel(points, mode)].name, '新手');
    }
  }
  const a = begin(1, 310, 0),
    b = begin(2, 420, 1, 500);
  const first = a.members[0],
    second = b.members[0];
  assert.equal(pickRoom([a, b], options, false, player(3, 499)), b);
  assert.equal(pickRoom([a, b], options, false, player(3, 500)), undefined);
  assert(!accepts(a, 410, 4999));
  assert(accepts(a, 410, 5000));
  assert.equal(matchWaiting([a, b], 5499).at, 5500);
  assert.equal(b.members.length, 1);
  const { changed, at } = matchWaiting([b, a], 5500);
  assert.equal(at, fillAfterMs);
  assert.equal(changed.size, 2);
  assert.equal(b.members.length, 0);
  assert.deepEqual(a.members, [first, second]);
  assert.equal(a.config.seats[1]?.locked, true);
  assert.equal(second.queuedAt, 500);
  assert.equal(pickRoom([a], options, false, player(3, 300)), undefined);
  countdown(a, fillAfterMs - 1);
  assert.equal(a.deadline, 0);
  countdown(a, fillAfterMs);
  assert.equal(a.deadline, fillAfterMs + 5000);
  assert(!accepts(a, 310, fillAfterMs + 1));
  removeMember(a, first);
  countdown(a, fillAfterMs + 1);
  assert.equal(a.deadline, 0);
  assert.equal(matchWaiting([a], fillAfterMs + 1).at, fillAfterMs + 500);
  const c = begin(3, 600, 2),
    d = begin(4, 1, 2, 10);
  assert.equal(matchWaiting([c, d], 30000).at, 30010);
  countdown(c, 30000);
  assert.equal(c.deadline, 35000);
  matchWaiting([c, d], 30010);
  assert.equal(c.deadline, 0);
  assert.equal(c.config.seats[0]?.locked, true);
  assert.equal(c.members[1].reselect, true);
  assert.equal(c.members[1].lockUntil, 90010);
  assert.equal(c.config.seats[1]?.p, null);
  countdown(c, 30010);
  assert.equal(c.config.level, 1);
  c.members[1].awayUntil = 55500;
  countdown(c, 30011);
  assert.equal(c.config.level, 3);
  delete c.members[1].awayUntil;
  removeMember(c, c.members[0]);
  countdown(c, 30012);
  assert.equal(c.config.level, 4);
  const ready = begin(31, 100, 0),
    waiting = begin(32, 100, 1, 20000),
    late = begin(33, 100, 2, 30001);
  countdown(ready, 30000);
  matchWaiting([ready, waiting, late], 30002);
  assert.deepEqual(ready.members.map(m => m.player.id), [31, 32]);
  assert.equal(late.members.length, 1);
  const x = begin(5, 210, 3),
    y = begin(6, 305, 4);
  for (let i = 1; i < 4; i++) {
    addMember(x, player(10 + i, 220), false, 4 + i, i);
    addMember(y, player(20 + i, 320), false, 8 + i, i);
  }
  matchWaiting([x, y], 6000);
  assert.deepEqual([x.members.length, y.members.length], [6, 2]);
  for (const room of [x, y]) {
    assert(room.config.seats[0]);
    assert.equal(new Set(room.members.map((m) => m.slot)).size, room.members.length);
    for (const m of room.members) assert.equal(room.config.seats[m.slot]?.name, m.player.name);
  }
  const custom = draft('TEST8', options, false, false);
  addMember(custom, player(8), false, 11, 0);
  countdown(custom, 1000);
  assert.equal(custom.config.level, 3);
  for (const assisted of [false, true]) {
    const casual = draft('TEST7', { ...options, level: 0, casual: true }, true, assisted);
    addMember(casual, player(7, 900), assisted, 10, 0);
    countdown(casual, 500);
    assert.equal(casual.config.level, 3);
    assert.equal(directory(casual)[0].level, 3);
    matchWaiting([c, casual, custom], 45000);
    assert.equal(c.members.length, 1);
    const low: Member = addMember(casual, player(9), assisted, 11, 500);
    for (const seat of casual.config.seats) if (seat) seat.locked = true;
    countdown(casual, 1000);
    assert.equal(casual.config.level, 1);
    assert.equal(casual.deadline, 6000);
    assert.equal(launch(casual, 'test').config.level, 1);
    low.awayUntil = 10000;
    countdown(casual, 1500);
    assert.equal(casual.deadline, 0);
    assert.equal(casual.config.level, 3);
    delete low.awayUntil;
    countdown(casual, 2000);
    assert.equal(casual.config.level, 1);
    removeMember(casual, casual.members[0]);
    countdown(casual, 2500);
    assert.equal(casual.config.level, 4);
  }
}
