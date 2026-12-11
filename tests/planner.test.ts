import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/chapters";
import { addDays, daysBetween, eachDay } from "@/lib/dates";
import {
  adjustedText,
  capacityMin,
  clatAllowed,
  generatePlan,
  interleave,
  phaseOf,
  reflow,
  revisionDates,
  warningText,
  type HistoryTask,
} from "@/lib/planner";
import type { PlanTask } from "@/lib/types";
import { config, input, realDates } from "./helpers";

const PREP_KINDS = new Set(["first_read", "practise", "mock", "final_pass", "check_paper", "weak_fix"]);
const byDay = (tasks: PlanTask[]) => {
  const m = new Map<string, PlanTask[]>();
  for (const t of tasks) m.set(t.date, [...(m.get(t.date) ?? []), t]);
  return m;
};
const core = (list: PlanTask[]) => list.filter((t) => t.kind !== "drill" && t.kind !== "clat" && t.kind !== "exam");

describe("phases and capacity", () => {
  const cfg = config();
  it("uses the phase dates from the brief", () => {
    expect(phaseOf("2026-12-11", cfg)).toBe("A");
    expect(phaseOf("2027-01-10", cfg)).toBe("A");
    expect(phaseOf("2027-01-11", cfg)).toBe("B");
    expect(phaseOf("2027-02-08", cfg)).toBe("B");
    expect(phaseOf("2027-02-09", cfg)).toBe("C");
    expect(phaseOf("2027-02-20", cfg)).toBe("C");
    expect(phaseOf("2027-02-21", cfg)).toBe("D");
    expect(phaseOf("2027-03-24", cfg)).toBe("D");
    expect(phaseOf("2027-03-25", cfg)).toBe("after");
  });

  it("makes revision-only days about 70% of normal hours", () => {
    expect(capacityMin("2027-01-15", cfg)).toBe(360);
    expect(capacityMin("2027-02-22", cfg)).toBe(250); // 70% of 360, rounded to 5
  });

  it("makes an accepted lighter day about 60% of planned hours", () => {
    expect(capacityMin("2027-01-15", config({ lightDays: ["2027-01-15"] }))).toBe(215);
  });
});

describe("spaced revision", () => {
  it("schedules revisions at +3, +7 and +21 days", () => {
    expect(revisionDates("2026-12-11", "2027-02-20")).toEqual(["2026-12-14", "2026-12-18", "2027-01-01"]);
  });

  it("pulls revisions earlier when the deadline is closer", () => {
    const dates = revisionDates("2027-02-10", "2027-02-20");
    expect(dates).toEqual(["2027-02-13", "2027-02-17", "2027-02-20"]);
    const late = revisionDates("2027-02-17", "2027-02-20");
    expect(late).toEqual(["2027-02-18", "2027-02-19", "2027-02-20"]);
    for (const d of late) expect(d <= "2027-02-20").toBe(true);
  });

  it("plans the revisions of a chapter after its first read, in order", () => {
    const { tasks } = generatePlan(input());
    const read = tasks.find((t) => t.id === "read:his-vijayanagara")!;
    const r1 = tasks.find((t) => t.id === "rev1:his-vijayanagara")!;
    const r2 = tasks.find((t) => t.id === "rev2:his-vijayanagara")!;
    const r3 = tasks.find((t) => t.id === "rev3:his-vijayanagara")!;
    expect(daysBetween(read.date, r1.date)).toBeGreaterThanOrEqual(3);
    expect(daysBetween(read.date, r2.date)).toBeGreaterThanOrEqual(7);
    expect(daysBetween(read.date, r3.date)).toBeGreaterThanOrEqual(21);
    expect(r1.date < r2.date && r2.date < r3.date).toBe(true);
  });
});

