import { describe, expect, it } from "vitest";
import { CHAPTERS, chaptersOf, shortTitle } from "@/data/chapters";
import { buildGuardianView, statusOf, type GuardianData } from "@/lib/guardianView";
import { MIN_DAYS_FOR_AVERAGE, weeklyHabits } from "@/lib/habits";
import { FOCUS_BOOST, generatePlan } from "@/lib/planner";
import { DEFAULT_SETTINGS, settingsFromRows } from "@/lib/settingsModel";
import type { DayLog, Reflection } from "@/lib/types";
import { input } from "./helpers";

const TODAY = "2026-12-18"; // a Friday, one week into the plan
const log = (date: string, planned: number, done: number, extra: Partial<DayLog> = {}): DayLog => ({
  id: date,
  updatedAt: 1,
  date,
  planned,
  plannedMinutes: planned * 45,
  done,
  partial: 0,
  skipped: 0,
  minutesBySubject: done ? { history: done * 45 } : {},
  ...extra,
});
const data = (over: Partial<GuardianData> = {}): GuardianData => ({
  today: TODAY,
  settings: { ...DEFAULT_SETTINGS, name: "Asha", onboarded: true, planStart: "2026-12-11" },
  dayLogs: [],
  tasks: [],
  chapters: [],
  papers: [],
  drills: [],
  focus: [],
  weakFixes: [],
  reviews: [],
  reflections: [],
  nudges: [],
  habits: [],
  ...over,
});
const week = (done: number[]) => done.map((d, i) => log(`2026-12-${12 + i}`, 5, d));

describe("status chip: plan vs actual over the last 7 days", () => {
  const studied = (logs: DayLog[]) => new Set(logs.filter((l) => l.done > 0).map((l) => l.date));
  const status = (logs: DayLog[]) => statusOf(logs, studied(logs), TODAY, "2026-12-11").status;

  it("is on track at 75% or more", () => {
    expect(status(week([4, 4, 5, 4, 4, 3, 4]))).toBe("on_track");
  });
  it("is slightly behind between 50% and 75%", () => {
    expect(status(week([3, 3, 3, 3, 3, 3, 3]))).toBe("slightly_behind");
  });
  it("needs a nudge under 50%", () => {
    expect(status(week([1, 2, 1, 2, 1, 2, 1]))).toBe("needs_nudge");
  });
  it("needs a nudge after two days with nothing, whatever the percentage", () => {
    const logs = week([5, 5, 5, 5]); // 12th–15th perfect, then silence on the 16th and 17th
    expect(status(logs)).toBe("needs_nudge");
  });
  it("doesn't count today's still-open tasks against her", () => {
    const logs = [...week([5, 5, 5, 5, 5, 5]), log(TODAY, 5, 1)];
    const r = statusOf(logs, studied(logs), TODAY, "2026-12-11");
    expect(r.status).toBe("on_track");
    expect(r.planned).toBe(31);
  });
  it("says 'starting' before there is anything to compare", () => {
    expect(statusOf([], new Set(), "2026-12-11", "2026-12-11").status).toBe("starting");
  });
  it("treats rest days as rest, not silence", () => {
    const logs = week([5, 5, 5, 5]);
    expect(statusOf(logs, studied(logs), TODAY, "2026-12-11", ["2026-12-16", "2026-12-17"]).status).toBe("on_track");
  });
});

describe("what the Guardian sees", () => {
  it("shows today's plan vs done, the streak and the countdowns", () => {
    const logs = [...week([5, 5, 5, 5, 5, 5]), log(TODAY, 5, 3)];
    const v = buildGuardianView(data({ dayLogs: logs }));
    expect(v.todayPlan).toEqual({ planned: 5, done: 3, partial: 0 });
    expect(v.streak).toBe(7);
    expect(v.daysToDeadline).toBe(64);
    expect(v.daysToFirstExam).toBe(69);
    expect(v.status).toBe("on_track");
    expect(v.hours).toHaveLength(14);
  });

  it("shows nothing for today until she opens the app", () => {
    expect(buildGuardianView(data()).todayPlan).toBeNull();
  });

  it("never shows a reflection she didn't share, even if one is present", () => {
    const r = (id: string, shared: boolean, text: string, extra: Partial<Reflection> = {}): Reflection => ({ id, updatedAt: 1, date: "2026-12-17", kind: "hard_today", text, shared, ...extra });
    const v = buildGuardianView(data({ reflections: [r("a", false, "private"), r("b", true, "maps are hard"), r("c", true, "gone", { deleted: true })] }));
    expect(v.reflections.map((x) => x.text)).toEqual(["maps are hard"]);
    expect(JSON.stringify(v)).not.toContain("private");
  });

  it("carries only weekly habit averages, and no day-level field at all", () => {
    const habits = weeklyHabits(
      [
        { date: "2026-12-14", mood: 2, sleepAt: "23:30", wakeAt: "06:30" },
        { date: "2026-12-15", mood: 4, sleepAt: "23:00", wakeAt: "06:30" },
        { date: "2026-12-16", mood: 3, sleepAt: "00:30", wakeAt: "06:30" },
      ],
      TODAY,
    );
    const v = buildGuardianView(data({ habits }));
    expect(v.habits[0]).toMatchObject({ weekStart: "2026-12-14", moodAvg: 3, sleepAvg: 6.8, moodDays: 3 });
    expect(JSON.stringify(v)).not.toMatch(/sleepAt|wakeAt|"mood":/);
  });

  it("lists coverage, chapters behind plan and chapters at risk by subject", () => {
    const first = CHAPTERS.find((c) => c.subject === "history" && c.inSyllabus !== false)!;
    const v = buildGuardianView(
      data({
        settings: { ...DEFAULT_SETTINGS, planStart: "2026-12-11", baseline: { [`read:${first.id}`]: "2026-12-12" } },
        chapters: [{ id: CHAPTERS.find((c) => c.subject === "geography")!.id, updatedAt: 1, status: "confident", confidence: 5, notes: "" }],
      }),
    );
    const history = v.subjects.find((s) => s.id === "history")!;
    expect(history.behind).toHaveLength(1);
    expect(history.chapters.length).toBeGreaterThan(5);
    expect(v.subjects.find((s) => s.id === "geography")!.coverage).toBeGreaterThan(0);
    expect(history.coverage).toBe(0);
  });

  it("shows this week's Sunday note on a Sunday, with hours and chapters behind", () => {
    const v = buildGuardianView(
      data({
        today: "2026-12-20",
        dayLogs: week([4, 4, 4, 4, 4, 4, 4]),
        reviews: [{ id: "2026-12-14", updatedAt: 1, weekStart: "2026-12-14", answer: "", sundayNote: "Proud of finishing Bricks, Beads and Bones", done: false }],
      }),
    );
    expect(v.sunday).toMatchObject({ weekStart: "2026-12-14", note: "Proud of finishing Bricks, Beads and Bones" });
    expect(v.sunday!.minutes).toBeGreaterThan(0);
  });
});

