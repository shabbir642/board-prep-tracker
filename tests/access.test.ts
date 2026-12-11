import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { applyWrite, canRead, RULES, type Rec } from "@/lib/server/access";
import { AuthError, claim, createCode, deviceFromToken, join, listDevices, recover, revoke, type Device } from "@/lib/server/auth";
import { migrate, type Db } from "@/lib/server/db";
import { pull, push, readAll } from "@/lib/server/sync";
import { SETUP, testDb } from "./serverDb";

// These replace row-level-security tests: the same guarantees, proved against a real database
// through the one module every API route uses.

let db: Db;
let close: () => void;
let student: Device;
let studentToken: string;
let guardian: Device;
const T0 = 1_800_000_000_000;

const rec = (id: string, extra: Record<string, unknown> = {}, updatedAt = T0): Rec => ({ id, updatedAt, ...extra });
const item = (table: string, r: Rec) => ({ table, id: r.id, data: r });
const code = async (fn: () => Promise<unknown>) => {
  try {
    await fn();
    return "ok";
  } catch (e) {
    return e instanceof AuthError ? e.code : `unexpected: ${String(e)}`;
  }
};

beforeAll(async () => {
  process.env.SETUP_CODE = SETUP;
  ({ db, close } = await testDb());
});
afterAll(() => close());

describe("linking devices", () => {
  it("refuses to claim without the right setup code", async () => {
    expect(await code(() => claim(db, { setupCode: "wrong-code-000", source: "t1" }, T0))).toBe("bad_code");
    expect((await db.execute("SELECT count(*) AS n FROM students")).rows[0].n).toBe(0);
  });

  it("lets the first device claim the student role, once", async () => {
    const c = await claim(db, { setupCode: SETUP, name: "Tester", label: "Tab A9", source: "t2" }, T0);
    student = c.device;
    studentToken = c.token;
    expect(student.role).toBe("student");
    expect(await code(() => claim(db, { setupCode: SETUP, source: "t3" }, T0))).toBe("already_claimed");
    expect((await db.execute("SELECT count(*) AS n FROM students")).rows[0].n).toBe(1);
  });

  it("stores only a hash of the session token", async () => {
    const rows = (await db.execute("SELECT token_hash FROM devices")).rows;
    expect(rows.every((r) => !String(r.token_hash).includes(studentToken))).toBe(true);
    expect((await deviceFromToken(db, studentToken, T0))?.id).toBe(student.id);
  });

  it("links a guardian with a single-use invite code", async () => {
    const { code: invite } = await createCode(db, student, "guardian_invite", T0);
    expect(invite).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    const j = await join(db, { code: invite.toLowerCase(), label: "Bhai's phone", source: "g1" }, T0 + 1000);
    guardian = j.device;
    expect(guardian.role).toBe("guardian");
    expect(guardian.studentId).toBe(student.studentId);
    expect(await code(() => join(db, { code: invite, source: "g2" }, T0 + 2000))).toBe("bad_code");
    const stored = (await db.execute("SELECT code_hash FROM codes")).rows.map((r) => String(r.code_hash));
    expect(stored.some((h) => h.includes(invite.replace("-", "")))).toBe(false);
  });

  it("rejects expired codes, and a guardian can't invite another guardian", async () => {
    const { code: link } = await createCode(db, student, "student_device", T0);
    expect(await code(() => join(db, { code: link, source: "x1" }, T0 + 16 * 60_000))).toBe("bad_code");
    expect(await code(() => createCode(db, guardian, "guardian_invite", T0))).toBe("forbidden");
    // Either side can make a "link this device" code for her tablet.
    const again = await createCode(db, guardian, "student_device", T0);
    const j = await join(db, { code: again.code, label: "New tablet", source: "x2" }, T0 + 1000);
    expect(j.device.role).toBe("student");
    await revoke(db, student, j.device.id);
  });

  it("limits wrong guesses from one source", async () => {
    for (let i = 0; i < 8; i++) expect(await code(() => join(db, { code: "AAAA-AAAA", source: "attacker" }, T0 + 20 * 60_000 + i))).toBe("bad_code");
    expect(await code(() => join(db, { code: "AAAA-AAAA", source: "attacker" }, T0 + 20 * 60_000 + 100))).toBe("too_many");
    // Even the right code is refused while locked out, and the lock lifts after the window.
    const { code: good } = await createCode(db, student, "student_device", T0 + 20 * 60_000);
    expect(await code(() => join(db, { code: good, source: "attacker" }, T0 + 21 * 60_000))).toBe("too_many");
    await db.execute("DELETE FROM attempts");
  });

  it("lets the setup code recover access, and nothing else", async () => {
    expect(await code(() => recover(db, { setupCode: "nope-nope-nope", role: "student", source: "rec1" }, T0))).toBe("bad_code");
    const r = await recover(db, { setupCode: SETUP, role: "guardian", label: "Recovered", source: "rec2" }, T0);
    expect(r.device).toMatchObject({ role: "guardian", studentId: student.studentId });
    await revoke(db, student, r.device.id);
  });

  it("gives a revoked or unknown device nothing", async () => {
    const { code: link } = await createCode(db, student, "student_device", T0);
    const extra = await join(db, { code: link, source: "r1" }, T0 + 1);
    expect(await deviceFromToken(db, extra.token, T0)).not.toBeNull();
    expect(await code(() => revoke(db, guardian, extra.device.id))).toBe("forbidden"); // a guardian can only unlink themselves
    await revoke(db, student, extra.device.id);
    expect(await deviceFromToken(db, extra.token, T0)).toBeNull();
    expect(await deviceFromToken(db, "not-a-real-token-at-all-000000", T0)).toBeNull();
    expect(await deviceFromToken(db, undefined, T0)).toBeNull();
    expect((await listDevices(db, student)).map((d) => d.role).sort()).toEqual(["guardian", "student"]);
  });
});

