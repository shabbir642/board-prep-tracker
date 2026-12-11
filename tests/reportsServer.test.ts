import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { claim, createCode, join, type Device } from "@/lib/server/auth";
import { requireCron } from "@/lib/server/cron";
import type { Db } from "@/lib/server/db";
import { HttpError } from "@/lib/server/http";
import { alertFacts, generateReport, getPrefs, listAlerts, listReports, markAlertSeen, runAlerts, setPrefs, weekToReport } from "@/lib/server/reports";
import { push } from "@/lib/server/sync";
import { saveTest, startTest, submitTest } from "@/lib/server/tests";
import { SETUP, testDb } from "./serverDb";

// Wed 16 Dec 2026, 21:00 IST. The plan started on Fri 11 Dec.
const AT = Date.UTC(2026, 11, 16, 15, 30);
const DAY = 86_400_000;
const WEEK = "2026-12-14";

let db: Db;
let close: () => void;
let student: Device;
let guardian: Device;

const rec = (table: string, id: string, data: Record<string, unknown>) => ({ table, id, data: { id, updatedAt: AT - DAY, ...data } });
const log = (date: string, planned: number, done: number) => rec("dayLogs", date, { date, planned, plannedMinutes: planned * 45, done, partial: 0, skipped: 0, minutesBySubject: done ? { history: done * 45 } : {} });

beforeAll(async () => {
  process.env.SETUP_CODE = SETUP;
  ({ db, close } = await testDb());
  student = (await claim(db, { setupCode: SETUP, name: "Asha", source: "a" }, AT - 5 * DAY)).device;
  const invite = await createCode(db, student, "guardian_invite", AT - 5 * DAY);
  guardian = (await join(db, { code: invite.code, source: "b" }, AT - 5 * DAY)).device;
  const r = await push(
    db,
    student,
    [
      rec("settings", "name", { value: "Asha" }),
      rec("settings", "planStart", { value: "2026-12-11" }),
      log("2026-12-14", 5, 4),
      log("2026-12-15", 5, 5),
      log("2026-12-16", 5, 4),
      rec("checkins", "2026-12-14", { date: "2026-12-14", mood: 2 }),
      rec("checkins", "2026-12-15", { date: "2026-12-15", mood: 1 }),
      rec("checkins", "2026-12-16", { date: "2026-12-16", mood: 2 }),
      rec("reflections", "r1", { date: "2026-12-15", kind: "hard_today", text: "PRIVATE THOUGHT", shared: false }),
      rec("reviews", WEEK, { weekStart: WEEK, answer: "", sundayNote: "Maps went well.", done: false }),
    ],
    AT - DAY / 2,
  );
  expect(r.rejected).toEqual([]);
});
afterAll(() => close());

describe("weekly report on the server", () => {
  it("reports on this week on a Sunday and on the finished week on any other day", () => {
    expect(weekToReport("2026-12-20")).toBe("2026-12-14");
    expect(weekToReport("2026-12-21")).toBe("2026-12-14");
    expect(weekToReport("2026-12-16")).toBe("2026-12-07");
  });

  it("builds the report from her synced records and saves it", async () => {
    const r = await generateReport(db, student.studentId, WEEK, AT);
    expect(r).toMatchObject({ weekStart: WEEK, name: "Asha", done: 13, complete: false, sundayNote: "Maps went well." });
    expect(r.focus).toHaveLength(3);
    expect(await listReports(db, student.studentId)).toHaveLength(1);
  });

  it("replaces a week's report when it is built again, and keeps past weeks", async () => {
    await generateReport(db, student.studentId, "2026-12-07", AT);
    await generateReport(db, student.studentId, WEEK, AT + 1000);
    const all = await listReports(db, student.studentId);
    expect(all.map((r) => r.weekStart)).toEqual([WEEK, "2026-12-07"]);
    expect(all[0].generatedAt).toBe(AT + 1000);
  });

  it("never carries an unshared reflection or a day's mood", async () => {
    const saved = JSON.stringify(await listReports(db, student.studentId));
    expect(saved).not.toContain("PRIVATE THOUGHT");
    expect(saved).not.toContain('"mood"');
  });

  it("gives a weekly mood average only once the week has three check-ins", async () => {
    const r = (await listReports(db, student.studentId))[0];
    expect(r.moodAvg).toBeCloseTo(1.7, 1);
    expect((await listReports(db, student.studentId))[1].moodAvg).toBeUndefined();
  });
});