describe("plan generation", () => {
  const plan = generatePlan(input());
  const days = byDay(plan.tasks);

  it("plans a first read for every in-syllabus chapter, and none for removed ones", () => {
    const reads = plan.tasks.filter((t) => t.kind === "first_read");
    const expected = CHAPTERS.filter((c) => c.inSyllabus && c.kind !== "skill");
    expect(reads.length).toBe(expected.length);
    expect(reads.some((t) => t.chapterId === "his-partition")).toBe(false);
    expect(reads.some((t) => t.chapterId === "his-mughal-courts")).toBe(false);
  });

  it("finishes the first pass in Phase A at a normal pace, high-priority chapters early", () => {
    const reads = plan.tasks.filter((t) => t.kind === "first_read");
    for (const r of reads) expect(r.date <= "2027-01-10", `${r.id} on ${r.date}`).toBe(true);
    const date = (id: string) => reads.find((t) => t.chapterId === id)!.date;
    expect(date("his-vijayanagara") < date("his-peasants")).toBe(true);
    expect(date("eco-national-income") < date("eco-environment")).toBe(true);
  });

  it("never schedules new-chapter or full-paper work after the preparation deadline", () => {
    for (const hours of [2, 4, 6, 10]) {
      const p = generatePlan(input({ config: config({ hoursPerDay: hours }) }));
      for (const t of p.tasks) {
        if (PREP_KINDS.has(t.kind)) expect(t.date <= "2027-02-20", `${hours}h ${t.id} on ${t.date}`).toBe(true);
      }
    }
  });

  it("keeps that rule when she starts late and is far behind", () => {
    const p = generatePlan(input({ today: "2027-02-10", config: config({ hoursPerDay: 3 }) }));
    for (const t of p.tasks) {
      if (PREP_KINDS.has(t.kind)) expect(t.date <= "2027-02-20").toBe(true);
    }
    // What cannot fit is reported, kindly, instead of spilling into revision week.
    const w = p.warnings.filter((x) => x.kind === "chapters_wont_fit");
    expect(w.length).toBeGreaterThan(0);
    const text = warningText(w[0], (s) => s, "20 Feb");
    expect(text).toMatch(/won't be covered by 20 Feb/);
    expect(text).toMatch(/min\/day or mark/);
  });

  it("schedules six full timed papers per subject in Phases B and C, sample paper first", () => {
    const mocks = plan.tasks.filter((t) => t.kind === "mock");
    expect(mocks.length).toBe(30);
    for (const s of ["history", "geography", "polsci", "english", "economics"]) {
      const mine = mocks.filter((t) => t.subject === s).sort((a, b) => (a.date < b.date ? -1 : 1));
      expect(mine.length).toBe(6);
      expect(mine[0].paperId).toBe(`sqp-${s}`);
      expect(mine.filter((t) => t.paperId!.startsWith("2026-")).length).toBe(2);
      expect(mine.filter((t) => t.paperId!.startsWith("2025-")).length).toBe(2);
      expect(mine.filter((t) => t.paperId!.startsWith("2024-")).length).toBe(1);
    }
    for (const t of mocks) {
      expect(t.date >= "2027-01-11" && t.date <= "2027-02-20", `${t.id} on ${t.date}`).toBe(true);
    }
    // Never two full papers on one day.
    for (const [, list] of days) expect(list.filter((t) => t.kind === "mock").length).toBeLessThanOrEqual(1);
  });

  it("gives every preparation day 3–6 concrete tasks plus one drill", () => {
    for (const d of eachDay("2026-12-11", "2027-02-20")) {
      const list = days.get(d) ?? [];
      const c = core(list);
      const hasMock = c.some((t) => t.kind === "mock");
      expect(c.length, d).toBeLessThanOrEqual(6);
      if (!hasMock) expect(c.length, d).toBeGreaterThanOrEqual(d === "2026-12-11" ? 1 : 3);
      expect(list.filter((t) => t.kind === "drill").length, d).toBe(1);
    }
  });

  it("fills the day up to her hours without going over", () => {
    for (const d of eachDay("2026-12-11", "2027-02-20")) {
      const list = (days.get(d) ?? []).filter((t) => !t.optional);
      const total = list.reduce((n, t) => n + t.minutes, 0);
      expect(total, d).toBeLessThanOrEqual(360 + 10);
    }
  });

  it("interleaves subjects: never more than two hours of one subject in a row", () => {
    for (const [d, list] of days) {
      const ordered = [...list].sort((a, b) => a.order - b.order).filter((t) => t.kind !== "mock" && !t.optional);
      // With one exam left there is nothing to interleave with, so the rule cannot apply.
      if (new Set(ordered.map((t) => t.subject)).size < 2) continue;
      let run = 0;
      let last = "";
      for (const t of ordered) {
        run = t.subject === last ? run + t.minutes : t.minutes;
        last = t.subject;
        expect(run, `${d} ${t.subject}`).toBeLessThanOrEqual(120);
      }
    }
    const mixed = interleave([
      { subject: "history", minutes: 60, kind: "first_read" },
      { subject: "history", minutes: 60, kind: "first_read" },
      { subject: "history", minutes: 60, kind: "first_read" },
      { subject: "polsci", minutes: 30, kind: "revise" },
    ] as const satisfies { subject: "history" | "polsci"; minutes: number; kind: "first_read" | "revise" }[]);
    expect(mixed.map((t) => t.subject)).toEqual(["history", "polsci", "history", "history"]);
  });

  it("touches every subject often: no subject is left for 4 or more days in Phase A", () => {
    const last = new Map<string, string>();
    for (const d of eachDay("2026-12-11", "2027-01-10")) {
      for (const t of core(days.get(d) ?? [])) last.set(t.subject, d);
      if (d >= "2026-12-15") {
        for (const s of ["history", "geography", "polsci", "english", "economics"]) {
          expect(daysBetween(last.get(s) ?? "2026-12-10", d), `${s} on ${d}`).toBeLessThan(4);
        }
      }
    }
  });

  it("uses stable ids so regenerating the plan does not duplicate work", () => {
    const again = generatePlan(input());
    expect(again.tasks.map((t) => `${t.id}@${t.date}`)).toEqual(plan.tasks.map((t) => `${t.id}@${t.date}`));
    expect(new Set(plan.tasks.map((t) => t.id)).size).toBe(plan.tasks.length);
  });

  it("warns early at low hours instead of overfilling days", () => {
    const p = generatePlan(input({ config: config({ hoursPerDay: 2 }) }));
    expect(p.warnings.length).toBeGreaterThan(0);
    const d = byDay(p.tasks);
    for (const day of eachDay("2026-12-11", "2027-01-10")) {
      const total = (d.get(day) ?? []).filter((t) => !t.optional).reduce((n, t) => n + t.minutes, 0);
      expect(total, day).toBeLessThanOrEqual(130);
    }
  });

  it("skips chapters she hides and pushes low-priority ones to the back", () => {
    const p = generatePlan(
      input({
        progress: {
          "his-kinship": { status: "not_started", confidence: 3, hidden: true },
          "his-vijayanagara": { status: "not_started", confidence: 3, lowPriority: true },
        },
      }),
    );
    expect(p.tasks.some((t) => t.chapterId === "his-kinship")).toBe(false);
    const reads = p.tasks.filter((t) => t.kind === "first_read" && t.subject === "history").sort((a, b) => (a.date < b.date ? -1 : 1));
    expect(reads[reads.length - 1].chapterId).toBe("his-vijayanagara");
  });

  it("puts low-confidence chapters ahead of confident ones at the same level", () => {
    const p = generatePlan(
      input({
        progress: {
          "his-bricks": { status: "not_started", confidence: 5 },
          "his-rebels": { status: "not_started", confidence: 1 },
        },
      }),
    );
    const date = (id: string) => p.tasks.find((t) => t.id === `read:${id}`)!.date;
    expect(date("his-rebels") <= date("his-bricks")).toBe(true);
  });

  it("adds a guardian test as a task near its due date", () => {
    const p = generatePlan(input({ pendingTests: [{ id: "t1", title: "One-Party Dominance", subject: "polsci", due: "2026-12-19", minutes: 30 }] }));
    const t = p.tasks.find((x) => x.id === "test:t1")!;
    expect(t.date).toBe("2026-12-18");
    expect(t.kind).toBe("test");
  });

  it("brings a weak chapter back within a few days of the paper that exposed it", () => {
    const p = generatePlan(
      input({
        today: "2027-01-20",
        weakFixes: [{ id: "wf1", chapterId: "eco-money-banking", since: "2027-01-20" }],
      }),
    );
    const fix = p.tasks.find((t) => t.id === "fix:wf1")!;
    expect(fix.date <= "2027-01-23").toBe(true);
  });
});

describe("reflow after missed days", () => {
  it("moves untouched work forward and keeps what she did", () => {
    const now = 1_000;
    const day1 = generatePlan(input());
    const stored = reflow([], day1.tasks, "2026-12-11", now).tasks;
    const todays = stored.filter((t) => t.date === "2026-12-11" && t.kind === "first_read");
    expect(todays.length).toBeGreaterThanOrEqual(2);

    // She does one task on day 1, then misses three days.
    const done = { ...todays[0], status: "done" as const, doneAt: now };
    const after = stored.map((t) => (t.id === done.id ? done : t));
    const history: HistoryTask[] = [{ id: done.id, date: done.date, kind: done.kind, status: "done", chapterId: done.chapterId, minutes: done.minutes, subject: done.subject }];
    const day5 = generatePlan(input({ today: "2026-12-15", history, progress: { [done.chapterId!]: { status: "read", confidence: 3, readOn: "2026-12-11" } } }));
    const r = reflow(after, day5.tasks, "2026-12-15", now + 1);

    // The finished task is untouched.
    expect(r.tasks.find((t) => t.id === done.id)!.status).toBe("done");
    expect(r.tasks.find((t) => t.id === done.id)!.date).toBe("2026-12-11");
    // Nothing untouched is left in the past, and nothing is lost.
    expect(r.tasks.filter((t) => t.status === "todo" && t.date < "2026-12-15").length).toBe(0);
    const missed = todays[1];
    const movedTask = r.tasks.find((t) => t.id === missed.id)!;
    expect(movedTask.date >= "2026-12-15").toBe(true);
    expect(movedTask.movedFrom).toBe("2026-12-11");
    expect(r.moved).toBeGreaterThan(0);
    expect(adjustedText(r)).toMatch(/^Plan adjusted: \d+ tasks? moved forward/);
    // Every chapter still gets its first read before the deadline.
    const reads = r.tasks.filter((t) => t.kind === "first_read");
    expect(reads.length).toBe(CHAPTERS.filter((c) => c.inSyllabus && c.kind !== "skill").length);
    for (const t of reads) expect(t.date <= "2027-02-20").toBe(true);
    // No single day is overloaded by the catch-up.
    const d = byDay(r.tasks.filter((t) => t.status === "todo"));
    for (const [day, list] of d) {
      const total = list.filter((t) => !t.optional && t.date <= "2027-02-20").reduce((n, t) => n + t.minutes, 0);
      expect(total, day).toBeLessThanOrEqual(370);
    }
  });

  it("says nothing when there is nothing to move", () => {
    const p = generatePlan(input());
    const r = reflow([], p.tasks, "2026-12-11", 1);
    expect(r.moved).toBe(0);
    expect(adjustedText(r)).toBeNull();
  });

  it("does not refill today when she finishes a task", () => {
    const p = generatePlan(input());
    const todays = p.tasks.filter((t) => t.date === "2026-12-11" && !t.optional && t.kind !== "drill");
    const first = todays[0];
    const history: HistoryTask[] = [{ id: first.id, date: first.date, kind: first.kind, status: "done", chapterId: first.chapterId, minutes: first.minutes, subject: first.subject }];
    const p2 = generatePlan(input({ history, progress: { [first.chapterId!]: { status: "read", confidence: 3, readOn: "2026-12-11" } } }));
    const todays2 = p2.tasks.filter((t) => t.date === "2026-12-11" && !t.optional && t.kind !== "drill");
    expect(todays2.length).toBe(todays.length - 1);
    expect(todays2.map((t) => t.id)).toEqual(todays.slice(1).map((t) => t.id));
  });

  it("brings a skipped task back on a later day under a new id", () => {
    const p = generatePlan(input());
    const first = p.tasks.find((t) => t.date === "2026-12-11" && t.kind === "first_read")!;
    const history: HistoryTask[] = [{ id: first.id, date: first.date, kind: first.kind, status: "skipped", chapterId: first.chapterId, minutes: first.minutes, subject: first.subject }];
    const p2 = generatePlan(input({ history }));
    const retry = p2.tasks.find((t) => t.id === `${first.id}~2`)!;
    expect(retry).toBeTruthy();
    expect(retry.date > "2026-12-11").toBe(true);
    expect(p2.tasks.some((t) => t.id === first.id)).toBe(false);
  });
});

describe("revision-only phase and exam gaps", () => {
  const plan = generatePlan(input());
  const days = byDay(plan.tasks);
  const phaseD = plan.tasks.filter((t) => t.date > "2027-02-20");

  it("contains only revision work from 21 Feb to the last exam", () => {
    const allowed = new Set(["quick_revision", "notes", "writing", "reading", "map", "numericals", "drill", "exam_eve", "exam", "test"]);
    expect(phaseD.length).toBeGreaterThan(0);
    for (const t of phaseD) expect(allowed.has(t.kind), `${t.kind} on ${t.date}`).toBe(true);
    expect(phaseD.some((t) => t.kind === "mock" || t.kind === "first_read")).toBe(false);
    expect(phaseD.every((t) => t.date <= "2027-03-24")).toBe(true);
  });

  it("keeps revision days lighter than normal days", () => {
    for (const d of eachDay("2027-02-21", "2027-03-23")) {
      const total = (days.get(d) ?? []).reduce((n, t) => n + t.minutes, 0);
      expect(total, d).toBeLessThanOrEqual(250 + 10);
    }
    const typical = (days.get("2027-02-22") ?? []).reduce((n, t) => n + t.minutes, 0);
    expect(typical).toBeGreaterThanOrEqual(150);
  });

  it("revises the first exam's subject most before the first exam, with a light touch on others", () => {
    for (const d of ["2027-02-21", "2027-02-22", "2027-02-23"]) {
      const list = (days.get(d) ?? []).filter((t) => t.kind !== "drill");
      const hist = list.filter((t) => t.subject === "history").reduce((n, t) => n + t.minutes, 0);
      const other = list.filter((t) => t.subject !== "history").reduce((n, t) => n + t.minutes, 0);
      expect(hist, d).toBeGreaterThan(other);
      expect(other, d).toBeGreaterThan(0);
    }
  });

  it("uses the gap days between exams for the next subject", () => {
    // History is 25 Feb, English 2 Mar: 26 Feb – 28 Feb are English revision days.
    for (const d of ["2027-02-26", "2027-02-27", "2027-02-28"]) {
      const list = (days.get(d) ?? []).filter((t) => t.kind !== "drill");
      const eng = list.filter((t) => t.subject === "english").reduce((n, t) => n + t.minutes, 0);
      const total = list.reduce((n, t) => n + t.minutes, 0);
      expect(eng / total, d).toBeGreaterThan(0.6);
    }
    // After Political Science (9 Mar) the focus moves to Geography (16 Mar).
    const geoDay = (days.get("2027-03-11") ?? []).filter((t) => t.kind !== "drill");
    expect(geoDay.filter((t) => t.subject === "geography").length).toBeGreaterThan(geoDay.length / 2);
  });

  it("plans a short exam-eve day with the checklist and no full paper", () => {
    for (const [subject, date] of Object.entries(realDates)) {
      const eve = days.get(addDays(date, -1)) ?? [];
      expect(eve.some((t) => t.kind === "exam_eve" && t.subject === subject), subject).toBe(true);
      expect(eve.some((t) => t.kind === "mock"), subject).toBe(false);
      expect(eve.reduce((n, t) => n + t.minutes, 0), subject).toBeLessThanOrEqual(90);
      const examDay = days.get(date) ?? [];
      expect(examDay.some((t) => t.kind === "exam" && t.subject === subject), subject).toBe(true);
    }
  });

  it("prefers ★ repeated and high-priority chapters in revision week", () => {
    const hist = phaseD.filter((t) => t.kind === "quick_revision" && t.subject === "history" && t.date < "2027-02-25").map((t) => t.chapterId);
    expect(hist).toContain("his-vijayanagara");
    expect(hist).not.toContain("his-partition");
  });

  it("still works with placeholder dates (every exam on 25 Feb)", () => {
    const same = { history: "2027-02-25", geography: "2027-02-25", polsci: "2027-02-25", english: "2027-02-25", economics: "2027-02-25" };
    const p = generatePlan(input({ config: config({ examDates: same }) }));
    const d = byDay(p.tasks);
    const subjects = new Set((d.get("2027-02-22") ?? []).map((t) => t.subject));
    expect(subjects.size).toBeGreaterThanOrEqual(3);
    expect(p.tasks.every((t) => t.date <= "2027-02-25")).toBe(true);
    expect(new Set(p.tasks.map((t) => t.id)).size).toBe(p.tasks.length);
  });
});

describe("CLAT Bridge guardrail", () => {
  it("is allowed only in Phases A and B, when on, and when she is not behind", () => {
    expect(clatAllowed("A", false, true)).toBe(true);
    expect(clatAllowed("B", false, true)).toBe(true);
    expect(clatAllowed("C", false, true)).toBe(false);
    expect(clatAllowed("D", false, true)).toBe(false);
    expect(clatAllowed("A", true, true)).toBe(false);
    expect(clatAllowed("A", false, false)).toBe(false);
  });

  it("adds at most one optional 10–15 minute item a day, and none in Phases C and D", () => {
    const p = generatePlan(input());
    const d = byDay(p.tasks);
    for (const [day, list] of d) {
      const clat = list.filter((t) => t.kind === "clat");
      expect(clat.length, day).toBeLessThanOrEqual(1);
      if (day >= "2027-02-09") expect(clat.length, day).toBe(0);
      for (const t of clat) {
        expect(t.optional).toBe(true);
        expect(t.minutes >= 10 && t.minutes <= 15).toBe(true);
      }
    }
    expect((d.get("2026-12-20") ?? []).filter((t) => t.kind === "clat").length).toBe(1);
  });

  it("pauses today's item when she is behind on board tasks", () => {
    const p = generatePlan(input({ behind: true }));
    expect(p.tasks.some((t) => t.kind === "clat" && t.date === "2026-12-11")).toBe(false);
  });

  it("disappears completely with the Settings toggle off", () => {
    const p = generatePlan(input({ config: config({ clat: false }) }));
    expect(p.tasks.some((t) => t.kind === "clat")).toBe(false);
  });

  it("never displaces board work", () => {
    const on = generatePlan(input()).tasks.filter((t) => !t.optional);
    const off = generatePlan(input({ config: config({ clat: false }) })).tasks;
    expect(on.map((t) => `${t.id}@${t.date}`)).toEqual(off.map((t) => `${t.id}@${t.date}`));
  });
});

describe("lighter day", () => {
  it("plans about 60% of the usual load on an accepted lighter day", () => {
    const normal = generatePlan(input({ today: "2026-12-20" }));
    const light = generatePlan(input({ today: "2026-12-20", config: config({ lightDays: ["2026-12-20"] }) }));
    const total = (p: typeof normal) => p.tasks.filter((t) => t.date === "2026-12-20" && !t.optional).reduce((n, t) => n + t.minutes, 0);
    expect(total(light)).toBeLessThanOrEqual(225);
    expect(total(light)).toBeLessThan(total(normal));
    // The rest shifts forward instead of vanishing.
    const reads = light.tasks.filter((t) => t.kind === "first_read");
    expect(reads.length).toBe(normal.tasks.filter((t) => t.kind === "first_read").length);
  });
});
