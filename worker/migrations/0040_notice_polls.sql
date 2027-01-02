-- Ordering does not revise the article or invalidate read receipts.
CREATE TABLE notice_positions (
  publication INTEGER PRIMARY KEY REFERENCES publications(id) ON DELETE CASCADE,
  position INTEGER NOT NULL
);
CREATE TABLE notice_votes (
  id INTEGER PRIMARY KEY,
  publication INTEGER NOT NULL,
  revision INTEGER NOT NULL,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  choice INTEGER NOT NULL CHECK(choice BETWEEN 0 AND 9),
  created INTEGER NOT NULL,
  UNIQUE(publication,player),
  FOREIGN KEY(publication,revision) REFERENCES publication_history(id,revision)
);
CREATE INDEX notice_vote_log ON notice_votes(publication,id DESC);
CREATE INDEX notice_vote_counts ON notice_votes(publication,choice);
