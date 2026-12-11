"use client";

import { useMemo, useState } from "react";
import { Button, Card, EmptyState, PageTitle } from "@/components/ui";
import { SUBJECTS, subjectById } from "@/data/subjects";
import { planConfig } from "@/lib/actions";
import { addDays, daysBetween, eachDay, formatDay, formatShort, nowMs, weekStart, weekday, type Day } from "@/lib/dates";
import { downloadText } from "@/lib/download";
import { examsIcs, planIcs, reminderIcs } from "@/lib/ics";
import { PHASE_NAME, phaseDates, phaseOf, type Phase } from "@/lib/planner";
import { useSettings } from "@/lib/settings";
import { useTable } from "@/lib/store";
import type { PlanTask } from "@/lib/types";
import { useToday } from "@/lib/useToday";
import { minutesLabel, taskLine, titleOf } from "@/lib/view";
import { whenReady } from "@/components/ready";

const PHASE_TINT: Record<Phase, string> = {
  A: "var(--polsci-bg)",
  B: "var(--geography-bg)",
  C: "var(--accent-bg)",
  D: "var(--english-bg)",
  after: "transparent",
};

function DayList({ day, tasks, today }: { day: Day; tasks: PlanTask[]; today: Day }) {
  const mine = tasks.filter((t) => t.date === day).sort((a, b) => a.order - b.order);
  const total = mine.filter((t) => !t.optional).reduce((n, t) => n + t.minutes, 0);
  return (
    <Card className={day === today ? "border-primary" : ""}>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <h3 className="font-extrabold">
          {formatDay(day)}
          {day === today && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-xs text-primary-ink">Today</span>}
        </h3>
        <span className="text-xs font-bold text-ink-soft">{mine.length ? minutesLabel(total) : ""}</span>
      </div>
      {mine.length ? (
        <ul className="space-y-1.5">
          {mine.map((t) => {
            const sub = subjectById(t.subject);
            return (
              <li key={t.id} className="flex items-start gap-2 text-sm">
                <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ background: sub.color }} aria-hidden="true" />
                <span className={`min-w-0 ${t.status === "done" ? "text-ink-soft line-through" : ""}`}>
                  <span className="font-bold">{sub.short}</span> · {titleOf(t)}
                  <span className="text-ink-soft">
                    {" "}
                    · {t.action}
                    {t.minutes ? ` (${t.minutes} min)` : ""}
                    {t.optional ? " · optional" : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-ink-soft">{day < today ? "Nothing recorded." : "Nothing planned."}</p>
      )}
    </Card>
  );
}

function PlanPage() {
  const today = useToday();
  const s = useSettings();
  const tasks = useTable("tasks");
  const [view, setView] = useState<"week" | "calendar">("week");
  const [anchor, setAnchor] = useState<Day | null>(null);
  const [picked, setPicked] = useState<Day | null>(null);
  const [remindAt, setRemindAt] = useState("16:00");
  const cfg = planConfig();
  const pd = phaseDates(cfg);
  const cur = anchor ?? today;

  const byDay = useMemo(() => {
    const m = new Map<Day, { minutes: number; count: number; done: number }>();
    for (const t of tasks) {
      if (t.optional || t.kind === "exam") continue;
      const e = m.get(t.date) ?? { minutes: 0, count: 0, done: 0 };
      e.minutes += t.minutes;
      e.count++;
      if (t.status === "done") e.done++;
      m.set(t.date, e);
    }
    return m;
  }, [tasks]);
  const examByDay = useMemo(() => {
    const m = new Map<Day, string[]>();
    for (const sub of SUBJECTS) m.set(s.examDates[sub.id], [...(m.get(s.examDates[sub.id]) ?? []), sub.short]);
    return m;
  }, [s.examDates]);

  const exportPlan = () => {
    const days = eachDay(today, pd.lastExam).map((d) => {
      const mine = tasks.filter((t) => t.date === d && t.status === "todo" && !t.optional).sort((a, b) => a.order - b.order);
      return { date: d, lines: mine.map(taskLine), minutes: mine.reduce((n, t) => n + t.minutes, 0) };
    });
    downloadText("board-prep-plan.ics", planIcs(days, nowMs()), "text/calendar");
  };
  const exportReminder = () => {
    const [h, m] = remindAt.split(":").map(Number);
    downloadText("study-reminder.ics", reminderIcs({ from: today, until: pd.lastExam, hour: h || 16, minute: m || 0, now: nowMs() }), "text/calendar");
  };
  const exportExams = () => {
    downloadText("board-exams.ics", examsIcs(SUBJECTS.map((x) => ({ subject: x.name, date: s.examDates[x.id] })), nowMs()), "text/calendar");
  };

  if (!tasks.length) {
    return (
      <>
        <PageTitle title="Plan" />
        <EmptyState title="Your plan isn't built yet" hint="Open Today once and it appears here." />
      </>
    );
  }

  const ws = weekStart(cur);
  const week = eachDay(ws, addDays(ws, 6));
  const phase = phaseOf(cur, cfg);

  // Calendar month containing the anchor day.
  const monthStart = `${cur.slice(0, 8)}01`;
  const nextMonth = addDays(monthStart, 32).slice(0, 8) + "01";
  const monthDays = eachDay(monthStart, addDays(nextMonth, -1));
  const lead = (weekday(monthStart) + 6) % 7;
  const monthLabel = new Date(`${monthStart}T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });

  return (
    <>
      <PageTitle
        title="Plan"
        sub={`Phase ${phase === "after" ? "—" : phase}: ${PHASE_NAME[phase]} · preparation ends ${formatShort(s.prepDeadline)}`}
        right={
          <div className="flex rounded-xl border border-line bg-surface p-1" role="tablist" aria-label="Plan view">
            {(["week", "calendar"] as const).map((v) => (
              <button
                key={v}
                type="button"
                role="tab"
                aria-selected={view === v}
                onClick={() => setView(v)}
                className={`min-h-11 rounded-lg px-4 text-sm font-bold capitalize ${view === v ? "bg-primary text-primary-ink" : "text-ink-soft"}`}
              >
                {v}
              </button>
            ))}
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap gap-2 text-xs font-bold">
        {(
          [
            ["A", `until ${formatShort(pd.aEnd)}`],
            ["B", `until ${formatShort(pd.bEnd)}`],
            ["C", `until ${formatShort(pd.cEnd)}`],
            ["D", `until ${formatShort(pd.lastExam)}`],
          ] as [Phase, string][]
        ).map(([p, label]) => (
          <span key={p} className="rounded-full px-2.5 py-1" style={{ background: PHASE_TINT[p] }}>
            {p} · {PHASE_NAME[p]} · {label}
          </span>
        ))}
      </div>

      <div className="mb-3 flex items-center justify-between gap-2">
        <Button variant="soft" size="sm" onClick={() => setAnchor(view === "week" ? addDays(ws, -7) : addDays(monthStart, -1))}>
          ‹ {view === "week" ? "Earlier" : "Previous"}
        </Button>
        <button type="button" className="min-h-11 px-2 text-sm font-extrabold" onClick={() => setAnchor(null)}>
          {view === "week" ? `${formatShort(ws)} – ${formatShort(addDays(ws, 6))}` : monthLabel}
          {cur !== today && <span className="ml-2 font-bold text-primary">Back to today</span>}
        </button>
        <Button variant="soft" size="sm" onClick={() => setAnchor(view === "week" ? addDays(ws, 7) : nextMonth)}>
          {view === "week" ? "Later" : "Next"} ›
        </Button>
      </div>

      {view === "week" ? (
        <div className="grid gap-3 wide:grid-cols-2">
          {week.map((d) => (
            <DayList key={d} day={d} tasks={tasks} today={today} />
          ))}
        </div>
      ) : (
        <>
          <Card>
            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-bold text-ink-soft" aria-hidden="true">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>
            <div className="mt-1 grid grid-cols-7 gap-1">
              {Array.from({ length: lead }).map((_, i) => (
                <div key={`x${i}`} />
              ))}
              {monthDays.map((d) => {
                const e = byDay.get(d);
                const exams = examByDay.get(d);
                const ph = phaseOf(d, cfg);
                const inPlan = d >= s.planStart && d <= pd.lastExam;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setPicked(d)}
                    aria-label={`${formatDay(d)}${e ? `, ${e.count} tasks` : ""}${exams ? `, exam: ${exams.join(", ")}` : ""}`}
                    className={`flex min-h-14 flex-col items-center justify-start rounded-lg border p-1 text-xs ${
                      d === today ? "border-primary" : picked === d ? "border-ink-soft" : "border-transparent"
                    }`}
                    style={{ background: inPlan ? PHASE_TINT[ph] : undefined }}
                  >
                    <span className="font-extrabold">{Number(d.slice(8))}</span>
                    {exams ? (
                      <span className="rounded bg-primary px-1 text-[10px] font-bold leading-tight text-primary-ink">{exams.length > 2 ? "Exams" : exams.join("+")}</span>
                    ) : e ? (
                      <span className="text-[10px] font-bold leading-tight text-ink-soft">
                        {e.done === e.count ? "✓" : ""}
                        {minutesLabel(e.minutes).replace(" min", "m").replace(/ /g, "")}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </Card>
          <div className="mt-3">
            <DayList day={picked ?? (today >= monthStart && today < nextMonth ? today : monthStart)} tasks={tasks} today={today} />
          </div>
        </>
      )}

      <Card className="mt-4">
        <h2 className="font-extrabold">Put it in your calendar</h2>
        <p className="mt-0.5 text-sm text-ink-soft">
          Each button saves a small calendar file. Open it and choose Samsung Calendar or Google Calendar. Importing again after the plan changes updates the same entries.
        </p>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Button variant="soft" onClick={exportPlan}>
            Export plan to calendar (.ics)
          </Button>
          <Button variant="soft" onClick={exportExams}>
            Export exam dates
          </Button>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block">
            <span className="mb-1 block text-sm font-bold">Daily reminder time</span>
            <input type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} className="min-h-12 rounded-xl border border-line bg-surface px-3" />
          </label>
          <Button onClick={exportReminder}>Add daily study reminder to calendar</Button>
        </div>
        <p className="mt-2 text-xs text-ink-soft">
          {daysBetween(today, s.prepDeadline) >= 0 ? `${daysBetween(today, s.prepDeadline)} days of preparation left.` : "Preparation is complete: revision only from here."}
        </p>
      </Card>
    </>
  );
}

export default whenReady(PlanPage);
