import { describe, expect, it } from "vitest";
import { CHAPTERS, chapterById, shortTitle } from "@/data/chapters";
import { CLAT_CHAPTER_IDS } from "@/data/clatLinks";
import { subjectById } from "@/data/subjects";
import type { ProgressView } from "@/lib/coverage";
import { dayHours, hoursSeries, weekSummary, type WeekInput, type WeekTask } from "@/lib/stats";
import type { DayLog, PaperAttempt } from "@/lib/types";
import { realDates } from "./helpers";

const log = (date: string, p: Partial<DayLog> = {}): DayLog => ({
  id: date, updatedAt: 1, date, planned: 5, plannedMinutes: 300, done: 4, partial: 0, skipped: 1, minutesBySubject: { history: 100, polsci: 60 }, ...p,
});
const each = <T,>(v: T) => ({ history: v, geography: v, polsci: v, english: v, economics: v });
const base: ProgressView = { status: "not_started", confidence: 3 };

function input(p: Partial<WeekInput> = {}): WeekInput {
  return {
    weekStart: "2026-12-14",
    today: "2026-12-20",
    since: "2026-12-11",
    dayLogs: [],
    tasks: [],
    papers: [],
    chapters: CHAPTERS,
    progress: () => base,
    baseline: {},
    examDates: realDates,
    targetMinutesPerDay: 300,
    targets: each(80),
    openWeakFixes: [],
    streak: 0,
    clatChapterIds: CLAT_CHAPTER_IDS,
    subjectName: (s) => subjectById(s).name,
    chapterName: (id) => shortTitle(chapterById(id)!),
    ...p,
  };
}

describe("hours per day", () => {
  it("uses tracked minutes, and shows extra reported time as 'other'", () => {
    expect(dayHours("2026-12-14", log("2026-12-14"))).toMatchObject({ total: 160, other: 0 });
    expect(dayHours("2026-12-14", log("2026-12-14", { hoursReported: 4 }))).toMatchObject({ total: 240, other: 80 });
    expect(dayHours("2026-12-14", log("2026-12-14", { hoursReported: 1 }))).toMatchObject({ total: 160, other: 0 });
    expect(dayHours("2026-12-14")).toMatchObject({ total: 0, other: 0 });
  });

  it("gives one entry per day for the last 14 days, with gaps as zero", () => {
    const s = hoursSeries([log("2026-12-18"), log("2026-12-01")], "2026-12-20");
    expect(s).toHaveLength(14);
    expect(s[0].day).toBe("2026-12-07");
    expect(s.at(-1)!.day).toBe("2026-12-20");
    expect(s.filter((d) => d.total > 0).map((d) => d.day)).toEqual(["2026-12-18"]);
  });
});

