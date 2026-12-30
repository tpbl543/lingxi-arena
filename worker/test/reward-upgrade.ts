import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { emptyPrize, type Prize } from '../../shared/rewards';

export function testRewardUpgrade() {
  const db = new DatabaseSync(':memory:');
  const root = new URL('../migrations/', import.meta.url);
  const migrations = readdirSync(root).filter(f => f.endsWith('.sql')).sort();
  const migrate = (from: string, until: string) => {
    for (const file of migrations) {
      if (file >= from && file < until) db.exec(readFileSync(new URL(file, root), 'utf8'));
    }
  };
  const rows = (sql: string) => db.prepare(sql).all().map(row => Object.values(row));
  const first = { id: 1, name: '甲' }, second = { id: 2, name: '乙' };
  const pair = [first, second];
  const pack = { ...emptyPrize(), coins: 10, diamonds: 1, fragments: 2, power: 0, skin: 1, days: 0 };
  const trial = { ...emptyPrize(), power: 6, skin: 2, days: 3, diamonds: 2 };
  function batch(request: string, created: number, prize: Prize, targets = pair, correction: number | null = null) {
    db.prepare(`INSERT INTO reward_batches(source,created,operator,note,correction,fingerprint,recipients,targets,payload)
      VALUES(?,?,'admin','仅内部',?,'test',?,?,?) ON CONFLICT(source) DO NOTHING`)
      .run(request, created, correction, targets.length, JSON.stringify(targets), JSON.stringify({reason:request, prize}));
  }
  const claim = (player: number) => db.prepare(`UPDATE reward_progress SET claimed=55
    WHERE event=1 AND player=? AND reserved=1 AND claimed IS NULL`).run(player).changes;
  const balances = () => rows(`SELECT player,sum(coins),sum(diamonds) FROM wallet_grants GROUP BY player ORDER BY player`);
  const holdings = () => ['wallet_grants','hero_skins','skin_tickets','collection_ledger','reward_batches','reward_progress']
    .map(table => rows('SELECT * FROM ' + table + ' ORDER BY rowid'));
  try {
    migrate('0000','0027');
    db.exec(`INSERT INTO players(name,salt,verifier,created) VALUES ('甲','-','-',1),('乙','-','-',1);
      INSERT INTO wallet_grants(request,player,name,created,coins,diamonds,reason,coins_after,diamonds_after)
      VALUES('legacy',1,'甲',10,11,2,'早期发放',11,2)`);
    migrate('0027','0036');
    db.exec(`INSERT INTO personal_notifications(player,title,body,created) VALUES(1,'已有通知','另一条消息',12);
      INSERT INTO wallet_grants(request,player,name,created,coins,diamonds,reason,coins_after,diamonds_after)
      VALUES('direct',1,'甲',20,4,0,'直发',15,2)`);
    batch('旧礼包', 30, pack);
    batch('补发', 40, trial, [first], 2);
    db.prepare(`INSERT INTO reward_events(request,created,operator,config,audience,starts,ends,deadline,stock)
      VALUES('challenge',44,'admin',?,'[]',45,60,70,2)`).run(JSON.stringify({title:'挑战', prize:trial}));
    db.exec(`INSERT INTO reward_progress(event,player,played,won,delivered,reserved) VALUES(1,1,1,1,0,1),(1,2,1,1,0,1);
      INSERT INTO reward_read(player,through) VALUES(1,2)`);
    assert.equal(claim(1), 1);
    const before = holdings();
    const receipts = rows('SELECT * FROM reward_mail ORDER BY id');
    assert.deepEqual(balances(), [[1,25,7],[2,10,1]]);

    db.exec('BEGIN');
    migrate('0036','0037');
    db.exec('COMMIT');
    assert.deepEqual(holdings(), before);
    assert.deepEqual(rows('SELECT * FROM reward_receipts ORDER BY id LIMIT 5'), receipts);
    assert.deepEqual(rows(`SELECT source,coins_after,diamonds_after FROM reward_receipts WHERE source='wallet/legacy'`),
      [['wallet/legacy',11,2]]);
    assert.deepEqual(rows(`SELECT n.player,n.body,n.created,n.opened FROM personal_notifications n
      WHERE n.reward IS NOT NULL ORDER BY n.id`), [
      [1,'早期发放',10,1],[1,'直发',20,1],[1,'旧礼包',30,1],[2,'旧礼包',30,0],[1,'补发',40,0],[1,'挑战',55,0],
    ]);
    assert.deepEqual(rows('SELECT id,title,opened FROM personal_notifications WHERE reward IS NULL'), [[1,'已有通知',0]]);
    assert.deepEqual(rows(`SELECT name FROM sqlite_schema WHERE name IN
      ('reward_read','reward_mail','wallet_mail','deliver_mail','reward_import_boundary')`), []);
    assert.deepEqual(rows(`SELECT "table" FROM pragma_foreign_key_list('reward_batches') WHERE "from"='correction'`),
      [['reward_receipts']]);
    batch('旧礼包', 30, pack);
    assert.equal(claim(1), 0);
    assert.deepEqual(holdings(), before);

    // Direct, composite and challenge grants each create one notification per player.
    db.exec(`INSERT INTO wallet_grants(request,player,name,created,coins,diamonds,reason,coins_after,diamonds_after)
      VALUES('new',2,'乙',51,6,3,'新直发',16,4)`);
    batch('新礼包', 52, pack);
    batch('新礼包', 52, pack);
    assert.equal(claim(2), 1);
    assert.equal(claim(2), 0);
    assert.deepEqual(balances(), [[1,35,8],[2,26,7]]);
    assert.deepEqual(rows(`SELECT n.player,n.body,r.badge,r.days,r.coins_after,r.diamonds_after
      FROM personal_notifications n JOIN reward_receipts r ON n.reward=r.id AND n.player=r.player
      WHERE r.id>6 AND n.opened=0 AND n.title='奖励到账' ORDER BY n.id`), [
      [2,'新直发',0,0,16,4],[1,'新礼包',1,0,35,8],[2,'新礼包',1,0,26,5],[2,'挑战',0,3,26,7],
    ]);
    assert.deepEqual(rows(`SELECT player,fragments FROM collection_ledger WHERE source LIKE 'reward/%' ORDER BY player`),
      [[1,2],[2,2]]);
    assert.deepEqual(rows(`SELECT player,days FROM skin_tickets WHERE source LIKE 'reward/%'`), [[2,3]]);

    // An invalid recipient or an overflow must roll back the whole batch, including notifications.
    const paid = holdings();
    assert.throws(() => batch('改名', 56, pack, [first, {id:2,name:'旧名'}]), /reward audience changed/);
    assert.throws(() => batch('溢出', 57, {...pack, coins:Number.MAX_SAFE_INTEGER}), /reward overflow/);
    assert.deepEqual(holdings(), paid);
    assert.deepEqual(rows('SELECT count(*) FROM reward_receipts'), [[10]]);
    assert.deepEqual(rows('SELECT count(*) FROM personal_notifications WHERE reward IS NOT NULL'), [[10]]);
    assert.deepEqual(rows('PRAGMA foreign_key_check'), []);
    assert.deepEqual(rows('PRAGMA integrity_check'), [['ok']]);
  } finally {
    db.close();
  }
}
