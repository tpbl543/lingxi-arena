-- No historical grant is re-applied or presented as a new reward.
CREATE TABLE reward_mail (
  id INTEGER PRIMARY KEY,
  player INTEGER NOT NULL REFERENCES players(id),
  source TEXT NOT NULL,
  created INTEGER NOT NULL,
  reason TEXT NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0 CHECK(coins >= 0),
  diamonds INTEGER NOT NULL DEFAULT 0 CHECK(diamonds >= 0),
  fragments INTEGER NOT NULL DEFAULT 0 CHECK(fragments >= 0),
  power INTEGER,
  skin INTEGER NOT NULL DEFAULT 0 CHECK(skin BETWEEN 0 AND 3),
  days INTEGER NOT NULL DEFAULT 0 CHECK(days BETWEEN 0 AND 30),
  badge INTEGER NOT NULL DEFAULT 0,
  coins_after INTEGER,
  diamonds_after INTEGER,
  UNIQUE(source,player),
  CHECK ((skin=0 AND power IS NULL AND days=0) OR
    (skin>0 AND power IS NOT NULL AND power BETWEEN 0 AND 24 AND (days=0 OR skin<=2)))
) STRICT;
CREATE INDEX reward_mail_owner ON reward_mail(player,id DESC);
CREATE TABLE reward_read (
  player INTEGER PRIMARY KEY REFERENCES players(id),
  through INTEGER NOT NULL
) STRICT;
CREATE TABLE reward_batches (
  source TEXT PRIMARY KEY, created INTEGER NOT NULL,
  operator TEXT NOT NULL, note TEXT NOT NULL, correction INTEGER REFERENCES reward_mail(id),
  fingerprint TEXT NOT NULL, recipients INTEGER NOT NULL, targets TEXT NOT NULL, payload TEXT NOT NULL
) STRICT;
-- Keep the existing single-account and list wallet writer as a first-class
-- source. A dispatch paid by the mailbox already has a receipt.
CREATE TRIGGER wallet_mail AFTER INSERT ON wallet_grants
WHEN NEW.request NOT LIKE 'dispatch/%' BEGIN
  INSERT INTO reward_mail(player,source,created,reason,coins,diamonds,coins_after,diamonds_after)
    VALUES(NEW.player,'wallet/'||NEW.request,NEW.created,NEW.reason,NEW.coins,NEW.diamonds,
           NEW.coins_after,NEW.diamonds_after);
END;
CREATE TRIGGER deliver_mail AFTER INSERT ON reward_mail WHEN NEW.source NOT LIKE 'wallet/%' BEGIN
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
  UPDATE reward_mail SET (coins_after,diamonds_after) =
    (SELECT coins_after,diamonds_after FROM wallet_grants WHERE request='dispatch/'||NEW.id)
    WHERE id=NEW.id AND (NEW.coins>0 OR NEW.diamonds>0);
  SELECT RAISE(ABORT,'reward overflow') WHERE EXISTS (
    SELECT 1 FROM reward_mail WHERE id=NEW.id AND max(coins_after,diamonds_after)>9007199254740991);
  INSERT INTO collection_ledger(player,source,created,fragments)
    SELECT NEW.player,'mail/'||NEW.id,NEW.created,NEW.fragments WHERE NEW.fragments>0;
  INSERT INTO skin_tickets(player,source,skin,power,days)
    SELECT NEW.player,'mail/'||NEW.id,NEW.skin,NEW.power,NEW.days WHERE NEW.days>0;
  UPDATE reward_mail SET badge=1 WHERE id=NEW.id AND NEW.days=0 AND NEW.skin>0 AND EXISTS (
    SELECT 1 FROM hero_skins WHERE player=NEW.player AND power=NEW.power AND skin=NEW.skin);
  INSERT INTO hero_skins(player,power,skin,acquired)
    SELECT NEW.player,NEW.power,NEW.skin,NEW.created WHERE NEW.skin>0 AND NEW.days=0
    AND NOT EXISTS (SELECT 1 FROM hero_skins WHERE player=NEW.player AND power=NEW.power AND skin=NEW.skin);
END;

