-- Casual deliveries and explicit corrections never create a scored match or a wallet payout.
-- A correction has no match UUID and cannot satisfy an attendance objective.
CREATE TABLE festival_deliveries (
  player INTEGER NOT NULL REFERENCES players(id),
  played INTEGER NOT NULL,
  gifts INTEGER NOT NULL CHECK (gifts >= 0),
  uuid TEXT,
  adjustment TEXT,
  CHECK ((uuid IS NULL) <> (adjustment IS NULL)),
  FOREIGN KEY (uuid, player) REFERENCES game_members(uuid, player),
  UNIQUE (player, uuid),
  UNIQUE (player, adjustment)
) STRICT;
