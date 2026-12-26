-- Keep only the most recent acknowledgement for each player and announcement.
CREATE TABLE publication_reads (
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  publication INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(player,publication),
  FOREIGN KEY(publication,revision) REFERENCES publication_history(id,revision)
) WITHOUT ROWID;
