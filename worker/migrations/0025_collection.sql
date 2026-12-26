-- Existing purchases and grants are immutable. Only increments made by the
-- collection live in this signed journal. Its source is unique per account.
CREATE TABLE collection_ledger (
  player INTEGER NOT NULL REFERENCES players(id),
  source TEXT NOT NULL,
  created INTEGER NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0,
  diamonds INTEGER NOT NULL DEFAULT 0,
  fragments INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(player,source)
) STRICT;

CREATE TABLE hero_skins (
  player INTEGER NOT NULL REFERENCES players(id),
  power INTEGER NOT NULL,
  skin INTEGER NOT NULL CHECK(skin BETWEEN 1 AND 3),
  acquired INTEGER NOT NULL,
  coins INTEGER NOT NULL DEFAULT 0 CHECK(coins>=0),
  diamonds INTEGER NOT NULL DEFAULT 0 CHECK(diamonds>=0 AND (diamonds=0 OR coins=0)),
  PRIMARY KEY(player,power,skin)
) STRICT;
CREATE TRIGGER charge_skin AFTER INSERT ON hero_skins WHEN NEW.coins>0 OR NEW.diamonds>0 BEGIN
  INSERT INTO collection_ledger(player,source,created,coins,diamonds)
  VALUES(NEW.player,'buy:'||NEW.power||':'||NEW.skin,NEW.acquired,-NEW.coins,-NEW.diamonds);
END;

-- Freeze eligibility at migration time. No new star can be purchased or granted.
CREATE TABLE legacy_stars (
  player INTEGER NOT NULL REFERENCES players(id),
  power INTEGER NOT NULL,
  PRIMARY KEY(player,power)
) WITHOUT ROWID;
INSERT INTO legacy_stars
SELECT player,power FROM profile_totals
GROUP BY player,power HAVING sum(10*games+4*wins+2*mvp)>=320;

CREATE TABLE skin_tickets (
  player INTEGER NOT NULL REFERENCES players(id),
  source TEXT NOT NULL,
  skin INTEGER NOT NULL CHECK(skin IN (1,2)),
  power INTEGER,
  days INTEGER NOT NULL CHECK(days BETWEEN 1 AND 365),
  used INTEGER,
  selected INTEGER,
  PRIMARY KEY(player,source),
  CHECK((used IS NULL)=(selected IS NULL)),
  CHECK(power IS NULL OR selected IS NULL OR power=selected)
) STRICT;
CREATE INDEX active_trials ON skin_tickets(player,selected,skin) WHERE used IS NOT NULL;
CREATE TRIGGER new_player_trial AFTER INSERT ON players BEGIN
  INSERT INTO skin_tickets(player,source,skin,days) VALUES(NEW.id,'welcome',1,7);
END;
CREATE TABLE hero_loadouts (
  player INTEGER NOT NULL REFERENCES players(id),
  power INTEGER NOT NULL,
  skin INTEGER NOT NULL CHECK(skin BETWEEN 0 AND 4),
  trait INTEGER NOT NULL CHECK(trait BETWEEN 0 AND 2),
  PRIMARY KEY(player,power)
) STRICT;

CREATE TABLE sign_days (
  player INTEGER NOT NULL REFERENCES players(id),
  day INTEGER NOT NULL,
  streak INTEGER NOT NULL,
  signed INTEGER NOT NULL,
  makeup INTEGER,
  PRIMARY KEY(player,day),
  UNIQUE(player,makeup)
) STRICT;
CREATE TABLE journey_details (
  player INTEGER NOT NULL REFERENCES players(id),
  uuid TEXT NOT NULL,
  base INTEGER NOT NULL, win INTEGER NOT NULL, medal INTEGER NOT NULL,
  delivery INTEGER NOT NULL, first INTEGER NOT NULL,
  signPercent INTEGER NOT NULL, skinPercent INTEGER NOT NULL,
  carryIn INTEGER NOT NULL, carryOut INTEGER NOT NULL,
  capped INTEGER NOT NULL, dailyCoins INTEGER NOT NULL, payout INTEGER NOT NULL,
  PRIMARY KEY(player,uuid)
) STRICT;
CREATE INDEX journey_latest ON journey_details(player);

-- A feat already obtained under the old rules is not a new first achievement.
INSERT INTO collection_ledger(player,source,created)
SELECT player,'feat:'||power,unixepoch()*1000 FROM profile_totals WHERE feat>0 GROUP BY player,power;
