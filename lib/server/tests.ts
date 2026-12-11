// Tests set by the Guardian. Like access.ts, this is the only place the rules for tests live:
// who may create, attempt, mark and read one, and what each side is sent.
//
// - Only the Guardian writes the questions, the answer key, the marks and the comments.
// - Only the student writes answers, and only while the test is in progress.
// - The answer key, model answers, marks and which multiple-choice answers were right are never
//   sent to the student before the Guardian returns the test.
// - Drafts and templates are never sent to the student at all.

import { LIMITS, cleanAnswers, cleanKey, cleanMarking, cleanSpec, markMcqs, slots, unmarked, type AnswerKey, type Answers, type Marking, type McqResult, type TestSpec, type TestStatus, type TestView } from "../testModel";
import type { Device } from "./auth";
import type { Db } from "./db";

export class TestError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "TestError";
  }
}

const GRACE_MS = 5 * 60_000;
const ID = /^[A-Za-z0-9_:.-]{1,80}$/;

type Row = Record<string, unknown>;

const parse = <T>(v: unknown, fallback: T): T => {
  if (typeof v !== "string" || !v) return fallback;
  try {
    return JSON.parse(v) as T;
  } catch {
    return fallback;
  }
};
const num = (v: unknown): number | undefined => (v === null || v === undefined ? undefined : Number(v));

/** Builds what one role is allowed to receive for a test. */
export function viewFor(role: Device["role"], row: Row): TestView | null {
  const status = String(row.status) as TestStatus;
  const isTemplate = Number(row.is_template) === 1;
  if (role === "student" && (status === "draft" || isTemplate)) return null;
  const mcq = parse<McqResult | null>(row.mcq, null);
  const base: TestView = {
    id: String(row.id),
    status,
    isTemplate,
    spec: parse<TestSpec>(row.spec, { title: "", subject: "history", chapterIds: [], minutes: 30, due: "2027-01-01", questions: [] }),
    answers: parse<Answers>(row.answers, {}),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
    assignedAt: num(row.assigned_at),
    startedAt: num(row.started_at),
    submittedAt: num(row.submitted_at),
    returnedAt: num(row.returned_at),
    timeUsedSec: num(row.time_used_sec),
    autoSubmitted: Number(row.auto_submitted) === 1,
    late: Number(row.late) === 1,
  };
  const open = role === "guardian" || status === "returned";
  if (open) {
    base.key = parse<AnswerKey>(row.key, {});
    base.marking = parse<Marking | undefined>(row.marking, undefined);
    if (mcq) base.mcq = mcq;
  } else if (mcq && status === "submitted") {
    base.mcq = { score: mcq.score, max: mcq.max }; // her score straight away, without the key
  }
  return base;
}

async function load(db: Db, device: Device, id: string): Promise<Row> {
  if (!ID.test(id)) throw new TestError(404, "not_found", "That test doesn't exist.");
  const r = await db.execute({ sql: "SELECT * FROM tests WHERE id = ? AND student_id = ?", args: [id, device.studentId] });
  const row = r.rows[0] as Row | undefined;
  if (!row || !viewFor(device.role, row)) throw new TestError(404, "not_found", "That test doesn't exist.");
  return row;
}

const only = (device: Device, role: Device["role"]) => {
  if (device.role !== role) throw new TestError(403, "forbidden", role === "guardian" ? "Only the guardian can do that." : "Only the student can do that.");
};

export async function listTests(db: Db, device: Device): Promise<TestView[]> {
  const r = await db.execute({ sql: "SELECT * FROM tests WHERE student_id = ? ORDER BY created_at DESC LIMIT 300", args: [device.studentId] });
  return r.rows.map((row) => viewFor(device.role, row as Row)).filter((v): v is TestView => v !== null);
}

export async function getTest(db: Db, device: Device, id: string): Promise<TestView> {
  return viewFor(device.role, await load(db, device, id))!;
}

export interface SaveInput {
  id: string;
  spec: unknown;
  key: unknown;
  /** Send it to her. Otherwise it stays a draft only the Guardian can see. */
  assign?: boolean;
  isTemplate?: boolean;
}

