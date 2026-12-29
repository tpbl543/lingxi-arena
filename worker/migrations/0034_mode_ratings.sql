-- Keep the old seasons table and audit receipts intact, but never seed a rating
-- from a manually adjusted balance. Only verified, formerly rated games count.
CREATE TABLE mode_seasons (
  player INTEGER NOT NULL REFERENCES players(id),
  season TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('city','freight','tower','bomb','duel')),
  points INTEGER NOT NULL CHECK (points >= 0),
  peak INTEGER NOT NULL CHECK (peak >= points),
  games INTEGER NOT NULL CHECK (games >= 0),
  PRIMARY KEY(player,season,mode)
) WITHOUT ROWID;

-- Reconstruct the unclipped step. Old delta may have been clipped at zero in a
-- different (combined) ladder. Subtract the negative running minimum to apply
-- the floor after every result, including consecutive losses and later wins.
WITH results AS (
  SELECT id,player,played,mode,
    strftime('%Y',played/1000,'unixepoch','+8 hours') || ' · S' ||
    (1+(cast(strftime('%m',played/1000,'unixepoch','+8 hours') AS INTEGER)-1)/3) AS season,
    CASE WHEN won=1 THEN 30 + 10*mvp ELSE -15 END + 5*coalesce(silver,0) AS step
  FROM matches WHERE verified=1 AND rated=1 AND mode IN ('city','freight','tower','bomb','duel')
), totals AS (
  SELECT *,sum(step) OVER (PARTITION BY player,season,mode ORDER BY played,id) AS running FROM results
), replay AS (
  SELECT *,running-min(0,min(running) OVER (PARTITION BY player,season,mode ORDER BY played,id)) AS points,
    row_number() OVER (PARTITION BY player,season,mode ORDER BY played DESC,id DESC) AS recent FROM totals
)
INSERT INTO mode_seasons
SELECT player,season,mode,max(points) FILTER(WHERE recent=1),max(points),count(*)
FROM replay GROUP BY player,season,mode;

-- Existing receipts have no mode. Preserve their audit history without
-- applying them to a new ladder.
ALTER TABLE rank_adjustments ADD COLUMN mode TEXT;
DROP TRIGGER apply_rank_adjustment;
CREATE TRIGGER apply_rank_adjustment AFTER INSERT ON rank_adjustments
WHEN NEW.mode IS NOT NULL AND NEW.previous <> NEW.points
BEGIN
  INSERT INTO mode_seasons(player,season,mode,points,peak,games)
  VALUES(NEW.player,NEW.season,NEW.mode,NEW.points,NEW.points,0)
  ON CONFLICT(player,season,mode) DO UPDATE SET
    points=excluded.points, peak=max(mode_seasons.peak,excluded.points);
END;

ALTER TABLE players ADD COLUMN experience INTEGER NOT NULL DEFAULT 0 CHECK(experience>=0);
CREATE TABLE experience_log (
  player INTEGER NOT NULL,
  uuid TEXT NOT NULL,
  gain INTEGER NOT NULL CHECK(gain > 0),
  PRIMARY KEY(player,uuid),
  FOREIGN KEY(uuid,player) REFERENCES game_members(uuid,player)
) WITHOUT ROWID;
CREATE TRIGGER apply_experience AFTER INSERT ON experience_log BEGIN
  UPDATE players SET experience=experience+NEW.gain WHERE id=NEW.player;
END;

-- Backfill only documented official starts. Old custom/undetermined sources
-- and mid-game takeovers cannot establish an eligible start.
INSERT INTO experience_log(player,uuid,gain)
SELECT gm.player,gm.uuid,CASE WHEN h.source='casual' THEN 3 ELSE 10 END
FROM game_members gm JOIN game_history h USING(uuid)
LEFT JOIN matches m ON m.uuid=gm.uuid AND m.player=gm.player
WHERE gm.takeover=0 AND (
  (h.source IN ('quick','server') AND m.verified=1 AND m.rated=1 AND h.mode IN ('city','freight','tower','bomb','duel'))
  OR (h.source='casual' AND h.mode IN ('solo','gift','spy'))
);
