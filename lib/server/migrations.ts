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
  {
    id: "002_tests",
    sql: [
      // One row per test. "key" (correct options and model answers) is only ever sent to the
      // student once status is 'returned'; lib/server/tests.ts is the only code that reads it.
      `CREATE TABLE tests (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL REFERENCES students(id),
        status TEXT NOT NULL CHECK (status IN ('draft', 'assigned', 'in_progress', 'submitted', 'returned')),
        is_template INTEGER NOT NULL DEFAULT 0,
        spec TEXT NOT NULL,
        key TEXT NOT NULL DEFAULT '{}',
        answers TEXT NOT NULL DEFAULT '{}',
        marking TEXT,
        mcq TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        assigned_at INTEGER,
        started_at INTEGER,
        submitted_at INTEGER,
        returned_at INTEGER,
        time_used_sec INTEGER,
        auto_submitted INTEGER NOT NULL DEFAULT 0,
        late INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE INDEX tests_by_student ON tests (student_id, updated_at)`,
      // Photos of handwritten answers, compressed on the tablet. Served only through an
      // authorised route to devices linked to the same student.
      `CREATE TABLE answer_photos (
        id TEXT PRIMARY KEY,
        student_id TEXT NOT NULL REFERENCES students(id),
        test_id TEXT NOT NULL REFERENCES tests(id),
        slot_id TEXT NOT NULL,
        mime TEXT NOT NULL,
        data BLOB NOT NULL,
        size INTEGER NOT NULL,
        created_at INTEGER NOT NULL
      )`,
      `CREATE INDEX answer_photos_by_test ON answer_photos (test_id)`,
    ],
  },
  {
    id: "003_reports",
    sql: [
      // One saved report per week. Rebuilding a week replaces it.
      `CREATE TABLE reports (
        student_id TEXT NOT NULL REFERENCES students(id),
        week_start TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (student_id, week_start)
      )`,
      // At most one alert a day: the primary key makes a second insert for the same day fail.
      `CREATE TABLE alerts (
        student_id TEXT NOT NULL REFERENCES students(id),
        day TEXT NOT NULL,
        kind TEXT NOT NULL,
        key TEXT NOT NULL,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        seen_at INTEGER,
        PRIMARY KEY (student_id, day)
      )`,
      `CREATE TABLE guardian_prefs (
        student_id TEXT PRIMARY KEY REFERENCES students(id),
        data TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      )`,
    ],
  },
];