/** Guardian: create or edit a test. Editing stops once she has started it. */
export async function saveTest(db: Db, device: Device, input: SaveInput, now = Date.now()): Promise<TestView> {
  only(device, "guardian");
  if (typeof input.id !== "string" || !ID.test(input.id)) throw new TestError(400, "bad_request", "That test couldn't be saved.");
  const existing = (await db.execute({ sql: "SELECT * FROM tests WHERE id = ?", args: [input.id] })).rows[0] as Row | undefined;
  if (existing && String(existing.student_id) !== device.studentId) throw new TestError(404, "not_found", "That test doesn't exist.");
  if (existing && !["draft", "assigned"].includes(String(existing.status))) throw new TestError(409, "started", "She has already started this test, so it can't be changed.");

  const isTemplate = !!input.isTemplate;
  const assign = !!input.assign && !isTemplate;
  const s = cleanSpec(input.spec, assign);
  if ("error" in s) throw new TestError(400, "invalid", s.error);
  const k = cleanKey(input.key, s.spec, assign);
  if ("error" in k) throw new TestError(400, "invalid", k.error);
  const status: TestStatus = assign ? "assigned" : "draft";
  const assignedAt = assign ? (existing && String(existing.status) === "assigned" ? Number(existing.assigned_at) : now) : null;

  await db.execute({
    sql: `INSERT INTO tests (id, student_id, status, is_template, spec, key, created_at, updated_at, assigned_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET status = excluded.status, is_template = excluded.is_template, spec = excluded.spec, key = excluded.key, updated_at = excluded.updated_at, assigned_at = excluded.assigned_at`,
    args: [input.id, device.studentId, status, isTemplate ? 1 : 0, JSON.stringify(s.spec), JSON.stringify(k.key), now, now, assignedAt],
  });
  return getTest(db, device, input.id);
}

/** Guardian: remove a draft, a template or a test she hasn't started. Finished tests are history and stay. */
export async function deleteTest(db: Db, device: Device, id: string): Promise<void> {
  only(device, "guardian");
  const row = await load(db, device, id);
  if (!["draft", "assigned"].includes(String(row.status))) throw new TestError(409, "started", "She has already started this test, so it stays in the history.");
  await db.batch(
    [
      { sql: "DELETE FROM answer_photos WHERE test_id = ?", args: [id] },
      { sql: "DELETE FROM tests WHERE id = ? AND student_id = ?", args: [id, device.studentId] },
    ],
    "write",
  );
}

/** Student: start the clock. Safe to call twice. */
export async function startTest(db: Db, device: Device, id: string, now = Date.now()): Promise<TestView> {
  only(device, "student");
  await load(db, device, id);
  await db.execute({ sql: "UPDATE tests SET status = 'in_progress', started_at = ?, updated_at = ? WHERE id = ? AND student_id = ? AND status = 'assigned'", args: [now, now, id, device.studentId] });
  const view = await getTest(db, device, id);
  if (view.status === "assigned") throw new TestError(409, "not_open", "This test can't be started right now.");
  return view;
}

/** Student: autosave while the test is in progress. */
export async function saveAnswers(db: Db, device: Device, id: string, answers: unknown, now = Date.now()): Promise<void> {
  only(device, "student");
  const row = await load(db, device, id);
  if (String(row.status) !== "in_progress") throw new TestError(409, "not_open", "This test isn't open for answers.");
  const spec = parse<TestSpec | null>(row.spec, null)!;
  await db.execute({ sql: "UPDATE tests SET answers = ?, updated_at = ? WHERE id = ? AND status = 'in_progress'", args: [JSON.stringify(cleanAnswers(answers, spec)), now, id] });
}

export interface SubmitInput {
  answers?: unknown;
  timeUsedSec?: number;
  auto?: boolean;
}

/**
 * Student: hand it in. Multiple-choice is marked here, on the server. A submit that arrives late
 * (the tablet was offline at time-up) is still accepted, and flagged, so her work is never lost.
 */
export async function submitTest(db: Db, device: Device, id: string, input: SubmitInput, now = Date.now()): Promise<TestView> {
  only(device, "student");
  const row = await load(db, device, id);
  const status = String(row.status);
  if (status === "submitted" || status === "returned") return viewFor("student", row)!;
  if (status !== "in_progress") throw new TestError(409, "not_open", "Start the test before handing it in.");
  const spec = parse<TestSpec | null>(row.spec, null)!;
  const key = parse<AnswerKey>(row.key, {});
  const answers = input.answers === undefined ? parse<Answers>(row.answers, {}) : cleanAnswers(input.answers, spec);
  const started = Number(row.started_at);
  const allowed = spec.minutes * 60;
  const elapsed = Math.max(0, Math.round((now - started) / 1000));
  const used = typeof input.timeUsedSec === "number" && Number.isFinite(input.timeUsedSec) ? Math.round(input.timeUsedSec) : elapsed;
  const late = now > started + allowed * 1000 + GRACE_MS;
  await db.execute({
    sql: "UPDATE tests SET status = 'submitted', answers = ?, mcq = ?, submitted_at = ?, updated_at = ?, time_used_sec = ?, auto_submitted = ?, late = ? WHERE id = ? AND status = 'in_progress'",
    args: [JSON.stringify(answers), JSON.stringify(markMcqs(spec, key, answers)), now, now, Math.max(0, Math.min(allowed, used)), input.auto ? 1 : 0, late ? 1 : 0, id],
  });
  return getTest(db, device, id);
}

