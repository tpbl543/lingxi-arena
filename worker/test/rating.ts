import assert from 'node:assert/strict';
import type { Settlement } from '../../shared/cloud';

// A filled room has two original players, a late human, and three AI.
export async function testRating(endpoint: string, admin: string, secret: string) {
  const list = await fetch(endpoint + '/admin/api/players', { headers: { authorization: 'Bearer ' + admin } });
  const ids: number[] = (await list.json()).players.slice(0, 3).map((p: {id: number}) => p.id);
  assert.equal(ids.length, 3);
  const uuid = crypto.randomUUID(), played = Date.now();
  const game: Settlement = {
    uuid, played, seconds: 100, participants: 3, mode: 'tower',
    roster: {
      source: 'quick', capacity: 6, arena: 0, room: 'RANKTEST', reason: null, individualRating: true,
      members: [1,2,3].map(player => ({ slot: player - 1, player: ids[player - 1], power: player, takeover: +(player === 3) })),
    },
    rows: [1,2].map(id => [ids[id - 1], {
      uuid, played, mode: 'tower', power: id, arena: 0, online: 1, rank: id, won: +(id === 1),
      kills: 2, deaths: 1, assists: 0, damage: 50, mvp: +(id === 1),
    }]),
    details: [1,2].map(id => [ids[id - 1], { team: id, win: true, rated: id === 1, feat: false }]),
  };
  for (const source of ['room', 'quick', 'quick']) {
    game.roster.source = source;
    const res = await fetch(endpoint + '/internal/settle', {
      method: 'POST', headers: { authorization: 'Bearer ' + secret }, body: JSON.stringify(game),
    });
    assert.equal(res.status, source === 'room' ? 400 : 200, await res.text());
  }
  const res = await fetch(endpoint + '/admin/api/history?match=' + uuid, {
    headers: { authorization: 'Bearer ' + admin },
  });
  const { games } = await res.json();
  assert.equal(games.length, 1);
  assert.deepEqual(games[0].members.map((m: { rated: number; delta: number }) => [m.rated,m.delta]),
    [[1,40],[0,0],[null,null]]);
}
