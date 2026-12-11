// Push and pull of synced records. Last write wins per record (by the client's updatedAt), and
// every accepted write gets the next server sequence number so devices can ask "what's new since N".

import { applyWrite, canRead, isSyncTable, redact, type Rec, type SyncTable } from "./access";
import type { Role } from "./access";
import type { Device } from "./auth";
import type { Db } from "./db";

export interface PushItem {
  table: string;
  id: string;
  data: unknown;
}

export interface PushResult {
  accepted: number;
  /** Records the server refused: wrong table, not allowed for this role, or malformed. */
  rejected: { table: string; id: string; reason: "forbidden" | "invalid" }[];
  /** Records the server already had a newer copy of. */
  stale: number;
  seq: number;
}

export const MAX_PUSH = 500;
const MAX_RECORD_BYTES = 32_000;
const MAX_SKEW_MS = 5 * 60_000;

function parse(item: PushItem): { table: SyncTable; rec: Rec } | null {
  if (!item || !isSyncTable(item.table) || typeof item.id !== "string" || !item.id || item.id.length > 200) return null;
  const d = item.data;
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  const rec = d as Rec;
  if (rec.id !== item.id || typeof rec.updatedAt !== "number" || !Number.isFinite(rec.updatedAt) || rec.updatedAt < 0) return null;
  if (JSON.stringify(rec).length > MAX_RECORD_BYTES) return null;
  return { table: item.table, rec };
}

export async function push(db: Db, device: Device, items: PushItem[], now = Date.now()): Promise<PushResult> {
  const result: PushResult = { accepted: 0, rejected: [], stale: 0, seq: 0 };
  const parsed: { table: SyncTable; rec: Rec }[] = [];
  for (const item of items.slice(0, MAX_PUSH)) {
    const p = parse(item);
    if (p) parsed.push(p);
    else result.rejected.push({ table: String(item?.table), id: String(item?.id), reason: "invalid" });
  }

  const tx = await db.transaction("write");
  try {
    const writes: { table: SyncTable; rec: Rec }[] = [];
    for (const { table, rec } of parsed) {
      const cur = await tx.execute({ sql: "SELECT data, updated_at FROM records WHERE student_id = ? AND tbl = ? AND id = ?", args: [device.studentId, table, rec.id] });
      const existing = cur.rows[0] ? (JSON.parse(String(cur.rows[0].data)) as Rec) : undefined;
      // A clock set far in the future must not win every later conflict.
      const incoming: Rec = { ...rec, updatedAt: Math.min(rec.updatedAt, now + MAX_SKEW_MS) };
      const next = applyWrite(device.role, table, incoming, existing);
      if (!next) {
        result.rejected.push({ table, id: rec.id, reason: "forbidden" });
        continue;
      }
      if (existing && existing.updatedAt >= incoming.updatedAt) {
        result.stale++;
        continue;
      }
      writes.push({ table, rec: next });
    }

    if (writes.length) {
      const c = await tx.execute({ sql: "UPDATE counters SET seq = seq + ? WHERE student_id = ? RETURNING seq", args: [writes.length, device.studentId] });
      const top = Number(c.rows[0].seq);
      let seq = top - writes.length;
      for (const { table, rec } of writes) {
        seq++;
        await tx.execute({
          sql: `INSERT INTO records (student_id, tbl, id, data, updated_at, deleted, seq, author) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(student_id, tbl, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq, author = excluded.author`,
          args: [device.studentId, table, rec.id, JSON.stringify(rec), rec.updatedAt, rec.deleted ? 1 : 0, seq, device.id],
        });
      }
      result.accepted = writes.length;
      result.seq = top;
    } else {
      const c = await tx.execute({ sql: "SELECT seq FROM counters WHERE student_id = ?", args: [device.studentId] });
      result.seq = Number(c.rows[0]?.seq ?? 0);
    }
    await tx.commit();
  } catch (e) {
    await tx.rollback();
    throw e;
  }
  return result;
}

export interface PullResult {
  records: { table: SyncTable; data: Rec }[];
  seq: number;
  more: boolean;
}

export const PULL_PAGE = 1000;

/** Everything newer than `since` that this device's role may see. */
export async function pull(db: Db, device: Device, since: number): Promise<PullResult> {
  const from = Number.isFinite(since) && since > 0 ? Math.floor(since) : 0;
  const r = await db.execute({ sql: "SELECT tbl, data, seq FROM records WHERE student_id = ? AND seq > ? ORDER BY seq LIMIT ?", args: [device.studentId, from, PULL_PAGE + 1] });
  const rows = r.rows.slice(0, PULL_PAGE);
  const records: PullResult["records"] = [];
  let seq = from;
  for (const row of rows) {
    seq = Number(row.seq);
    const table = String(row.tbl);
    if (!isSyncTable(table)) continue;
    const data = redact(device.role, table, JSON.parse(String(row.data)) as Rec);
    if (data) records.push({ table, data });
  }
  return { records, seq, more: r.rows.length > PULL_PAGE };
}

/** All current records of the tables a role may read, for building the Guardian's view on the server. */
export async function readAll(db: Db, studentId: string, role: Role, tables: SyncTable[]): Promise<Record<string, Rec[]>> {
  const out: Record<string, Rec[]> = {};
  for (const t of tables) out[t] = [];
  if (!tables.length) return out;
  const marks = tables.map(() => "?").join(",");
  const r = await db.execute({ sql: `SELECT tbl, data FROM records WHERE student_id = ? AND tbl IN (${marks})`, args: [studentId, ...tables] });
  for (const row of r.rows) {
    const table = String(row.tbl);
    if (!isSyncTable(table)) continue;
    const data = JSON.parse(String(row.data)) as Rec;
    if (canRead(role, table, data)) out[table].push(redact(role, table, data)!);
  }
  return out;
}