/** Guardian: save marks and comments while checking. */
export async function saveMarking(db: Db, device: Device, id: string, marking: unknown, now = Date.now()): Promise<TestView> {
  only(device, "guardian");
  const row = await load(db, device, id);
  if (String(row.status) !== "submitted") throw new TestError(409, "not_submitted", String(row.status) === "returned" ? "This test has already been returned." : "She hasn't handed this test in yet.");
  const spec = parse<TestSpec | null>(row.spec, null)!;
  await db.execute({ sql: "UPDATE tests SET marking = ?, updated_at = ? WHERE id = ? AND status = 'submitted'", args: [JSON.stringify(cleanMarking(marking, spec)), now, id] });
  return getTest(db, device, id);
}

/** Guardian: return the checked test. From here she sees marks, comments and the model answers. */
export async function returnTest(db: Db, device: Device, id: string, marking: unknown, now = Date.now()): Promise<TestView> {
  const saved = await saveMarking(db, device, id, marking, now);
  const left = unmarked(saved.spec, saved.marking);
  if (left.length) throw new TestError(400, "unmarked", `Give marks for every written answer first (${left.length} left).`);
  await db.execute({ sql: "UPDATE tests SET status = 'returned', returned_at = ?, updated_at = ? WHERE id = ? AND status = 'submitted'", args: [now, now, id] });
  return getTest(db, device, id);
}

// ---------- answer photos ----------

function sniff(bytes: Uint8Array): string | null {
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "image/png";
  if (bytes.length > 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return "image/webp";
  return null;
}

/** Student: attach a photo of a handwritten answer while the test is in progress. Uploading the same id twice is harmless. */
export async function putPhoto(db: Db, device: Device, input: { id: string; testId: string; slotId: string; bytes: Uint8Array }, now = Date.now()): Promise<void> {
  only(device, "student");
  if (!ID.test(input.id)) throw new TestError(400, "bad_request", "That photo couldn't be saved.");
  const row = await load(db, device, input.testId);
  if (String(row.status) !== "in_progress") throw new TestError(409, "not_open", "This test isn't open for answers.");
  const spec = parse<TestSpec | null>(row.spec, null)!;
  const slot = slots(spec).find((s) => s.id === input.slotId);
  if (!slot || slot.type === "mcq") throw new TestError(400, "bad_request", "That question doesn't take a photo.");
  if (input.bytes.length > LIMITS.photoBytes) throw new TestError(413, "too_large", "That photo is too large. Try taking it again.");
  const mime = sniff(input.bytes);
  if (!mime) throw new TestError(400, "bad_image", "That file isn't a photo.");
  const count = Number((await db.execute({ sql: "SELECT count(*) AS n FROM answer_photos WHERE test_id = ?", args: [input.testId] })).rows[0].n);
  if (count >= LIMITS.photosPerTest + 10) throw new TestError(409, "too_many", "This test already has the most photos it can hold.");
  await db.execute({
    sql: "INSERT OR IGNORE INTO answer_photos (id, student_id, test_id, slot_id, mime, data, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    args: [input.id, device.studentId, input.testId, input.slotId, mime, input.bytes, input.bytes.length, now],
  });
}

/** Either role, but only for the student this device is linked to. */
export async function getPhoto(db: Db, device: Device, id: string): Promise<{ mime: string; data: Uint8Array }> {
  if (!ID.test(id)) throw new TestError(404, "not_found", "That photo doesn't exist.");
  const r = await db.execute({ sql: "SELECT mime, data FROM answer_photos WHERE id = ? AND student_id = ?", args: [id, device.studentId] });
  const row = r.rows[0];
  if (!row) throw new TestError(404, "not_found", "That photo doesn't exist.");
  const data = row.data as ArrayBuffer | Uint8Array;
  return { mime: String(row.mime), data: data instanceof Uint8Array ? data : new Uint8Array(data) };
}