-- Immutable rules per event. No default events. A reservation is counted
-- against stock as soon as the qualifying journey commits.
CREATE TABLE reward_events (
  id INTEGER PRIMARY KEY, request TEXT UNIQUE NOT NULL, created INTEGER NOT NULL,
  operator TEXT NOT NULL, config TEXT NOT NULL, audience TEXT NOT NULL,
  starts INTEGER NOT NULL, ends INTEGER NOT NULL, deadline INTEGER NOT NULL,
  paused INTEGER NOT NULL DEFAULT 0, stock INTEGER NOT NULL CHECK(stock>0)
) STRICT;
CREATE INDEX reward_window ON reward_events(deadline);
CREATE TABLE reward_progress (
  event INTEGER NOT NULL REFERENCES reward_events(id), player INTEGER NOT NULL REFERENCES players(id),
  played INTEGER NOT NULL, won INTEGER NOT NULL, delivered INTEGER NOT NULL,
  reserved INTEGER NOT NULL DEFAULT 0, claimed INTEGER,
  PRIMARY KEY(event,player)
) STRICT;
CREATE INDEX reward_reservations ON reward_progress(event,reserved);
CREATE TRIGGER reward_journey AFTER INSERT ON journeys BEGIN
  -- journeys already has a unique key of (player,uuid). Excluding matches
  -- started before the window avoids progress from in-flight matches.
  INSERT INTO reward_progress(event,player,played,won,delivered)
    SELECT e.id,NEW.player,1,NEW.won,NEW.gifts FROM reward_events e JOIN game_history h ON h.uuid=NEW.uuid
    WHERE e.paused=0 AND NEW.played>=e.starts AND NEW.played<e.ends
      AND NEW.played-h.seconds*1000>=e.starts
      AND (e.audience='[]' OR EXISTS(SELECT 1 FROM json_each(e.audience) WHERE value=NEW.player))
      AND json_extract(e.config,'$.mode') IN ('',h.mode)
      AND coalesce(json_extract(e.config,'$.hero'),NEW.power)=NEW.power
      AND (SELECT count(*) FROM reward_progress WHERE event=e.id AND reserved=1)<e.stock
    ON CONFLICT(event,player) DO UPDATE SET played=played+1,won=won+NEW.won,delivered=delivered+NEW.gifts
      WHERE reserved=0;
  UPDATE reward_progress SET reserved=1 WHERE player=NEW.player AND reserved=0 AND event IN (
    SELECT e.id FROM reward_events e WHERE e.paused=0 AND NEW.played>=e.starts AND NEW.played<e.ends
      AND played>=json_extract(e.config,'$.games') AND won>=json_extract(e.config,'$.wins')
      AND delivered>=json_extract(e.config,'$.gifts')
      AND (SELECT count(*) FROM reward_progress WHERE event=e.id AND reserved=1)<e.stock);
END;
CREATE TRIGGER reward_claim AFTER UPDATE OF claimed ON reward_progress
WHEN OLD.claimed IS NULL AND NEW.claimed IS NOT NULL AND NEW.reserved=1 BEGIN
  INSERT INTO reward_mail(player,source,created,reason,coins,diamonds,fragments,power,skin,days)
    SELECT NEW.player,'event/'||e.id,NEW.claimed,json_extract(config,'$.title'),
      json_extract(config,'$.prize.coins'),json_extract(config,'$.prize.diamonds'),
      json_extract(config,'$.prize.fragments'),json_extract(config,'$.prize.power'),
      json_extract(config,'$.prize.skin'),json_extract(config,'$.prize.days')
    FROM reward_events e WHERE e.id=NEW.event;
END;

-- A retry never broadens the initial audience. The batch and all its receipts
-- commit together or roll back together, including the wallet effects.
CREATE TRIGGER deliver_batch AFTER INSERT ON reward_batches BEGIN
  INSERT INTO reward_mail(player,source,created,reason,coins,diamonds,fragments,power,skin,days)
    SELECT p.id,NEW.source,NEW.created,json_extract(NEW.payload,'$.reason'),
      json_extract(NEW.payload,'$.prize.coins'),json_extract(NEW.payload,'$.prize.diamonds'),
      json_extract(NEW.payload,'$.prize.fragments'),json_extract(NEW.payload,'$.prize.power'),
      json_extract(NEW.payload,'$.prize.skin'),json_extract(NEW.payload,'$.prize.days')
    FROM json_each(NEW.targets) t JOIN players p ON p.id=json_extract(t.value,'$.id')
    AND p.name=json_extract(t.value,'$.name') COLLATE BINARY AND p.disabled=0;
  SELECT RAISE(ABORT,'reward audience changed')
    WHERE (SELECT count(*) FROM reward_mail WHERE source=NEW.source)<>NEW.recipients;
END;
