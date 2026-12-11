import { describe, expect, it } from "vitest";
import type { GuardianData } from "@/lib/guardianView";
import { buildReport, quietDays, reportHtml, reportLines, suggest, type ReportTest } from "@/lib/report";
import { DEFAULT_SETTINGS } from "@/lib/settingsModel";
import type { DayLog, PlanTask } from "@/lib/types";

// Week under test: Mon 14 Dec – Sun 20 Dec 2026. The plan started on Fri 11 Dec.
const WEEK = "2026-12-14";
const SUNDAY = "2026-12-20";
const MONDAY_AFTER = "2026-12-21";
const NOW = 1_800_000_000_000;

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
  today: SUNDAY,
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
const days = (done: number[], planned = 5) => done.map((d, i) => log(`2026-12-${14 + i}`, planned, d));
const read = (date: string, chapterId: string): PlanTask => ({ id: `read:${chapterId}`, updatedAt: 1, date, kind: "first_read", status: "done", subject: "polsci", chapterId, minutes: 50, title: "", order: 0 }) as unknown as PlanTask;

describe("weekly report", () => {
  it("covers the week against the plan, what she finished and the streak", () => {
    const r = buildReport(data({ today: MONDAY_AFTER, dayLogs: days([4, 5, 4, 5, 4, 4, 4]), tasks: [read("2026-12-15", "pol-one-party")] }), [], WEEK, NOW);
    expect(r).toMatchObject({ weekStart: WEEK, weekEnd: SUNDAY, complete: true, planned: 35, done: 30, completion: 86, status: "on_track", name: "Asha" });
    expect(r.finished).toEqual(["Era of One-Party Dominance"]);
    expect(r.minutes).toBe(30 * 45);
    expect(r.targetMinutes).toBe(7 * 5 * 60);
    expect(r.streak).toBe(7);
    expect(r.daysToDeadline).toBe(62);
  });

  it("on Sunday evening, doesn't count Sunday's still-open tasks against her", () => {
    const r = buildReport(data({ today: SUNDAY, dayLogs: days([4, 5, 4, 5, 4, 4, 4]) }), [], WEEK, NOW);
    expect(r).toMatchObject({ complete: true, planned: 34, done: 30, completion: 88 });
  });

  it("always names three chapters to focus on next week", () => {
    const r = buildReport(data({ dayLogs: days([3, 3, 3, 3, 3, 3, 3]) }), [], WEEK, NOW);
    expect(r.focus).toHaveLength(3);
    for (const f of r.focus) expect(f.chapter.length).toBeGreaterThan(2);
  });

  it("lists mock papers and her tests from that week only", () => {
    const tests: ReportTest[] = [
      { title: "One-Party check", subject: "polsci", day: "2026-12-16", marks: 3, max: 4, percent: 75 },
      { title: "Waiting one", subject: "history", day: "2026-12-19", max: 10 },
      { title: "Last week's", subject: "history", day: "2026-12-12", marks: 5, max: 10, percent: 50 },
    ];
    const papers = [{ id: "p1", updatedAt: 1, paperId: "sqp-history", subject: "history" as const, date: "2026-12-17", status: "checked" as const, marks: 44, maxMarks: 80, weakChapters: [] }];
    const r = buildReport(data({ dayLogs: days([4, 4, 4, 4, 4, 4, 4]), papers }), tests, WEEK, NOW);
    expect(r.tests.map((t) => t.title)).toEqual(["One-Party check", "Waiting one"]);
    expect(r.papers).toHaveLength(1);
    expect(r.papers[0]).toMatchObject({ subject: "History", percent: 55, target: 80, belowTarget: true });
    const text = reportLines(r).flatMap((s) => s.lines).join("\n");
    expect(text).toContain("3/4 (75%)");
    expect(text).toContain("waiting for you to check");
    expect(text).toContain("55% (target 80%)");
  });

  it("says what slipped when under 70% of the plan was done", () => {
    const r = buildReport(data({ today: MONDAY_AFTER, dayLogs: days([2, 2, 2, 2, 2, 2, 2]) }), [], WEEK, NOW);
    expect(r.completion).toBe(40);
    expect(r.slipped.join(" ")).toMatch(/21 planned tasks were left/);
    expect(r.slipped.join(" ")).toMatch(/No time on .*Economics/);
  });

  it("shows only weekly averages for mood and sleep, and nothing when there are too few", () => {
    const withAvg = buildReport(data({ dayLogs: days([4, 4, 4, 4, 4, 4, 4]), habits: [{ weekStart: WEEK, moodAvg: 3.7, sleepAvg: 7.2, moodDays: 5, sleepDays: 5 }] }), [], WEEK, NOW);
    expect(withAvg).toMatchObject({ moodAvg: 3.7, sleepAvg: 7.2 });
    const without = buildReport(data({ dayLogs: days([4, 4, 4, 4, 4, 4, 4]), habits: [{ weekStart: WEEK, moodDays: 2, sleepDays: 1 }] }), [], WEEK, NOW);
    expect(without.moodAvg).toBeUndefined();
    expect(reportLines(without).flatMap((s) => s.lines).join(" ")).toContain("too few check-ins");
  });

  it("includes her Sunday note but never an unshared reflection", () => {
    const r = buildReport(
      data({
        dayLogs: days([4, 4, 4, 4, 4, 4, 4]),
        reviews: [{ id: WEEK, updatedAt: 1, weekStart: WEEK, answer: "PRIVATE ANSWER", sundayNote: "Geography maps went well.", done: true }],
        reflections: [{ id: "r1", updatedAt: 1, date: "2026-12-16", kind: "hard_today", text: "PRIVATE THOUGHT", shared: false }],
      }),
      [],
      WEEK,
      NOW,
    );
    expect(r.sundayNote).toBe("Geography maps went well.");
    expect(JSON.stringify(r)).not.toContain("PRIVATE");
  });

  it("marks a report built mid-week as incomplete and counts only the days so far", () => {
    const r = buildReport(data({ today: "2026-12-16", dayLogs: days([5, 5, 5]) }), [], WEEK, NOW);
    expect(r.complete).toBe(false);
    expect(r.targetMinutes).toBe(3 * 5 * 60);
  });

  it("renders as safe HTML for a future email", () => {
    const r = buildReport(data({ settings: { ...DEFAULT_SETTINGS, name: "<Asha>", planStart: "2026-12-11" }, dayLogs: days([4, 4, 4, 4, 4, 4, 4]) }), [], WEEK, NOW);
    const html = reportHtml(r);
    expect(html).toContain("&lt;Asha&gt;");
    expect(html).not.toContain("<Asha>");
    expect(html).toContain("One thing to say or do");
  });
});