describe("weekly habit averages", () => {
  it("gives no average from fewer than three check-ins, so one day is never exposed", () => {
    expect(MIN_DAYS_FOR_AVERAGE).toBe(3);
    const w = weeklyHabits([{ date: "2026-12-14", mood: 1 }, { date: "2026-12-15", mood: 1 }], TODAY)[0];
    expect(w.moodAvg).toBeUndefined();
    expect(w.moodDays).toBe(2);
  });
  it("keeps weeks apart and ignores deleted entries", () => {
    const [thisWeek, lastWeek] = weeklyHabits(
      [
        { date: "2026-12-07", mood: 5 },
        { date: "2026-12-08", mood: 5 },
        { date: "2026-12-09", mood: 5 },
        { date: "2026-12-14", mood: 2 },
        { date: "2026-12-15", mood: 2 },
        { date: "2026-12-16", mood: 2 },
        { date: "2026-12-17", mood: 5, deleted: true },
      ],
      TODAY,
    );
    expect(thisWeek.moodAvg).toBe(2);
    expect(lastWeek.moodAvg).toBe(5);
  });
});

describe("settings from synced rows", () => {
  it("fills defaults and ignores unknown or deleted rows", () => {
    const s = settingsFromRows([{ id: "name", value: "Asha" }, { id: "hoursPerDay", value: 4, deleted: true }, { id: "__proto__", value: 1 }, { id: "clatDate", value: "2027-12-05" }]);
    expect(s.name).toBe("Asha");
    expect(s.hoursPerDay).toBe(5);
    expect(s.clatDate).toBe("2027-12-05");
  });
});

describe("a focus chapter she accepted", () => {
  it("moves to the front of her plan without touching her own ratings", () => {
    const plain = generatePlan(input());
    const reads = plain.tasks.filter((t) => t.kind === "first_read");
    const late = reads.at(-1)!;
    expect(reads.findIndex((t) => t.chapterId === late.chapterId)).toBeGreaterThan(10);
    const focused = generatePlan(input({ focusChapters: [late.chapterId!] }));
    const firstDay = focused.tasks.filter((t) => t.kind === "first_read" && t.date === "2026-12-11").map((t) => t.chapterId);
    expect(firstDay).toContain(late.chapterId);
    expect(FOCUS_BOOST).toBeGreaterThan(100);
  });
});

describe("things found while using the live app", () => {
  it("shows same-day drills in the order she did them, so the latest is the latest", () => {
    const drill = (id: string, score: number, updatedAt: number) => ({ id, updatedAt, questionId: id, subject: "history" as const, date: TODAY, marks: 3, secondsTaken: 60, rubric: { keyPoints: 2, withinLimit: true, structure: true, terms: true, checkedScheme: false }, score });
    // Stored newest first, as the browser's store can return them.
    const v = buildGuardianView(data({ drills: [drill("b", 80, 2000), drill("a", 33, 1000)] }));
    expect(v.subjects.find((x) => x.id === "history")!.drills.map((d) => d.score)).toEqual([33, 80]);
  });

  it("never gives two chapters of one subject the same short name", () => {
    for (const subject of ["history", "geography", "polsci", "english", "economics"] as const) {
      const names = chaptersOf(subject).map(shortTitle);
      expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
    }
    expect(chaptersOf("geography").map(shortTitle)).toContain("International Trade (India)");
  });
});
