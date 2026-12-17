-- Etí accounts: who signs in, their sessions, and the settings they sync (venues and setups).
-- Audio is never stored here: the sync refuses anything but venue and setup records, and the
-- records are size-checked (src/sync.ts).
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('email', 'google')),
  pw_salt TEXT,
  pw_hash TEXT,
  pw_iterations INTEGER,
  created_at INTEGER NOT NULL,
  -- Raised by one on every synced write; each record carries the value it was written at.
  rev INTEGER NOT NULL DEFAULT 0
);

-- Only the SHA-256 of a session token is kept, so a copy of the database cannot sign anyone in.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_account ON sessions(account_id);

CREATE TABLE IF NOT EXISTS records (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('venue', 'setup')),
  id TEXT NOT NULL,
  body TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, kind, id)
);
CREATE INDEX IF NOT EXISTS records_rev ON records(account_id, rev);

CREATE TABLE IF NOT EXISTS resets (
  token_hash TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);

-- Failed sign-ins and reset requests per key, for a simple lockout.
CREATE TABLE IF NOT EXISTS attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
