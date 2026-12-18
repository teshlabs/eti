/**
 * The database schema, the same as migrations/0001_init.sql (a test checks they match). The Worker
 * runs it once per start, so a new database is ready on first use with no separate migration step;
 * every statement is IF NOT EXISTS, so running it on a ready database changes nothing.
 */
export const SCHEMA = `CREATE TABLE IF NOT EXISTS accounts (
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

CREATE TABLE IF NOT EXISTS attempts (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);`;

/** The schema as separate statements, since D1 runs one statement per prepare. */
export function schemaStatements(sql: string = SCHEMA): string[] {
  return sql
    .split("\n")
    .filter((line) => !line.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
