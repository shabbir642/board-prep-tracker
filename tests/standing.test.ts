import { describe, expect, it } from "vitest";
import { CHAPTERS } from "@/data/chapters";
import { fixNext, readingPace, subjectStanding, type Prog } from "@/lib/standing";
import { clockLabel, finishEstimate } from "@/lib/view";

const base: Prog = { status: "not_started", confidence: 3 };
const withMap = (m: Record<string, Partial<Prog>>) => (id: string) => ({ ...base, ...m[id] });
const history = CHAPTERS.filter((c) => c.subject === "history" && c.inSyllabus);

describe("subject standing", () => {
  it("counts chapters read and revised, and leaves hidden ones out", () => {
    const [a, b, c] = history;
    const s = subjectStanding(CHAPTERS, withMap({ [a.id]: { status: "read" }, [b.id]: { status: "practised" }, [c.id]: { hidden: true } }), [], "history", 80);
    expect(s.chapters).toBe(history.length - 1);
    expect(s.read).toBe(2);
    expect(s.revised).toBe(1);
    expect(s.latest).toBeUndefined();
    expect(s.gap).toBeUndefined();
  });

  it("reports the latest and best paper against the target", () => {
    const s = subjectStanding(
      CHAPTERS,
      () => base,
      [
        { subject: "history", date: "2027-01-12", marks: 60, maxMarks: 80 },
        { subject: "history", date: "2027-01-20", marks: 52, maxMarks: 80 },
        { subject: "history", date: "2027-01-25", maxMarks: 80 },
        { subject: "history", date: "2027-01-26", marks: 70, maxMarks: 80, deleted: true },
        { subject: "english", date: "2027-01-27", marks: 79, maxMarks: 80 },
      ],
      "history",
      80,
    );
    expect(s.papersDone).toBe(2);
    expect(s.latest).toMatchObject({ marks: 52, percent: 65, date: "2027-01-20" });
    expect(s.best).toMatchObject({ marks: 60, percent: 75 });
    expect(s.gap).toBe(-15);
  });
});

describe("what to fix next", () => {
  it("puts a chapter that cost marks in a paper first, even if she marked it confident", () => {
    const weak = history[history.length - 1];
    const list = fixNext(CHAPTERS, withMap({ [weak.id]: { status: "confident", confidence: 5 } }), new Set([weak.id]));
    expect(list[0].chapter.id).toBe(weak.id);
    expect(list[0].reason).toBe("weak_paper");
  });

  it("never lists more than two chapters of one subject, and skips confident, hidden and low-priority ones", () => {
    const [a, b] = history;
    const list = fixNext(CHAPTERS, withMap({ [a.id]: { status: "confident" }, [b.id]: { lowPriority: true } }), new Set(), 5);
    expect(list).toHaveLength(5);
    const counts = new Map<string, number>();
    for (const x of list) counts.set(x.chapter.subject, (counts.get(x.chapter.subject) ?? 0) + 1);
    expect(Math.max(...counts.values())).toBeLessThanOrEqual(2);
    expect(list.map((x) => x.chapter.id)).not.toContain(a.id);
    expect(list.map((x) => x.chapter.id)).not.toContain(b.id);
  });

  it("leaves out skills, which have their own checklists", () => {
    const all = fixNext(CHAPTERS, () => base, new Set(), 20);
    expect(all.some((x) => x.chapter.kind === "skill")).toBe(false);
    expect(subjectStanding(CHAPTERS, () => base, [], "english", 80).chapters).toBe(CHAPTERS.filter((c) => c.subject === "english" && c.inSyllabus && c.kind !== "skill").length);
  });

  it("says why each chapter is there", () => {
    const [a, b] = history;
    const all = Object.fromEntries(CHAPTERS.map((c) => [c.id, { status: "confident" as const }]));
    const list = fixNext(CHAPTERS, withMap({ ...all, [a.id]: { status: "read", confidence: 2 }, [b.id]: { status: "read", confidence: 4 } }), new Set());
    expect(list.map((x) => [x.chapter.id, x.reason]).sort()).toEqual(
      [
        [a.id, "low_confidence"],
        [b.id, "needs_revision"],
      ].sort(),
    );
  });
});

describe("reading pace", () => {
  const total = CHAPTERS.filter((c) => c.inSyllabus && c.kind !== "skill").length;

  it("does not judge the first week", () => {
    const p = readingPace(CHAPTERS, () => base, "2026-12-16", "2027-01-10", "2026-12-14");
    expect(p.left).toBe(total);
    expect(p.state).toBe("starting");
    expect(p.perWeek).toBe(Math.ceil((total * 7) / 25));
  });

  it("is behind when last week's reads are fewer than the weekly need, and on track otherwise", () => {
    const some = Object.fromEntries(history.slice(0, 2).map((c) => [c.id, { status: "read" as const, readOn: "2026-12-28" }]));
    expect(readingPace(CHAPTERS, withMap(some), "2026-12-30", "2027-01-10", "2026-12-14").state).toBe("behind");
    const most = Object.fromEntries(CHAPTERS.slice(3).map((c) => [c.id, { status: "read" as const, readOn: "2026-12-29" }]));
    const p = readingPace(CHAPTERS, withMap(most), "2026-12-30", "2027-01-10", "2026-12-14");
    expect(p.lastWeek).toBeGreaterThanOrEqual(p.perWeek);
    expect(p.state).toBe("on_track");
  });

  it("knows when everything is read and when the date has passed", () => {
    expect(readingPace(CHAPTERS, () => ({ status: "read", confidence: 3 }), "2026-12-30", "2027-01-10", "2026-12-14").state).toBe("done");
    expect(readingPace(CHAPTERS, () => base, "2027-01-11", "2027-01-10", "2026-12-14").state).toBe("past");
  });
});

describe("finish time for today's tasks", () => {
  const at = (ist: string) => Date.parse(`2026-12-14T${ist}:00+05:30`);

  it("adds a ten-minute break for each full hour and rounds to five minutes", () => {
    const f = finishEstimate(at("16:02"), 130)!; // 130 min of work + 20 min of breaks
    expect(clockLabel(f.at)).toBe("6:35 pm");
    expect(f.late).toBe(false);
  });

  it("gives no time when nothing is left, and flags a finish past 10:30 pm", () => {
    expect(finishEstimate(at("16:00"), 0)).toBeNull();
    expect(finishEstimate(at("20:30"), 120)!.late).toBe(true);
    expect(finishEstimate(at("23:30"), 60)!.late).toBe(true);
  });
});
