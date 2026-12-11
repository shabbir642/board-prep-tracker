// Database schema, as ordered plain-SQL migrations. Applied automatically the first time the
// server touches the database. Never edit an applied migration: add a new one.

export interface Migration {
  id: string;
  sql: string[];
}

export const MIGRATIONS: Migration[] = [
  {
    id: "001_init",
    sql: [
      `CREATE TABLE students (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL DEFAULT '',
        created_at INTEGER NOT NULL
      )`,
      // One row per linked browser. The session token itself is never stored, only its hash.
      `CREATE TABLE devices (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL REFERENCES students(id),
        role TEXT NOT NULL CHECK (role IN ('student', 'guardian')),
        label TEXT NOT NULL DEFAULT '',
        token_hash TEXT NOT NULL UNIQUE,
        created_at INTEGER NOT NULL,
        last_seen INTEGER NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0
      )`,
      // Short-lived, single-use codes for linking a device. Stored hashed.
      `CREATE TABLE codes (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL REFERENCES students(id),
        kind TEXT NOT NULL CHECK (kind IN ('guardian_invite', 'student_device')),
        code_hash TEXT NOT NULL UNIQUE,
        created_by TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      )`,
      // Failed code entries, for attempt limits.
      `CREATE TABLE attempts (
        key TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        window_start INTEGER NOT NULL
      )`,
      // Every synced record. "tbl" is the client table name; who may read or write each one is
      // decided in lib/server/access.ts, never here.
      `CREATE TABLE records (
        student_id TEXT NOT NULL REFERENCES students(id),
        tbl TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL,
        deleted INTEGER NOT NULL DEFAULT 0,
        seq INTEGER NOT NULL,
        author TEXT NOT NULL,
        PRIMARY KEY (student_id, tbl, id)
      )`,
      `CREATE INDEX records_by_seq ON records (student_id, seq)`,
      `CREATE TABLE counters (
        student_id TEXT PRIMARY KEY REFERENCES students(id),
        seq INTEGER NOT NULL
      )`,
    ],
  },
];
