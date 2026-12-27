-- NULL distinguishes pre-upgrade scores from players who collected nothing.
ALTER TABLE matches ADD COLUMN gift_delivered INTEGER;
ALTER TABLE matches ADD COLUMN gift_dropped INTEGER;
ALTER TABLE matches ADD COLUMN gift_carried INTEGER;
ALTER TABLE matches ADD COLUMN gift_points INTEGER;

-- Only complete, verified rows contribute to per-game averages. Keep history reads bounded.
CREATE TABLE gift_totals (
  player INTEGER PRIMARY KEY REFERENCES players(id),
  games INTEGER NOT NULL,
  delivered INTEGER NOT NULL,
  dropped INTEGER NOT NULL,
  carried INTEGER NOT NULL,
  points INTEGER NOT NULL
);

CREATE TRIGGER gift_verified AFTER INSERT ON matches
WHEN NEW.verified=1 AND NEW.mode='gift' AND NEW.gift_points IS NOT NULL BEGIN
  INSERT INTO gift_totals(player,games,delivered,dropped,carried,points)
  VALUES(NEW.player,1,NEW.gift_delivered,NEW.gift_dropped,NEW.gift_carried,NEW.gift_points)
  ON CONFLICT(player) DO UPDATE SET games=games+1,delivered=delivered+excluded.delivered,
    dropped=dropped+excluded.dropped,carried=carried+excluded.carried,points=points+excluded.points;
END;
