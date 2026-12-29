-- Preserve all previous receipts. Experience is an account balance, not a ladder.
DROP TRIGGER apply_rank_adjustment;
CREATE TRIGGER apply_rank_adjustment AFTER INSERT ON rank_adjustments
WHEN NEW.mode <> 'experience' AND NEW.previous <> NEW.points
BEGIN
  INSERT INTO mode_seasons(player,season,mode,points,peak,games)
  VALUES(NEW.player,NEW.season,NEW.mode,NEW.points,NEW.points,0)
  ON CONFLICT(player,season,mode) DO UPDATE SET
    points=excluded.points, peak=max(mode_seasons.peak,excluded.points);
END;

CREATE TRIGGER apply_experience_adjustment AFTER INSERT ON rank_adjustments
WHEN NEW.mode = 'experience' AND NEW.previous <> NEW.points
BEGIN
  UPDATE players SET experience=NEW.points WHERE id=NEW.player;
END;
