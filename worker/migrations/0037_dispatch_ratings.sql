-- Expand the closed set of ranked modes. Preserve every season and adjustment.
CREATE TABLE expanded_mode_seasons (
  player INTEGER NOT NULL REFERENCES players(id),
  season TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('dispatch','city','freight','tower','bomb','duel')),
  points INTEGER NOT NULL CHECK (points >= 0),
  peak INTEGER NOT NULL CHECK (peak >= points),
  games INTEGER NOT NULL CHECK (games >= 0),
  PRIMARY KEY(player,season,mode)
) WITHOUT ROWID;
INSERT INTO expanded_mode_seasons(player,season,mode,points,peak,games)
  SELECT player,season,mode,points,peak,games FROM mode_seasons;
DROP TRIGGER apply_rank_adjustment;
DROP TABLE mode_seasons;
ALTER TABLE expanded_mode_seasons RENAME TO mode_seasons;

CREATE TRIGGER apply_rank_adjustment AFTER INSERT ON rank_adjustments
WHEN NEW.mode <> 'experience' AND NEW.previous <> NEW.points
BEGIN
  INSERT INTO mode_seasons(player,season,mode,points,peak,games)
  VALUES(NEW.player,NEW.season,NEW.mode,NEW.points,NEW.points,0)
  ON CONFLICT(player,season,mode) DO UPDATE SET
    points=excluded.points, peak=max(mode_seasons.peak,excluded.points);
END;
