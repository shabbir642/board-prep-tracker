// Device-linked sign-in, no email. The first device proves it knows SETUP_CODE and becomes the
// Student. Everyone else joins with a short-lived, single-use code made on a linked device.
// A device holds a random session token in an httpOnly cookie; the database only has its hash.

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Db } from "./db";
import type { Role } from "./access";

export interface Device {
  id: string;
  studentId: string;
  role: Role;
  label: string;
}

export type CodeKind = "guardian_invite" | "student_device";

export class AuthError extends Error {
  constructor(
    public code: "bad_code" | "too_many" | "already_claimed" | "not_claimed" | "not_configured" | "forbidden",
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export const SESSION_COOKIE = "bpt_session";
export const SESSION_DAYS = 400;
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I to mistype
const CODE_LENGTH = 8;
const CODE_TTL: Record<CodeKind, number> = { guardian_invite: 7 * 86_400_000, student_device: 15 * 60_000 };
const WINDOW_MS = 15 * 60_000;
const MAX_FAILS_PER_SOURCE = 8;
const MAX_FAILS_GLOBAL = 40;

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const hashToken = (token: string) => sha(`session:${token}`);

function secret(): string {
  const s = process.env.SETUP_CODE;
  if (!s || s.length < 8) throw new AuthError("not_configured", "SETUP_CODE is not set on the server (it needs at least 8 characters).");
  return s;
}

/** Codes are short, so they are hashed with a server-side key rather than a bare SHA. */
const hashCode = (code: string) => createHmac("sha256", secret()).update(`code:${code}`).digest("hex");

export function normaliseCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

function newCode(): string {
  const bytes = randomBytes(CODE_LENGTH);
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += ALPHABET[bytes[i] & 31];
  return out;
}

function safeEqual(a: string, b: string): boolean {
  const x = createHash("sha256").update(a).digest();
  const y = createHash("sha256").update(b).digest();
  return timingSafeEqual(x, y);
}

// ---------- attempt limits ----------

async function failures(db: Db, key: string, now: number): Promise<number> {
  const r = await db.execute({ sql: "SELECT count, window_start FROM attempts WHERE key = ?", args: [key] });
  const row = r.rows[0];
  if (!row || now - Number(row.window_start) > WINDOW_MS) return 0;
  return Number(row.count);
}

async function recordFailure(db: Db, key: string, now: number): Promise<void> {
  const r = await db.execute({ sql: "SELECT count, window_start FROM attempts WHERE key = ?", args: [key] });
  const row = r.rows[0];
  if (!row || now - Number(row.window_start) > WINDOW_MS) {
    await db.execute({ sql: "INSERT INTO attempts (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start", args: [key, now] });
  } else {
    await db.execute({ sql: "UPDATE attempts SET count = count + 1 WHERE key = ?", args: [key] });
  }
}

async function checkLimit(db: Db, source: string, now: number): Promise<void> {
  if ((await failures(db, `src:${source}`, now)) >= MAX_FAILS_PER_SOURCE || (await failures(db, "all", now)) >= MAX_FAILS_GLOBAL) {
    throw new AuthError("too_many", "Too many wrong codes. Wait 15 minutes and try again.");
  }
}

async function fail(db: Db, source: string, now: number): Promise<never> {
  await recordFailure(db, `src:${source}`, now);
  await recordFailure(db, "all", now);
  throw new AuthError("bad_code", "That code isn't right, or it has expired.");
}

// ---------- devices ----------

async function addDevice(db: Db, studentId: string, role: Role, label: string, now: number): Promise<{ device: Device; token: string }> {
  const token = randomBytes(32).toString("base64url");
  const id = randomUUID();
  const clean = label.trim().slice(0, 40) || (role === "student" ? "Student device" : "Guardian device");
  await db.execute({
    sql: "INSERT INTO devices (id, student_id, role, label, token_hash, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?)",
    args: [id, studentId, role, clean, hashToken(token), now, now],
  });
  return { device: { id, studentId, role, label: clean }, token };
}

export async function isClaimed(db: Db): Promise<boolean> {
  return (await db.execute("SELECT 1 FROM students LIMIT 1")).rows.length > 0;
}

/** First device only: becomes the Student. Needs the SETUP_CODE the Guardian chose at deploy time. */
export async function claim(db: Db, input: { setupCode: string; name?: string; label?: string; source: string }, now = Date.now()): Promise<{ device: Device; token: string }> {
  const expected = secret();
  await checkLimit(db, input.source, now);
  if (await isClaimed(db)) throw new AuthError("already_claimed", "This app already has its student. Use a link code from her tablet instead.");
  if (!safeEqual(input.setupCode.trim(), expected)) await fail(db, input.source, now);
  const studentId = randomUUID();
  // "Insert only if there is no student yet" in one write transaction: of two simultaneous claims,
  // exactly one creates the student and the other is told the slot is taken.
  await db.batch(
    [
      { sql: "INSERT INTO students (id, name, created_at) SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM students)", args: [studentId, (input.name ?? "").trim().slice(0, 40), now] },
      { sql: "INSERT INTO counters (student_id, seq) SELECT ?, 0 WHERE EXISTS (SELECT 1 FROM students WHERE id = ?)", args: [studentId, studentId] },
    ],
    "write",
  );
  const made = (await db.execute({ sql: "SELECT 1 FROM students WHERE id = ?", args: [studentId] })).rows.length > 0;
  if (!made) throw new AuthError("already_claimed", "This app already has its student.");
  return addDevice(db, studentId, "student", input.label ?? "", now);
}

/**
 * Last-resort way back in when every linked device is lost: the setup code links this device
 * directly. Only the person who deployed the app knows that code.
 */
export async function recover(db: Db, input: { setupCode: string; role: Role; label?: string; source: string }, now = Date.now()): Promise<{ device: Device; token: string }> {
  const expected = secret();
  await checkLimit(db, input.source, now);
  const student = (await db.execute("SELECT id FROM students LIMIT 1")).rows[0];
  if (!student) throw new AuthError("not_claimed", "This app hasn't been set up yet.");
  if (!safeEqual(input.setupCode.trim(), expected)) await fail(db, input.source, now);
  return addDevice(db, String(student.id), input.role === "guardian" ? "guardian" : "student", input.label ?? "", now);
}

/** Makes a link code. The Student can invite a Guardian; either side can make a "link this device" code for her. */
/** Every table that holds her data or a link, children before parents. */
const EVERYTHING = ["answer_photos", "tests", "alerts", "reports", "guardian_prefs", "records", "counters", "codes", "attempts", "devices", "students"];

/**
 * Erases everything and unlinks every device, so the next device with the setup code becomes the
 * Student again. Used between a trial run and the real first use. Needs the setup code itself.
 */
export async function startOver(db: Db, input: { setupCode: string; source: string }, now = Date.now()): Promise<void> {
  const expected = secret();
  await checkLimit(db, input.source, now);
  if (!safeEqual(input.setupCode.trim(), expected)) await fail(db, input.source, now);
  await db.batch(
    EVERYTHING.map((t) => `DELETE FROM ${t}`),
    "write",
  );
}

export async function createCode(db: Db, by: Device, kind: CodeKind, now = Date.now()): Promise<{ code: string; expiresAt: number }> {
  if (kind === "guardian_invite" && by.role !== "student") throw new AuthError("forbidden", "Only the student's device can invite a guardian.");
  const code = newCode();
  const expiresAt = now + CODE_TTL[kind];
  await db.batch(
    [
      // One live code of each kind at a time: making a new one cancels the old.
      { sql: "DELETE FROM codes WHERE student_id = ? AND kind = ? AND used_at IS NULL", args: [by.studentId, kind] },
      { sql: "INSERT INTO codes (id, student_id, kind, code_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)", args: [randomUUID(), by.studentId, kind, hashCode(code), by.id, now, expiresAt] },
    ],
    "write",
  );
  return { code: formatCode(code), expiresAt };
}

/** Links a new device using a code. Each code works once. */
export async function join(db: Db, input: { code: string; label?: string; source: string }, now = Date.now()): Promise<{ device: Device; token: string }> {
  await checkLimit(db, input.source, now);
  const code = normaliseCode(input.code);
  if (code.length !== CODE_LENGTH) await fail(db, input.source, now);
  // Marking it used and reading it back in one statement means two devices can't both win.
  const r = await db.execute({
    sql: "UPDATE codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING student_id, kind",
    args: [now, hashCode(code), now],
  });
  const row = r.rows[0];
  if (!row) return fail(db, input.source, now);
  const role: Role = row.kind === "guardian_invite" ? "guardian" : "student";
  return addDevice(db, String(row.student_id), role, input.label ?? "", now);
}

/** Resolves a session cookie to its device, or null. Also notes that the device was seen. */
export async function deviceFromToken(db: Db, token: string | undefined, now = Date.now()): Promise<(Device & { lastSeen: number }) | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const r = await db.execute({ sql: "SELECT id, student_id, role, label, last_seen FROM devices WHERE token_hash = ? AND revoked = 0", args: [hashToken(token)] });
  const row = r.rows[0];
  if (!row) return null;
  const lastSeen = Number(row.last_seen);
  if (now - lastSeen > 3_600_000) await db.execute({ sql: "UPDATE devices SET last_seen = ? WHERE id = ?", args: [now, String(row.id)] });
  return { id: String(row.id), studentId: String(row.student_id), role: row.role as Role, label: String(row.label), lastSeen };
}

export interface DeviceInfo {
  id: string;
  role: Role;
  label: string;
  lastSeen: number;
  current: boolean;
}

export async function listDevices(db: Db, me: Device): Promise<DeviceInfo[]> {
  const r = await db.execute({ sql: "SELECT id, role, label, last_seen FROM devices WHERE student_id = ? AND revoked = 0 ORDER BY created_at", args: [me.studentId] });
  return r.rows.map((x) => ({ id: String(x.id), role: x.role as Role, label: String(x.label), lastSeen: Number(x.last_seen), current: String(x.id) === me.id }));
}

/** The Student can unlink any device; a Guardian only their own. */
export async function revoke(db: Db, me: Device, deviceId: string): Promise<void> {
  if (me.role !== "student" && deviceId !== me.id) throw new AuthError("forbidden", "You can only unlink your own device.");
  await db.execute({ sql: "UPDATE devices SET revoked = 1 WHERE id = ? AND student_id = ?", args: [deviceId, me.studentId] });
}
