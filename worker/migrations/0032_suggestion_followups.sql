-- Only player-authored follow-ups live here. Administrator replies stay in the notification inbox.
CREATE TABLE suggestion_followups (
  id INTEGER PRIMARY KEY,
  suggestion INTEGER NOT NULL REFERENCES suggestions(id) ON DELETE CASCADE,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  request TEXT NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1200),
  created INTEGER NOT NULL,
  UNIQUE(player,request)
);
CREATE INDEX followups_by_suggestion ON suggestion_followups(suggestion,created,id);