describe("what a guardian can change: nothing of hers", () => {
  it("accepts the student's own writes", async () => {
    const r = await push(db, student, [
      item("tasks", rec("read:his-bricks", { status: "done", date: "2026-12-11" })),
      item("dayLogs", rec("2026-12-11", { done: 3, planned: 5 })),
      item("papers", rec("sqp-history", { marks: 58, maxMarks: 80 })),
      item("chapters", rec("his-bricks", { status: "read", confidence: 3, notes: "my private margin note" })),
      item("caNotes", rec("ca1", { headline: "An editorial", learned: "something of hers" })),
      item("settings", rec("hoursPerDay", { value: 5 })),
    ], T0);
    expect(r).toMatchObject({ accepted: 6, rejected: [], stale: 0 });
  });

  it("refuses every guardian write to her plan, logs, scores, progress and settings", async () => {
    const attempts = [
      item("tasks", rec("read:his-bricks", { status: "todo" }, T0 + 10)),
      item("dayLogs", rec("2026-12-11", { done: 0, planned: 5 }, T0 + 10)),
      item("papers", rec("sqp-history", { marks: 80, maxMarks: 80 }, T0 + 10)),
      item("chapters", rec("his-bricks", { status: "confident", confidence: 5 }, T0 + 10)),
      item("settings", rec("hoursPerDay", { value: 12 }, T0 + 10)),
      item("checkins", rec("2026-12-11", { mood: 5 }, T0 + 10)),
      item("reflections", rec("hard:2026-12-11", { text: "edited", shared: true }, T0 + 10)),
      item("drills", rec("d1", { score: 100 }, T0 + 10)),
    ];
    const r = await push(db, guardian, attempts, T0 + 10);
    expect(r.accepted).toBe(0);
    expect(r.rejected.map((x) => x.reason)).toEqual(attempts.map(() => "forbidden"));
    const paper = JSON.parse(String((await db.execute("SELECT data FROM records WHERE tbl = 'papers'")).rows[0].data));
    expect(paper.marks).toBe(58);
    expect((await db.execute("SELECT count(*) AS n FROM records WHERE tbl IN ('checkins', 'drills', 'reflections')")).rows[0].n).toBe(0);
  });

  it("every student-owned table is closed to guardian writes", () => {
    for (const [table, rule] of Object.entries(RULES)) {
      const out = applyWrite("guardian", table as keyof typeof RULES, rec("x"), undefined);
      if (rule.owner === "student") expect(out, table).toBeNull();
    }
  });
});

