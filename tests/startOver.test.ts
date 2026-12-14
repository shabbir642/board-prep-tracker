import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AuthError, claim, createCode, deviceFromToken, isClaimed, join, startOver } from "@/lib/server/auth";
import type { Db } from "@/lib/server/db";
import { generateReport, runAlerts } from "@/lib/server/reports";
import { push } from "@/lib/server/sync";
import { SETUP, testDb } from "./serverDb";

let db: Db;
let close: () => void;
const T0 = 1_800_000_000_000;

const tables = async () => (await db.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_migrations'")).rows.map((r) => String(r.name));
const count = async (t: string) => Number((await db.execute(`SELECT count(*) AS n FROM ${t}`)).rows[0].n);

beforeAll(async () => {
  process.env.SETUP_CODE = SETUP;
  ({ db, close } = await testDb());
});
afterAll(() => close());

describe("starting over", () => {
  it("is refused without the right setup code and leaves everything alone", async () => {
    const { device } = await claim(db, { setupCode: SETUP, name: "Trial", source: "s" }, T0);
    await push(db, device, [{ table: "focus", id: "f1", data: { id: "f1", updatedAt: T0, minutes: 25 } }], T0);
    const err = await startOver(db, { setupCode: "wrong-code-000", source: "x" }, T0).catch((e) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).code).toBe("bad_code");
    expect(await isClaimed(db)).toBe(true);
    expect(await count("records")).toBe(1);
  });

  it("empties every table and unlinks every device", async () => {
    const student = (await db.execute("SELECT id, student_id FROM devices LIMIT 1")).rows[0];
    const me = { id: String(student.id), studentId: String(student.student_id), role: "student" as const, label: "t" };
    const invite = await createCode(db, me, "guardian_invite", T0);
    const g = await join(db, { code: invite.code, source: "g" }, T0);
    await createCode(db, me, "student_device", T0);
    await generateReport(db, me.studentId, "2026-12-07", T0);
    await runAlerts(db, me.studentId, T0);
    expect(await deviceFromToken(db, g.token, T0)).not.toBeNull();

    await startOver(db, { setupCode: SETUP, source: "s" }, T0);

    // Any table added later must be added to the list in auth.ts, or this fails.
    for (const t of await tables()) expect([t, await count(t)]).toEqual([t, 0]);
    expect(await isClaimed(db)).toBe(false);
    expect(await deviceFromToken(db, g.token, T0)).toBeNull();
  });

  it("lets the next device with the setup code become the student", async () => {
    const { device } = await claim(db, { setupCode: SETUP, name: "Her", source: "s" }, T0 + 1000);
    expect(device.role).toBe("student");
    await startOver(db, { setupCode: SETUP, source: "s" }, T0 + 2000);
    await startOver(db, { setupCode: SETUP, source: "s" }, T0 + 3000); // already empty: still fine
    expect(await isClaimed(db)).toBe(false);
  });
});
