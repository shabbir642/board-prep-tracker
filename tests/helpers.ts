import { CHAPTERS } from "@/data/chapters";
import type { PlanConfig, PlanInput } from "@/lib/planner";

export const realDates: PlanConfig["examDates"] = {
  history: "2027-02-25",
  english: "2027-03-02",
  polsci: "2027-03-09",
  geography: "2027-03-16",
  economics: "2027-03-24",
};

export function config(over: Partial<PlanConfig> = {}): PlanConfig {
  return {
    planStart: "2026-12-11",
    prepDeadline: "2027-02-20",
    firstExam: "2027-02-25",
    examDates: realDates,
    hoursPerDay: 6,
    mocksPerSubject: 6,
    lightDays: [],
    clat: true,
    ...over,
  };
}

export function input(over: Partial<PlanInput> = {}): PlanInput {
  return {
    today: "2026-12-11",
    config: config(),
    chapters: CHAPTERS,
    progress: {},
    history: [],
    attemptedPapers: [],
    pendingTests: [],
    weakFixes: [],
    writingAttempts: {},
    behind: false,
    clatChapterIds: ["his-constitution", "pol-intl-orgs", "eco-money-banking"],
    ...over,
  };
}
