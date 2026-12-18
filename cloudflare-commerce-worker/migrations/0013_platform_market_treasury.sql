CREATE TABLE IF NOT EXISTS platform_treasury (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  balance INTEGER NOT NULL DEFAULT 0 CHECK(balance >= 0),
  updated_at TEXT NOT NULL DEFAULT(datetime('now'))
);

INSERT OR IGNORE INTO platform_treasury(id,balance,updated_at)
VALUES(1,0,datetime('now'));

CREATE TABLE IF NOT EXISTS platform_treasury_ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  delta INTEGER NOT NULL CHECK(delta >= 0),
  kind TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT(datetime('now'))
);
