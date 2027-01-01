import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { rehearse } from '../scripts/rehearse';

export function testBackup(file: string) {
  const db = new DatabaseSync(file);
  const dir = new URL('../migrations/', import.meta.url);
  db.exec('CREATE TABLE migrations(name TEXT PRIMARY KEY)');
  for (const name of readdirSync(dir).sort()) {
    if (!name.endsWith('.sql') || name >= '0017') continue;
    db.exec(readFileSync(new URL(name, dir), 'utf8'));
    db.prepare('INSERT INTO migrations VALUES(?)').run(name);
  }
  db.prepare("INSERT INTO players(name,salt,verifier,created) VALUES('测试迁移','salt','verifier',1)").run();
  db.prepare('INSERT INTO character_cards VALUES(0,?,?,?,1)').run("a';", 'b', 'A'.repeat(135000));
  db.prepare("INSERT INTO mode_sessions VALUES('demo','solo',1,1,5)").run();
  db.prepare(
    "INSERT INTO matches(player,uuid,played,mode,arena,power,online,won,mvp,kills,deaths,assists,damage,rank,verified) VALUES(1,'demo',1,'solo',0,1,1,1,0,1,0,0,100,1,1)",
  ).run();
  db.exec(`INSERT INTO suggestions(player,category,title,content,mode,arena,created,status)
    VALUES(1,'玩法建议','保留记录','保留旧记录的状态','lobby',-1,1,'planned')`);
  // Check the upgrade on populated tables before rehearsing the original backup.
  db.exec("INSERT INTO network_hour VALUES(10,'WS 输入','solo','demo',12,34,5,6); UPDATE network_budget SET mb=1234;");
  db.exec('BEGIN');
  db.exec(readFileSync(new URL('0030_game_servers.sql', dir),'utf8'));
  assert.equal(db.prepare('SELECT server FROM network_hour').get()?.server,1);
  assert.equal(db.prepare('SELECT mb FROM network_budget WHERE id=1').get()?.mb,1234);
  db.exec("INSERT INTO network_hour VALUES(2,10,'WS 输入','solo','demo',77,33,3,3)");
  assert.equal(db.prepare('SELECT sum(up) bytes FROM network_hour').get()?.bytes,89);
  db.exec('ROLLBACK');
  db.exec('BEGIN');
  db.exec(readFileSync(new URL('0020_suggestions.sql', dir), 'utf8'));
  assert.deepEqual(db.prepare('SELECT id,player,status FROM suggestions').all().map(r => Object.values(r)),
    [[1,1,'planned']]);
  assert.equal(db.prepare(`INSERT INTO suggestions(category,title,content,mode,arena,created)
    VALUES('其他','新增记录','由管理员创建','lobby',-1,2)`).run().lastInsertRowid, 2);
  db.exec(readFileSync(new URL('0038_suggestion_status_time.sql', dir), 'utf8'));
  assert.deepEqual(db.prepare('SELECT id,status,mode,arena,status_updated FROM suggestions ORDER BY id')
    .all().map(row => Object.values(row)), [[1,'planned','lobby',-1,null], [2,'new','lobby',-1,null]]);
  assert.equal(db.prepare('PRAGMA foreign_key_check').get(), undefined);
  db.exec('ROLLBACK');
  db.close();
  const counts = rehearse(file);
  for (const table of ['suggestions', 'matches', 'players', 'game_history', 'game_members', 'character_cards'])
    assert.equal(counts[table], 1);
}
