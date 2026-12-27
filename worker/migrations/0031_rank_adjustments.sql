-- One row per selected account. A retried batch never applies its change twice.
CREATE TABLE rank_adjustments (
  id INTEGER PRIMARY KEY,
  request TEXT NOT NULL,
  player INTEGER NOT NULL REFERENCES players(id),
  name TEXT NOT NULL,
  season TEXT NOT NULL,
  created INTEGER NOT NULL,
  operator TEXT NOT NULL,
  reason TEXT NOT NULL,
  delta INTEGER NOT NULL CHECK (delta <> 0),
  previous INTEGER NOT NULL CHECK (previous >= 0),
  points INTEGER NOT NULL CHECK (points = max(0, previous + delta)),
  UNIQUE (request, player)
);
CREATE INDEX rank_adjustments_history ON rank_adjustments(player, id DESC);

-- Apply the exact balance recorded in the receipt, without counting a match.
CREATE TRIGGER apply_rank_adjustment AFTER INSERT ON rank_adjustments
WHEN NEW.previous <> NEW.points
BEGIN
  INSERT INTO seasons (player, season, points, peak, games)
  VALUES (NEW.player, NEW.season, NEW.points, NEW.points, 0)
  ON CONFLICT(player, season) DO UPDATE SET
    points = excluded.points, peak = max(seasons.peak, excluded.points);
END;
