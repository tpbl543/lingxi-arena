-- Keep receipt IDs stable. SQLite also retargets the correction foreign key
-- and the two existing producers (deliver_batch and reward_claim).
DROP TRIGGER wallet_mail;
DROP TRIGGER deliver_mail;
DROP INDEX reward_mail_owner;
ALTER TABLE reward_mail RENAME TO reward_receipts;
CREATE INDEX reward_receipts_owner ON reward_receipts(player,id DESC);

ALTER TABLE personal_notifications ADD COLUMN reward INTEGER REFERENCES reward_receipts(id);
CREATE UNIQUE INDEX notification_reward ON personal_notifications(reward) WHERE reward IS NOT NULL;

-- Wallet grants from before 0027 had no receipt or unread flag. Import their
-- original amounts and balances as history while all payout triggers are off.
-- dispatch/* already points back to the originating grant or challenge.
CREATE TABLE reward_import_boundary AS SELECT coalesce(max(id),0) last_id FROM reward_receipts;
INSERT INTO reward_receipts(player,source,created,reason,coins,diamonds,coins_after,diamonds_after)
  SELECT g.player,'wallet/'||g.request,g.created,g.reason,g.coins,g.diamonds,g.coins_after,g.diamonds_after
  FROM wallet_grants g
  WHERE g.request NOT LIKE 'dispatch/%' AND NOT EXISTS (
    SELECT 1 FROM reward_receipts r WHERE r.source='wallet/'||g.request AND r.player=g.player
  ) ORDER BY g.id;

-- Preserve prior read state per recipient. Keep older wallet-only rows read.
-- The notification reader resolves the actual prize from its linked receipt.
INSERT INTO personal_notifications(player,reward,title,body,created,opened)
  SELECT r.player,r.id,'奖励到账',r.reason,r.created,
    r.id>(SELECT last_id FROM reward_import_boundary) OR r.id<=coalesce(s.through,0)
  FROM reward_receipts r LEFT JOIN reward_read s ON s.player=r.player
  ORDER BY r.created,r.id;
DROP TABLE reward_import_boundary;
DROP TABLE reward_read;

-- Direct wallet grants are already paid. Internal currency entries made by
-- a composite grant must never create a second receipt.
CREATE TRIGGER wallet_receipt AFTER INSERT ON wallet_grants
WHEN NEW.request NOT LIKE 'dispatch/%' BEGIN
  INSERT INTO reward_receipts(player,source,created,reason,coins,diamonds,coins_after,diamonds_after)
    VALUES(NEW.player,'wallet/'||NEW.request,NEW.created,NEW.reason,NEW.coins,NEW.diamonds,
           NEW.coins_after,NEW.diamonds_after);
END;

-- This trigger needs only immutable receipt fields, so its order relative to
-- payout does not matter. An aborted payout rolls the notification back too.
CREATE TRIGGER notify_reward AFTER INSERT ON reward_receipts BEGIN
  INSERT INTO personal_notifications(player,reward,title,body,created)
    VALUES(NEW.player,NEW.id,'奖励到账',NEW.reason,NEW.created);
END;

CREATE TRIGGER apply_reward AFTER INSERT ON reward_receipts WHEN NEW.source NOT LIKE 'wallet/%' BEGIN
  INSERT INTO wallet_grants(request,player,name,created,coins,diamonds,reason,coins_after,diamonds_after)
    SELECT 'dispatch/'||NEW.id,p.id,p.name,NEW.created,NEW.coins,NEW.diamonds,NEW.reason,
      NEW.coins + (SELECT total(coins) FROM journeys WHERE player=p.id)
       + (SELECT total(coins) FROM wallet_grants WHERE player=p.id)
       + (SELECT total(coins) FROM collection_ledger WHERE player=p.id)
       - (SELECT total(coins) FROM purchases WHERE player=p.id),
      NEW.diamonds + (SELECT total(diamonds) FROM journeys WHERE player=p.id)
       + (SELECT total(diamonds) FROM wallet_grants WHERE player=p.id)
       + (SELECT total(diamonds) FROM collection_ledger WHERE player=p.id)
       - (SELECT total(diamonds) FROM purchases WHERE player=p.id)
    FROM players p WHERE p.id=NEW.player AND (NEW.coins>0 OR NEW.diamonds>0);
  UPDATE reward_receipts SET (coins_after,diamonds_after) =
    (SELECT coins_after,diamonds_after FROM wallet_grants WHERE request='dispatch/'||NEW.id)
    WHERE id=NEW.id AND (NEW.coins>0 OR NEW.diamonds>0);
  SELECT RAISE(ABORT,'reward overflow') WHERE EXISTS (
    SELECT 1 FROM reward_receipts WHERE id=NEW.id AND max(coins_after,diamonds_after)>9007199254740991);
  INSERT INTO collection_ledger(player,source,created,fragments)
    SELECT NEW.player,'reward/'||NEW.id,NEW.created,NEW.fragments WHERE NEW.fragments>0;
  INSERT INTO skin_tickets(player,source,skin,power,days)
    SELECT NEW.player,'reward/'||NEW.id,NEW.skin,NEW.power,NEW.days WHERE NEW.days>0;
  UPDATE reward_receipts SET badge=1 WHERE id=NEW.id AND NEW.days=0 AND NEW.skin>0 AND EXISTS (
    SELECT 1 FROM hero_skins WHERE player=NEW.player AND power=NEW.power AND skin=NEW.skin);
  INSERT INTO hero_skins(player,power,skin,acquired)
    SELECT NEW.player,NEW.power,NEW.skin,NEW.created WHERE NEW.skin>0 AND NEW.days=0
    AND NOT EXISTS (SELECT 1 FROM hero_skins WHERE player=NEW.player AND power=NEW.power AND skin=NEW.skin);
END;