describe("what a guardian can see", () => {
  it("never receives day-level mood or sleep, or reflections she didn't share", async () => {
    await push(db, student, [
      item("checkins", rec("2026-12-11", { date: "2026-12-11", mood: 2, sleepAt: "23:40", wakeAt: "06:10" })),
      item("reflections", rec("hard:2026-12-11", { text: "private worry", shared: false })),
      item("reflections", rec("hard:2026-12-12", { text: "maps are hard", shared: true })),
      item("reflections", rec("hard:2026-12-13", { text: "shared then deleted", shared: true, deleted: true })),
    ], T0 + 20);

    const p = await pull(db, guardian, 0);
    expect(p.records.some((r) => r.table === "checkins")).toBe(false);
    // Unshared ones arrive only as empty tombstones (so an earlier shared copy is removed), never with text.
    const refl = p.records.filter((r) => r.table === "reflections");
    expect(refl.filter((r) => !r.data.deleted).map((r) => r.data.text)).toEqual(["maps are hard"]);
    expect(refl.filter((r) => r.data.deleted).every((r) => Object.keys(r.data).sort().join() === "deleted,id,updatedAt")).toBe(true);
    expect(JSON.stringify(p.records)).not.toContain("private worry");
    expect(JSON.stringify(p.records)).not.toContain("23:40");

    const all = await readAll(db, guardian.studentId, "guardian", ["checkins", "reflections", "papers"]);
    expect(all.checkins).toEqual([]);
    expect(all.reflections.map((r) => r.text)).toEqual(["maps are hard"]);
    expect(all.papers).toHaveLength(1);
  });

  it("never receives her chapter notes or her current-affairs notebook", async () => {
    const p = await pull(db, guardian, 0);
    const chapter = p.records.find((r) => r.table === "chapters" && r.data.id === "his-bricks")!;
    expect(chapter.data).toMatchObject({ status: "read", confidence: 3 });
    expect(chapter.data.notes).toBeUndefined();
    expect(p.records.some((r) => r.table === "caNotes")).toBe(false);
    expect(JSON.stringify(p.records)).not.toContain("margin note");
    const all = await readAll(db, guardian.studentId, "guardian", ["chapters", "caNotes"]);
    expect(JSON.stringify(all)).not.toMatch(/margin note|something of hers/);
    // She still gets her own notes back on another device.
    const mine = await pull(db, student, 0);
    expect(mine.records.find((r) => r.table === "chapters" && r.data.id === "his-bricks")!.data.notes).toBe("my private margin note");
  });

  it("stops seeing a reflection once she unshares it", async () => {
    await push(db, student, [item("reflections", rec("hard:2026-12-12", { text: "maps are hard", shared: false }, T0 + 30))], T0 + 30);
    expect((await readAll(db, guardian.studentId, "guardian", ["reflections"])).reflections).toEqual([]);
    const p = await pull(db, guardian, 0);
    expect(p.records.find((r) => r.data.id === "hard:2026-12-12")?.data).toEqual({ id: "hard:2026-12-12", updatedAt: T0 + 30, deleted: true });
  });

  it("gives the student everything of her own", async () => {
    const p = await pull(db, student, 0);
    expect(p.records.some((r) => r.table === "checkins")).toBe(true);
    expect(canRead("student", "checkins", rec("x"))).toBe(true);
  });
});

