-- A reply is a private notification linked to the original suggestion.
-- Reading a notification never removes the reply from the conversation.
CREATE TABLE personal_notifications (
  id INTEGER PRIMARY KEY,
  player INTEGER NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  suggestion INTEGER REFERENCES suggestions(id),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created INTEGER NOT NULL,
  opened INTEGER NOT NULL DEFAULT 0 CHECK(opened IN (0,1))
);
CREATE INDEX notifications_by_player ON personal_notifications(player,id DESC);
CREATE INDEX notifications_unread ON personal_notifications(player) WHERE opened=0;
CREATE INDEX suggestion_replies ON personal_notifications(suggestion,id) WHERE suggestion IS NOT NULL;
CREATE INDEX suggestions_by_player ON suggestions(player,id DESC);
