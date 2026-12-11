import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/chapters";
import { atRisk, behindPlan, coverage, type ProgressView } from "@/lib/coverage";
import { computeStreak, missedRun } from "@/lib/streak";
import { lighterDayReason, lowMoodStreak, skippingMost, sleepHours } from "@/lib/burnout";
import { realDates } from "./helpers";

const base: ProgressView = { status: "not_started", confidence: 3 };
const withMap = (m: Record<string, Partial<ProgressView>>) => (id: string) => ({ ...base, ...m[id] });

describe("coverage, at risk, behind plan", () => {
  it("is 0 at the start and 1 when every chapter is confident", () => {
    expect(coverage(CHAPTERS, () => base, "history")).toBe(0);
    expect(coverage(CHAPTERS, () => ({ status: "confident", confidence: 5 }), "history")).toBe(1);
  });

  it("weights high-priority chapters more than low ones", () => {
    const high = coverage(CHAPTERS, withMap({ "his-vijayanagara": { status: "confident" } }), "history");
    const low = coverage(CHAPTERS, withMap({ "his-peasants": { status: "confident" } }), "history");
    expect(high).toBeGreaterThan(low);
  });

  it("ignores hidden and out-of-syllabus chapters", () => {
    const all = withMap(Object.fromEntries(CHAPTERS.filter((c) => c.subject === "history" && c.id !== "his-kinship").map((c) => [c.id, { status: "confident" as const }])));
    expect(coverage(CHAPTERS, all, "history")).toBeLessThan(1);
    const hidden = (id: string) => ({ ...all(id), hidden: id === "his-kinship" });
    expect(coverage(CHAPTERS, hidden, "history")).toBe(1);
  });

  it("flags low-confidence chapters only when the exam is within 14 days", () => {
    const p = withMap({ "his-bricks": { confidence: 2 }, "eco-budget": { confidence: 1 } });
    expect(atRisk(CHAPTERS, p, realDates, "2027-01-20").length).toBe(0);
    const risky = atRisk(CHAPTERS, p, realDates, "2027-02-15").map((c) => c.id);
    expect(risky).toEqual(["his-bricks"]);
    expect(atRisk(CHAPTERS, p, realDates, "2027-03-12").map((c) => c.id)).toEqual(["eco-budget"]);
  });

  it("lists chapters whose first read is overdue against the baseline", () => {
    const baseline = { "read:his-bricks": "2026-12-12", "read:his-rebels": "2026-12-20" };
    const p = withMap({});
    expect(behindPlan(CHAPTERS, p, baseline, "2026-12-15").map((c) => c.id)).toEqual(["his-bricks"]);
    const done = withMap({ "his-bricks": { status: "read" } });
    expect(behindPlan(CHAPTERS, done, baseline, "2026-12-15")).toEqual([]);
  });
});

describe("streak with one rest day a week", () => {
  const since = "2026-12-07"; // a Monday
  it("counts consecutive studied days", () => {
    const s = computeStreak(new Set(["2026-12-07", "2026-12-08", "2026-12-09"]), "2026-12-09", since);
    expect(s.current).toBe(3);
    expect(s.best).toBe(3);
  });

  it("does not break on a single rest day in a week", () => {
    const s = computeStreak(new Set(["2026-12-07", "2026-12-08", "2026-12-10"]), "2026-12-10", since);
    expect(s.current).toBe(3);
    expect(s.history.find((h) => h.day === "2026-12-09")!.state).toBe("rest");
    expect(s.restUsedThisWeek).toBe(true);
  });

  it("breaks on a second missed day in the same week", () => {
    const s = computeStreak(new Set(["2026-12-07", "2026-12-09", "2026-12-11"]), "2026-12-11", since);
    expect(s.current).toBe(1);
    expect(s.best).toBe(2);
  });

  it("gives a fresh rest day each week and leaves today pending", () => {
    const studied = new Set(["2026-12-07", "2026-12-08", "2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13", "2026-12-15"]);
    const s = computeStreak(studied, "2026-12-16", since);
    expect(s.current).toBe(7);
    expect(s.history.at(-1)!.state).toBe("pending");
  });

  it("counts missed days in a row", () => {
    expect(missedRun(new Set(["2026-12-07"]), "2026-12-10", since)).toBe(2);
    expect(missedRun(new Set(["2026-12-09"]), "2026-12-10", since)).toBe(0);
  });
});

describe("burnout guard", () => {
  it("suggests a lighter day after three low-mood days in a row", () => {
    const moods = [
      { date: "2026-12-12", mood: 2 },
      { date: "2026-12-13", mood: 1 },
      { date: "2026-12-14", mood: 2 },
    ];
    expect(lowMoodStreak(moods, "2026-12-14")).toBe(true);
    expect(lowMoodStreak(moods, "2026-12-15")).toBe(true); // today not entered yet
    expect(lowMoodStreak(moods, "2026-12-16")).toBe(false);
    expect(lowMoodStreak([...moods.slice(0, 2), { date: "2026-12-14", mood: 4 }], "2026-12-14")).toBe(false);
    expect(lighterDayReason(moods, [], "2026-12-14")).toBe("low_mood");
  });

  it("suggests a lighter day when most tasks were skipped two days running", () => {
    const load = [
      { date: "2026-12-12", planned: 5, done: 1, partial: 0 },
      { date: "2026-12-13", planned: 6, done: 2, partial: 1 },
    ];
    expect(skippingMost(load, "2026-12-14")).toBe(true);
    expect(skippingMost([load[0], { date: "2026-12-13", planned: 6, done: 4, partial: 0 }], "2026-12-14")).toBe(false);
    expect(lighterDayReason([], load, "2026-12-14")).toBe("skipping");
    expect(lighterDayReason([], [], "2026-12-14")).toBeNull();
  });

  it("works out sleep across midnight", () => {
    expect(sleepHours("23:15", "06:45")).toBe(7.5);
    expect(sleepHours("01:00", "08:00")).toBe(7);
    expect(sleepHours(undefined, "08:00")).toBeUndefined();
  });
});
