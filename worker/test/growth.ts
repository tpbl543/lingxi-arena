import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createAccountClient } from '../../frontend/src/account-client';
import type { Settlement } from '../../shared/cloud';

// Old deltas were clipped against the combined score. Compare to a fresh
// playback that starts each mode at zero and never imports the old manual grant.
export function testReplay() {
  const db = new DatabaseSync(':memory:');
  const root = new URL('../migrations/', import.meta.url);
  try {
    for (const file of readdirSync(root).sort()) {
      if (file.endsWith('.sql') && file < '0034') db.exec(readFileSync(new URL(file, root), 'utf8'));
    }
    db.exec(`INSERT INTO players(name,salt,verifier,created) VALUES ('test','-','-',1);
      INSERT INTO rank_adjustments(request,player,name,season,created,operator,reason,delta,previous,points)
      VALUES('manual',1,'test','2026 · S4',1,'test','test',900,0,900)`);
    const insert = db.prepare(`INSERT INTO matches
      (uuid,played,mode,player,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,verified,rated,silver)
      VALUES(?,?,?,1,0,1,1,?,?,0,0,0,0,1,1,?,?)`);
    const t = Date.parse('2027-01-01T00:00:00+08:00');
    insert.run('a', t-3,'duel',0,0,1,0);
    insert.run('b', t-2,'duel',1,1,1,0);
    insert.run('c', t-2,'tower',1,0,1,0);
    insert.run('d', t-2,'duel',0,0,1,1);
    insert.run('e', t-1,'duel',1,0,0,0);
    insert.run('f', t,'duel',0,0,1,0);
    insert.run('g', t,'solo',1,1,1,0);
    db.exec(readFileSync(new URL('0034_mode_ratings.sql', root), 'utf8'));
    assert.deepEqual(db.prepare('SELECT season,mode,points,peak,games FROM mode_seasons ORDER BY season,mode')
      .all().map(row => Object.values(row)), [
      ['2026 · S4','duel',30,40,3], ['2026 · S4','tower',30,30,1], ['2027 · S1','duel',0,0,1],
    ]);
    assert.equal(db.prepare('SELECT count(*) n FROM rank_adjustments WHERE mode IS NULL').get()?.n,1);
    assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined);
  } finally { db.close(); }
}

export async function testGrowth(endpoint: string, origin: string, secret: string) {
  const api = createAccountClient(endpoint + '/profile', (url, init) => fetch(url, { ...init, headers:{origin} }));
  const user = { name: '测试管理员', key: 'a'.repeat(64) };
  const before = await api.call(user, 'career');
  assert.equal(before.experience, 10, 'one official duel, custom games and direct reports excluded');
  const settle = async (game: Settlement) => {
    const r = await fetch(endpoint + '/internal/settle', { method: 'POST',
      headers: { authorization:'Bearer ' + secret }, body: JSON.stringify(game) });
    assert.equal(r.status,200,await r.text());
  };
  let expected = before.experience;
  for (const [mode,source,takeover,gain] of [
    ['solo','casual',0,3], ['gift','casual',0,3], ['spy','casual',0,3],
    ['spy','room',0,0], ['solo','casual',1,0], ['solo','aborted',0,0],
  ] as const) {
    const uuid = crypto.randomUUID();
    const game: Settlement = {
      uuid, played:Date.now(), seconds:200, participants:1, mode, rows:[], details:[],
      roster:{ room:'GRPWTEST', arena:mode === 'gift' ? 9 : 0, capacity:8, reason:null,
        source, individualRating:true, members:[{ slot:0, player:1, power:0, takeover }] },
    };
    await Promise.all([settle(game),settle(game)]);
    expected += gain;
    const reply = await api.call(user,'rewards',{resultId:uuid});
    assert.equal(reply.experience, expected);
    assert.equal(reply.receipt?.gain, gain);
    assert.equal(reply.receipt?.mode, mode);
    assert.equal(reply.last, undefined);
  }
  assert.deepEqual((await api.call(user, 'career')).seasons, before.seasons);
}