describe("daily alerts on the server", () => {
  it("flags three low days in a row without passing on any mood values", async () => {
    const f = await alertFacts(db, student.studentId, "2026-12-16");
    expect(f.lowMood).toBe(true);
    expect(JSON.stringify(f)).not.toMatch(/"mood":\s*\d/);
  });

  it("raises one alert, and no second one the same day", async () => {
    const first = await runAlerts(db, student.studentId, AT);
    expect(first?.kind).toBe("low_mood");
    expect(await runAlerts(db, student.studentId, AT + 60_000)).toBeNull();
    const saved = await listAlerts(db, student.studentId);
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ day: "2026-12-16", kind: "low_mood", seen: false });
  });

  it("moves to the next thing the next day: a test waiting to be checked", async () => {
    const spec = { title: "Quick check", subject: "polsci", chapterIds: [], minutes: 10, due: "2026-12-18", questions: [{ id: "q1", type: "short", text: "Why?", marks: 2 }] };
    await saveTest(db, guardian, { id: "t1", spec, key: {}, assign: true }, AT);
    await startTest(db, student, "t1", AT + 1000);
    await submitTest(db, student, "t1", { answers: { q1: { text: "Because." } }, timeUsedSec: 60 }, AT + 120_000);
    await push(db, student, [log("2026-12-17", 5, 4)], AT + DAY - 1000);
    const next = await runAlerts(db, student.studentId, AT + DAY);
    expect(next).toMatchObject({ kind: "test_waiting", key: "t1" });
  });

  it("respects the kinds he has switched off", async () => {
    expect(await getPrefs(db, student.studentId)).toMatchObject({ low_mood: true, test_waiting: true });
    await setPrefs(db, student.studentId, { low_mood: false, no_activity: false, low_mock: false, behind_plan: false, test_waiting: false }, AT);
    expect(await runAlerts(db, student.studentId, AT + 6 * DAY)).toBeNull();
    await setPrefs(db, student.studentId, {}, AT);
    expect((await getPrefs(db, student.studentId)).low_mood).toBe(true);
  });

  it("marks an alert as read", async () => {
    await markAlertSeen(db, student.studentId, "2026-12-16", AT + DAY);
    const saved = await listAlerts(db, student.studentId);
    expect(saved.find((a) => a.day === "2026-12-16")?.seen).toBe(true);
    expect(saved.find((a) => a.day === "2026-12-17")?.seen).toBe(false);
  });
});

describe("cron routes are closed to everyone but the scheduler", () => {
  const call = (auth?: string) => () => requireCron(new Request("https://app.example/api/cron/daily-alerts", { headers: auth ? { authorization: auth } : {} }));
  const status = (fn: () => void) => {
    try {
      fn();
      return 200;
    } catch (e) {
      return e instanceof HttpError ? e.status : 500;
    }
  };

  it("refuses a missing or wrong secret, and accepts the right one", () => {
    process.env.CRON_SECRET = "a-long-enough-cron-secret";
    expect(status(call())).toBe(401);
    expect(status(call("Bearer wrong"))).toBe(401);
    expect(status(call("a-long-enough-cron-secret"))).toBe(401);
    expect(status(call("Bearer a-long-enough-cron-secret"))).toBe(200);
  });
  it("refuses everything when no secret is configured", () => {
    process.env.CRON_SECRET = "";
    expect(status(call("Bearer "))).toBe(503);
    process.env.CRON_SECRET = "short";
    expect(status(call("Bearer short"))).toBe(503);
  });
});