describe("one suggested thing to say or do", () => {
  const base = { name: "Asha", studied: true, completion: 80, planned: 30, skipped: 0, streak: 2, status: "on_track" as const, finished: [] as string[] };

  it("asks about her, not the plan, after a week with no study", () => {
    expect(suggest({ ...base, studied: false })).toMatch(/hasn't logged any study.*how she is doing/);
  });
  it("puts a low week of mood before anything about study", () => {
    expect(suggest({ ...base, moodAvg: 2.2, quiet: { subject: "Economics", days: 6 } })).toMatch(/mood has been low/);
  });
  it("names the subject she has avoided and a chapter to ask about", () => {
    expect(suggest({ ...base, quiet: { subject: "Economics", days: 5, chapter: "Money and Banking" } })).toBe("She has avoided Economics for 5 days. Ask how Money and Banking is going, and offer to sit with her for the first 20 minutes.");
  });
  it("doesn't call four quiet days avoidance", () => {
    expect(suggest({ ...base, quiet: { subject: "Economics", days: 4 } })).not.toMatch(/avoided/);
  });
  it("points at a paper well under target", () => {
    expect(suggest({ ...base, lowPaper: { subject: "History", percent: 55, target: 80 } })).toMatch(/History paper came in at 55% against a target of 80%/);
  });
  it("mentions the plan only when under half was done", () => {
    expect(suggest({ ...base, completion: 40 })).toMatch(/about 40% of the plan/);
    expect(suggest({ ...base, completion: 55 })).not.toMatch(/of the plan/);
  });
  it("praises a streak when nothing is wrong", () => {
    expect(suggest({ ...base, streak: 9 })).toMatch(/noticed the 9-day streak/);
  });
  it("always has something kind to say", () => {
    expect(suggest(base)).toMatch(/listen/);
  });

  it("works out the avoided subject from her day logs", () => {
    const logs = [log("2026-12-13", 5, 3, { minutesBySubject: { economics: 60 } }), ...days([4, 4, 4, 4, 4, 4, 4])];
    expect(quietDays({ dayLogs: logs }, "economics", SUNDAY, "2026-12-11")).toBe(7);
    expect(quietDays({ dayLogs: logs }, "history", SUNDAY, "2026-12-11")).toBe(0);
    const r = buildReport(data({ dayLogs: logs }), [], WEEK, NOW);
    expect(r.suggestion).toMatch(/avoided (Geography|Political Science|English Core|Economics) for \d+ days/);
  });
});