describe("nudges", () => {
  it("only a guardian can send one, and only she can mark it seen", async () => {
    expect((await push(db, student, [item("nudges", rec("n1", { message: "fake", kind: "nudge" }))], T0)).rejected[0].reason).toBe("forbidden");

    const sent = await push(db, guardian, [item("nudges", rec("n1", { message: "Proud of your streak!", kind: "nudge", seenAt: 123 }, T0 + 40))], T0 + 40);
    expect(sent.accepted).toBe(1);
    const stored = () => db.execute("SELECT data FROM records WHERE tbl = 'nudges' AND id = 'n1'").then((r) => JSON.parse(String(r.rows[0].data)));
    expect((await stored()).seenAt).toBeUndefined(); // the guardian can't pre-mark it seen

    // She marks it seen; an attempt to rewrite the message is ignored.
    await push(db, student, [item("nudges", rec("n1", { message: "edited by student", seenAt: T0 + 50, accepted: true }, T0 + 50))], T0 + 50);
    expect(await stored()).toMatchObject({ message: "Proud of your streak!", seenAt: T0 + 50, accepted: true });

    // The guardian fixes a typo; her "seen" mark survives.
    await push(db, guardian, [item("nudges", rec("n1", { message: "So proud of your streak!", kind: "nudge" }, T0 + 60))], T0 + 60);
    expect(await stored()).toMatchObject({ message: "So proud of your streak!", seenAt: T0 + 50 });
  });
});

describe("sync rules", () => {
  it("keeps the newest write and ignores older ones", async () => {
    await push(db, student, [item("chapters", rec("geo-primary", { status: "read" }, T0 + 100))], T0 + 100);
    const older = await push(db, student, [item("chapters", rec("geo-primary", { status: "not_started" }, T0 + 50))], T0 + 100);
    expect(older).toMatchObject({ accepted: 0, stale: 1 });
    const newer = await push(db, student, [item("chapters", rec("geo-primary", { status: "revised" }, T0 + 200))], T0 + 200);
    expect(newer.accepted).toBe(1);
    const row = (await db.execute("SELECT data FROM records WHERE tbl = 'chapters' AND id = 'geo-primary'")).rows[0];
    expect(JSON.parse(String(row.data)).status).toBe("revised");
  });

  it("doesn't let a device with a clock in the future win forever", async () => {
    await push(db, student, [item("chapters", rec("geo-water", { status: "read" }, T0 + 9_999_999_999))], T0 + 300);
    const row = (await db.execute("SELECT updated_at FROM records WHERE tbl = 'chapters' AND id = 'geo-water'")).rows[0];
    expect(Number(row.updated_at)).toBe(T0 + 300 + 5 * 60_000);
  });

  it("rejects unknown tables and malformed records", async () => {
    const r = await push(db, student, [
      { table: "devices", id: "x", data: rec("x") },
      { table: "tasks", id: "a", data: rec("b") },
      { table: "tasks", id: "c", data: { id: "c" } },
      { table: "tasks", id: "d", data: rec("d", { blob: "x".repeat(40_000) }) },
      { table: "tasks", id: "e", data: "nope" },
    ], T0);
    expect(r.accepted).toBe(0);
    expect(r.rejected.map((x) => x.reason)).toEqual(["invalid", "invalid", "invalid", "invalid", "invalid"]);
  });

  it("hands out changes in order from a cursor", async () => {
    const first = await pull(db, student, 0);
    expect(first.seq).toBeGreaterThan(0);
    expect((await pull(db, student, first.seq)).records).toEqual([]);
    await push(db, student, [item("focus", rec("f1", { minutes: 25 }, T0 + 400))], T0 + 400);
    const next = await pull(db, student, first.seq);
    expect(next.records.map((r) => r.data.id)).toEqual(["f1"]);
    expect(next.seq).toBe(first.seq + 1);
  });

  it("applies migrations once", async () => {
    expect(await migrate(db)).toEqual([]);
  });
});
