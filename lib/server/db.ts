import { createClient, type Client } from "@libsql/client";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { MIGRATIONS } from "./migrations";

export type Db = Client;

/** Applies any migrations that have not run yet. Safe to call on every cold start. */
export async function migrate(db: Db): Promise<string[]> {
  await db.execute("CREATE TABLE IF NOT EXISTS _migrations (id TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)");
  const done = new Set((await db.execute("SELECT id FROM _migrations")).rows.map((r) => String(r.id)));
  const applied: string[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue;
    await db.batch([...m.sql.map((sql) => ({ sql, args: [] })), { sql: "INSERT INTO _migrations (id, applied_at) VALUES (?, ?)", args: [m.id, Date.now()] }], "write");
    applied.push(m.id);
  }
  return applied;
}

export class NotConfigured extends Error {
  constructor(what: string) {
    super(`${what} is not set on the server.`);
    this.name = "NotConfigured";
  }
}

let cached: Promise<Db> | null = null;

/** The shared database client. The Turso token never leaves the server. */
export function getDb(): Promise<Db> {
  if (!cached) {
    cached = (async () => {
      const url = process.env.TURSO_DATABASE_URL;
      if (!url) throw new NotConfigured("TURSO_DATABASE_URL");
      // Local development and tests use a plain SQLite file; make sure its folder exists.
      if (url.startsWith("file:")) mkdirSync(dirname(url.slice(5)), { recursive: true });
      const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
      await migrate(db);
      return db;
    })();
    cached.catch(() => {
      cached = null; // let the next request try again
    });
  }
  return cached;
}
