CREATE TABLE suggestions (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 player INTEGER NOT NULL REFERENCES players(id),
 category TEXT NOT NULL,
 title TEXT NOT NULL,
 content TEXT NOT NULL,
 mode TEXT NOT NULL,
 arena INTEGER NOT NULL,
 created INTEGER NOT NULL,
 status TEXT NOT NULL DEFAULT 'new'
);
--> statement-breakpoint
CREATE INDEX suggestions_created ON suggestions(created DESC);