describe("weekly review", () => {
  it("adds up the week against the plan", () => {
    const w = weekSummary(input({ dayLogs: ["14", "15", "16", "17", "18", "19", "20"].map((d) => log(`2026-12-${d}`)), streak: 7 }));
    expect(w).toMatchObject({ planned: 35, done: 28, skipped: 7, minutes: 7 * 160, targetMinutes: 7 * 300 });
    expect(w.completion).toBeCloseTo(0.8);
    expect(w.wentWell.join(" ")).toContain("28 of 35");
    expect(w.wentWell.join(" ")).toContain("7-day streak");
    expect(w.minutesBySubject).toEqual({ history: 700, polsci: 420 });
  });

  it("only counts days inside the week, and only up to today", () => {
    const w = weekSummary(input({ today: "2026-12-16", dayLogs: [log("2026-12-13"), log("2026-12-14"), log("2026-12-21")] }));
    expect(w.planned).toBe(5);
    expect(w.targetMinutes).toBe(3 * 300);
    expect(w.quietSubjects).toEqual([]); // too early in the week to call a subject quiet
  });

  it("names quiet subjects and asks about the first one", () => {
    const w = weekSummary(input({ dayLogs: ["14", "15", "16", "17"].map((d) => log(`2026-12-${d}`)), today: "2026-12-17" }));
    expect(w.quietSubjects).toEqual(["geography", "english", "economics"]);
    expect(w.slipped.join(" ")).toContain("No time on Geography");
    expect(w.question).toContain("Geography");
  });

  it("lists chapters finished and behind, and papers well under target", () => {
    const tasks: WeekTask[] = [
      { id: "read:his-bricks", date: "2026-12-15", kind: "first_read", status: "done", subject: "history", chapterId: "his-bricks", minutes: 50 },
      { id: "read:pol-one-party", date: "2026-12-15", kind: "first_read", status: "skipped", subject: "polsci", chapterId: "pol-one-party", minutes: 50, skipReason: "tired" },
    ];
    const papers: PaperAttempt[] = [{ id: "sqp-history", updatedAt: 1, paperId: "sqp-history", subject: "history", date: "2026-12-19", status: "attempted", marks: 40, maxMarks: 80, weakChapters: [] }];
    const w = weekSummary(input({ tasks, papers, baseline: { "read:geo-primary": "2026-12-12" } }));
    expect(w.finishedChapters).toEqual(["his-bricks"]);
    expect(w.behind).toEqual(["geo-primary"]);
    expect(w.papers[0]).toMatchObject({ percent: 50, belowTarget: true });
    expect(w.slipped.join(" ")).toContain("50%");
    expect(w.slipped.join(" ")).toContain("Primary Activities");
  });

  it("suggests three focus chapters, behind-plan first, at most two per subject", () => {
    const w = weekSummary(input({ baseline: { "read:geo-secondary": "2026-12-12" } }));
    expect(w.focus).toHaveLength(3);
    const bySubject = new Map<string, number>();
    for (const f of w.focus) bySubject.set(f.subject, (bySubject.get(f.subject) ?? 0) + 1);
    expect(Math.max(...bySubject.values())).toBeLessThanOrEqual(2);
    // Confident and hidden chapters are never suggested.
    const done = weekSummary(input({ progress: (id) => (id === w.focus[0].chapterId ? { status: "confident", confidence: 5 } : base) }));
    expect(done.focus.map((f) => f.chapterId)).not.toContain(w.focus[0].chapterId);
  });

  it("puts a low-confidence chapter with a close exam at the top of the focus list", () => {
    const w = weekSummary(input({ weekStart: "2027-02-15", today: "2027-02-21", progress: (id) => (id === "his-peasants" ? { status: "read", confidence: 1 } : base) }));
    expect(w.focus[0]).toMatchObject({ chapterId: "his-peasants", reason: "at_risk" });
  });

  it("counts board minutes on CLAT-linked chapters for the Bridge card", () => {
    const tasks: WeekTask[] = [
      { id: "read:his-constitution", date: "2026-12-15", kind: "first_read", status: "done", subject: "history", chapterId: "his-constitution", minutes: 50 },
      { id: "rev1:his-constitution", date: "2026-12-18", kind: "revise", status: "partial", subject: "history", chapterId: "his-constitution", minutes: 30 },
      { id: "read:geo-primary", date: "2026-12-15", kind: "first_read", status: "done", subject: "geography", chapterId: "geo-primary", minutes: 50 },
      { id: "clat:2026-12-16", date: "2026-12-16", kind: "clat", status: "done", subject: "english", minutes: 10, optional: true },
    ];
    expect(CLAT_CHAPTER_IDS).toContain("his-constitution");
    const expected = 50 + 15 + 10 + (CLAT_CHAPTER_IDS.includes("geo-primary") ? 50 : 0);
    expect(weekSummary(input({ tasks })).clatMinutes).toBe(expected);
  });

  it("does not hold days before the plan started, or today's open tasks, against her", () => {
    // Plan started Friday 11 Dec; it is still Friday.
    const w = weekSummary(input({ weekStart: "2026-12-07", today: "2026-12-11", dayLogs: [log("2026-12-11", { planned: 7, done: 1, skipped: 0 })] }));
    expect(w).toMatchObject({ planned: 1, done: 1, targetMinutes: 300 });
    expect(w.quietSubjects).toEqual([]);
    expect(w.slipped).toEqual([]);
  });

  it("never comes back empty-handed on a blank week", () => {
    const w = weekSummary(input());
    expect(w.wentWell.length).toBeGreaterThan(0);
    expect(w.question.length).toBeGreaterThan(10);
  });
});
