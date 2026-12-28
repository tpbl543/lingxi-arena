-- A draw or casual match has an authoritative final score but no personal rows.
ALTER TABLE game_history ADD COLUMN city_blue INTEGER;
ALTER TABLE game_history ADD COLUMN city_red INTEGER;

-- Keep direct players' reports separate, including their own view of the final score.
ALTER TABLE matches ADD COLUMN city_blue INTEGER;
ALTER TABLE matches ADD COLUMN city_red INTEGER;
ALTER TABLE matches ADD COLUMN city_deployments INTEGER;
ALTER TABLE matches ADD COLUMN city_captures INTEGER;
ALTER TABLE matches ADD COLUMN city_recovers INTEGER;
ALTER TABLE matches ADD COLUMN city_points INTEGER;

CREATE TABLE city_totals (
  player INTEGER PRIMARY KEY REFERENCES players(id),
  games INTEGER NOT NULL,
  deployments INTEGER NOT NULL,
  captures INTEGER NOT NULL,
  recovers INTEGER NOT NULL,
  points INTEGER NOT NULL
);
CREATE TRIGGER city_verified AFTER INSERT ON matches
WHEN NEW.verified=1 AND NEW.mode='city' AND NEW.city_points IS NOT NULL BEGIN
  INSERT INTO city_totals(player,games,deployments,captures,recovers,points)
  VALUES(NEW.player,1,NEW.city_deployments,NEW.city_captures,NEW.city_recovers,NEW.city_points)
  ON CONFLICT(player) DO UPDATE SET games=games+1,deployments=deployments+excluded.deployments,
    captures=captures+excluded.captures,recovers=recovers+excluded.recovers,points=points+excluded.points;
END;
