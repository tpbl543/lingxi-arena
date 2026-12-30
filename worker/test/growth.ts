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
    const ladders = db.prepare('SELECT * FROM mode_seasons ORDER BY season,mode');
    const snapshot = ladders.all();
    const grants = db.prepare('SELECT * FROM experience_log ORDER BY uuid');
    const log = grants.all();
    const experience = db.prepare('SELECT experience FROM players WHERE id=1');
    assert.equal(log.length, 5);
    assert.equal(experience.get()?.experience, 50);
    db.exec(readFileSync(new URL('0035_experience_adjustments.sql', root), 'utf8'));
    assert.equal(experience.get()?.experience, 50);
    db.exec(`INSERT INTO rank_adjustments(request,player,name,season,mode,created,operator,reason,delta,previous,points)
      VALUES('xp',1,'test','2027 · S1','experience',2,'test','test',123,50,173)`);
    assert.equal(experience.get()?.experience, 173);
    assert.deepEqual(grants.all(), log);
    assert.equal(db.prepare('SELECT count(*) n FROM rank_adjustments WHERE mode IS NULL').get()?.n, 1);
    assert.deepEqual(ladders.all(), snapshot);
    db.exec(readFileSync(new URL('0037_dispatch_ratings.sql', root), 'utf8'));
    assert.deepEqual(ladders.all(), snapshot);
    db.exec(`INSERT INTO rank_adjustments(request,player,name,season,mode,created,operator,reason,delta,previous,points)
      VALUES('new-mode',1,'test','2027 · S1','dispatch',3,'test','test',30,0,30)`);
    assert.equal(db.prepare("SELECT points FROM mode_seasons WHERE mode='dispatch'").get()?.points, 30);
    assert.equal(experience.get()?.experience, 173);
    assert.throws(() => db.exec("INSERT INTO mode_seasons VALUES(1,'2027 · S1','unknown',0,0,0)"));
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
    ['city','casual',0,3], ['freight','casual',0,3], ['tower','casual',0,3], ['bomb','casual',0,3],
    ['spy','room',0,0], ['solo','casual',1,0], ['solo','aborted',0,0],
  ] as const) {
    const uuid = crypto.randomUUID();
    const game: Settlement = {
      uuid, played:Date.now(), seconds:200, participants:1, mode, rows:[], details:[],
      roster:{ room:'GRPWTEST', arena:mode === 'gift' ? 9 : mode === 'city' ? 10 : 0,
        capacity:mode === 'freight' ? 10 : mode === 'solo' || mode === 'gift' ? 8 : 6, reason:null,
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

export async function testShortDuel(endpoint: string, origin: string, secret: string) {
  const api = createAccountClient(endpoint + '/profile', (url, init) => fetch(url, { ...init, headers: { origin } }));
  const user = { name: '测试管理员', key: 'a'.repeat(64) };
  const make = (legacy = false): Settlement => {
    const uuid = crypto.randomUUID(), played = Date.now();
    return {
      uuid, played, seconds: 14, mode: 'duel', participants: 2, duel: { a: 1, b: 2, result: -1 },
      roster: { source: 'quick', individualRating: true, capacity: 2, room: 'DUELTEST', arena: 0, reason: null,
        members: [1, 2].map(player => ({ slot: 2 - player, player, power: player, takeover: 0 })) },
      rows: [1, 2].map(id => [id, {
        uuid, played, mode: 'duel', arena: 0, power: id, online: 1, won: id - 1, rank: 3 - id,
        kills: id - 1, deaths: 2 - id, damage: id * 60, assists: 0, mvp: id - 1,
      }]),
      details: [1, 2].map(id => [id, { team: 2 - id, feat: false, rated: true, win: id === 2,
        journey: legacy ? undefined : { skin: 2, gifts: 0, dodges: 1, reversals: 0 } }]),
    };
  };
  const post = async (game: Settlement, status = 200) => {
    const r = await fetch(endpoint + '/internal/settle', { method: 'POST',
      headers: { authorization: 'Bearer ' + secret }, body: JSON.stringify(game) });
    assert.equal(r.status, status, await r.text());
  };
  const invalid = make();
  await post({ ...invalid, duel: undefined }, 400);
  await post({ ...invalid, duel: { a: 1, b: 2, result: 1 } }, 400);
  await post({ ...invalid, seconds: 0 }, 400);
  invalid.rows[0][1].damage = 0;
  await post(invalid, 400);
  let experience = (await api.call(user, 'career')).experience;
  for (const game of [make(), make(true), { ...make(true), seconds: 45 }]) {
    await Promise.all([post(game), post(game)]);
    const receipt = await api.call(user, 'rewards', { resultId: game.uuid });
    assert.equal(receipt.last?.uuid, game.uuid);
    experience += 10;
    assert.equal(receipt.experience, experience);
    assert.equal(receipt.income?.details?.base, 8);
    if (game.details[0][1].journey) assert.ok(receipt.income.details.skinPercent > 0);
  }
  const idle = make(true);
  idle.rows[0][1].damage = 0;
  await post(idle);
  const reply = await api.call(user, 'rewards', { resultId: idle.uuid });
  assert.equal(reply.last?.uuid, idle.uuid);
  assert.equal(reply.income, undefined);
}
