-- Server 1 is the deployment's existing GAME_URL. Keep all of its usage and budget.
CREATE TABLE server_network_hour (
  server INTEGER NOT NULL DEFAULT 1,
  hour INTEGER NOT NULL, kind TEXT NOT NULL, mode TEXT NOT NULL, room TEXT NOT NULL,
  up INTEGER NOT NULL, down INTEGER NOT NULL, rx INTEGER NOT NULL, tx INTEGER NOT NULL,
  PRIMARY KEY(server,hour,kind,mode,room)
) WITHOUT ROWID;
INSERT INTO server_network_hour SELECT 1,hour,kind,mode,room,up,down,rx,tx FROM network_hour;
DROP TABLE network_hour;
ALTER TABLE server_network_hour RENAME TO network_hour;

CREATE TABLE server_network_budget (
  id INTEGER PRIMARY KEY, mb INTEGER NOT NULL CHECK(mb BETWEEN 1 AND 100000000)
);
INSERT INTO server_network_budget SELECT id,mb FROM network_budget;
DROP TABLE network_budget;
ALTER TABLE server_network_budget RENAME TO network_budget;
