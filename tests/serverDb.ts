import { createClient } from "@libsql/client";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { migrate, type Db } from "@/lib/server/db";

/** A fresh SQLite file with the real schema, removed again by close(). */
export async function testDb(): Promise<{ db: Db; close: () => void }> {
  const dir = mkdtempSync(join(tmpdir(), "bpt-test-"));
  const db = createClient({ url: `file:${join(dir, "test.db")}` });
  await migrate(db);
  return {
    db,
    close: () => {
      db.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export const SETUP = "test-setup-code-123";
