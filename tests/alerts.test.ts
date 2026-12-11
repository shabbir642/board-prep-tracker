import { describe, expect, it } from "vitest";
import { DEFAULT_ALERT_PREFS, candidates, cleanPrefs, pickAlert, type AlertFacts, type SentAlert } from "@/lib/alerts";

const TODAY = "2026-12-17"; // a Thursday
const facts = (over: Partial<AlertFacts> = {}): AlertFacts => ({
  today: TODAY,
  name: "Asha",
  since: "2026-12-11",
  restDays: [],
  studiedDays: new Set(["2026-12-15", "2026-12-16", TODAY]),
  week: { weekStart: "2026-12-14", planned: 20, done: 18, partial: 0 },
  lowMood: false,
  waitingTests: [],
  papers: [],
  ...over,
});
const kinds = (f: AlertFacts) => candidates(f).map((a) => a.kind);
const paper = (percent: number, date = TODAY) => ({ id: "p1", label: "Sample paper", subject: "History", date, percent, target: 80 });

describe("alert rules", () => {
  it("raises nothing on an ordinary day", () => {
    expect(candidates(facts())).toEqual([]);
    expect(pickAlert(facts(), DEFAULT_ALERT_PREFS, [])).toBeNull();
  });

  it("no activity: two silent days, not one", () => {
    expect(kinds(facts({ studiedDays: new Set(["2026-12-15"]) }))).toEqual(["no_activity"]);
    expect(kinds(facts({ studiedDays: new Set(["2026-12-16"]) }))).toEqual([]);
  });
  it("no activity: a rest day she planned isn't silence, and days before the plan don't count", () => {
    expect(kinds(facts({ studiedDays: new Set(["2026-12-15"]), restDays: ["2026-12-16"] }))).toEqual([]);
    expect(kinds(facts({ today: "2026-12-11", studiedDays: new Set(), week: { weekStart: "2026-12-07", planned: 0, done: 0, partial: 0 } }))).toEqual([]);
  });

  it("behind plan: under 70% of the week's tasks, from Wednesday, with enough tasks to judge", () => {
    const week = (planned: number, done: number, partial = 0) => ({ weekStart: "2026-12-14", planned, done, partial });
    expect(kinds(facts({ week: week(20, 13) }))).toEqual(["behind_plan"]); // 65%
    expect(kinds(facts({ week: week(20, 14) }))).toEqual([]); // exactly 70% is not "more than 30% behind"
    expect(kinds(facts({ week: week(20, 12, 4) }))).toEqual([]); // partly-done counts half
    expect(kinds(facts({ week: week(4, 0) }))).toEqual([]); // too few tasks
    expect(kinds(facts({ today: "2026-12-15", studiedDays: new Set(["2026-12-15"]), week: week(10, 2) }))).toEqual([]); // only Tuesday
  });

  it("low mood: three low days in a row, flagged by the server without any numbers", () => {
    const a = candidates(facts({ lowMood: true }))[0];
    expect(a.kind).toBe("low_mood");
    expect(a.body).not.toMatch(/\d\s*(of|\/)\s*5/);
  });

  it("test waiting: names the oldest test and counts the rest", () => {
    const a = candidates(facts({ waitingTests: [{ id: "t2", title: "Newer", day: "2026-12-17" }, { id: "t1", title: "Older", day: "2026-12-15" }] }))[0];
    expect(a).toMatchObject({ kind: "test_waiting", key: "t1" });
    expect(a.body).toContain('"Older" and 1 more');
  });

  it("low mock: more than 15 points under target, in the last three days", () => {
    expect(kinds(facts({ papers: [paper(64)] }))).toEqual(["low_mock"]);
    expect(kinds(facts({ papers: [paper(65)] }))).toEqual([]); // exactly 15 under is not "more than"
    expect(kinds(facts({ papers: [paper(40, "2026-12-10")] }))).toEqual([]); // old news
  });
});

describe("at most one alert a day, and no nagging", () => {
  const busy = facts({ lowMood: true, studiedDays: new Set(["2026-12-14"]), papers: [paper(50)], week: { weekStart: "2026-12-14", planned: 20, done: 5, partial: 0 }, waitingTests: [{ id: "t1", title: "Quiz", day: TODAY }] });

  it("picks the most important one when several apply", () => {
    expect(kinds(busy)).toEqual(["low_mood", "no_activity", "low_mock", "behind_plan", "test_waiting"]);
    expect(pickAlert(busy, DEFAULT_ALERT_PREFS, [])?.kind).toBe("low_mood");
  });
  it("sends nothing more once today has its alert", () => {
    expect(pickAlert(busy, DEFAULT_ALERT_PREFS, [{ kind: "test_waiting", key: "t0", day: TODAY }])).toBeNull();
  });
  it("skips kinds he has switched off", () => {
    expect(pickAlert(busy, { ...DEFAULT_ALERT_PREFS, low_mood: false, no_activity: false }, [])?.kind).toBe("low_mock");
    expect(pickAlert(busy, cleanPrefs({ low_mood: false, no_activity: false, low_mock: false, behind_plan: false, test_waiting: false }), [])).toBeNull();
  });
  it("doesn't repeat the same thing the next day, but moves on to the next one", () => {
    const sent: SentAlert[] = [{ kind: "low_mood", key: "mood", day: "2026-12-16" }];
    expect(pickAlert(busy, DEFAULT_ALERT_PREFS, sent)?.kind).toBe("no_activity");
  });
  it("comes back to something still true after four days", () => {
    const f = facts({ waitingTests: [{ id: "t1", title: "Quiz", day: "2026-12-12" }] });
    expect(pickAlert(f, DEFAULT_ALERT_PREFS, [{ kind: "test_waiting", key: "t1", day: "2026-12-14" }])).toBeNull();
    expect(pickAlert(f, DEFAULT_ALERT_PREFS, [{ kind: "test_waiting", key: "t1", day: "2026-12-13" }])?.kind).toBe("test_waiting");
  });
  it("reports a paper score only once", () => {
    const f = facts({ today: "2026-12-20", studiedDays: new Set(["2026-12-19", "2026-12-20"]), papers: [paper(50, "2026-12-17")] });
    expect(pickAlert(f, DEFAULT_ALERT_PREFS, [{ kind: "low_mock", key: "p1", day: "2026-12-15" }])).toBeNull();
  });
  it("treats unknown or broken preferences as 'on'", () => {
    expect(cleanPrefs(null)).toEqual(DEFAULT_ALERT_PREFS);
    expect(cleanPrefs({ low_mood: "no", extra: true })).toEqual(DEFAULT_ALERT_PREFS);
  });
});
