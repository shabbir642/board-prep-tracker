"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LineChart, StackedBars } from "@/components/charts";
import { WeeklyReviewCard } from "@/components/WeeklyReviewCard";
import { Bar, Card, PageTitle } from "@/components/ui";
import { CHAPTERS } from "@/data/chapters";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { progressOf, studiedDays, weekInput } from "@/lib/actions";
import { average, sleepHours } from "@/lib/burnout";
import { coverage } from "@/lib/coverage";
import { addDays, eachDay, formatDay, formatShort, weekStart } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { hoursSeries, weekSummary } from "@/lib/stats";
import { useTable } from "@/lib/store";
import { computeStreak, type DayState } from "@/lib/streak";
import { useToday } from "@/lib/useToday";
import { minutesLabel } from "@/lib/view";
import { whenReady } from "@/components/ready";

const DOT: Record<DayState, string> = {
  studied: "bg-good",
  rest: "bg-accent",
  missed: "bg-line",
  pending: "border-2 border-dashed border-line",
};
const DOT_LABEL: Record<DayState, string> = { studied: "studied", rest: "rest day", missed: "missed", pending: "today, not done yet" };

function ProgressPage() {
  const s = useSettings();
  const today = useToday();
  const dayLogs = useTable("dayLogs");
  const chapters = useTable("chapters");
  const papers = useTable("papers");
  const checkins = useTable("checkins");
  const tasks = useTable("tasks");
  const focus = useTable("focus");
  const drills = useTable("drills");
  const [scoreSubject, setScoreSubject] = useState<SubjectId>("history");

  const hours = useMemo(() => hoursSeries(dayLogs, today), [dayLogs, today]);
  const hoursTotal = hours.reduce((n, d) => n + d.total, 0);

  const cover = useMemo(() => {
    void chapters;
    return SUBJECTS.map((sub) => ({ sub, value: coverage(CHAPTERS, progressOf, sub.id) }));
  }, [chapters]);

  const streak = useMemo(() => {
    void dayLogs;
    void focus;
    void drills;
    return computeStreak(studiedDays(), today, s.planStart);
  }, [dayLogs, focus, drills, today, s.planStart]);

  const sleep = useMemo(() => {
    const by = new Map(checkins.map((c) => [c.date, sleepHours(c.sleepAt, c.wakeAt)]));
    return eachDay(addDays(today, -13), today).map((d) => ({ day: d, hours: by.get(d) }));
  }, [checkins, today]);
  const sleepLogged = sleep.filter((d) => d.hours !== undefined);
  const sleepAvg = average(sleepLogged.map((d) => d.hours));

  const week = useMemo(() => {
    void tasks;
    void papers;
    void dayLogs;
    void chapters;
    return weekSummary(weekInput(weekStart(today), today));
  }, [tasks, papers, dayLogs, chapters, today]);

  const scored = papers
    .filter((a) => a.subject === scoreSubject && a.marks !== undefined)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((a) => ({ label: formatShort(a.date), value: (a.marks! / a.maxMarks) * 100 }));
  const scoreSub = subjectById(scoreSubject);
  const nothingYet = hoursTotal === 0 && !papers.length && streak.best === 0;

  return (
    <>
      <PageTitle title="Progress" sub="What you have actually done. No comparing with anyone else." />

      {nothingYet && (
        <Card className="mb-3 border-accent bg-accent-bg">
          <p className="font-extrabold">Nothing to show yet, and that&apos;s fine on day one.</p>
          <p className="text-sm">Finish one task on Today and this page starts filling in.</p>
          <Link href="/" className="mt-2 inline-flex min-h-12 items-center rounded-xl bg-primary px-4 font-bold text-primary-ink">
            Go to Today
          </Link>
        </Card>
      )}

      <div className="grid gap-3 wide:grid-cols-2 wide:items-start">
        <div className="min-w-0 space-y-3">
          <WeeklyReviewCard />

          <Card>
            <h2 className="font-extrabold">Hours studied, last 14 days</h2>
            <p className="text-sm text-ink-soft">
              {minutesLabel(hoursTotal)} in all. The marigold line is your {s.hoursPerDay} h daily target.
            </p>
            <StackedBars
              ariaLabel="Hours studied per day by subject"
              days={hours.map((d) => ({
                label: formatDay(d.day).slice(0, 1) + d.day.slice(8),
                marker: s.hoursPerDay,
                parts: [
                  ...SUBJECTS.map((sub) => ({ color: sub.color, name: sub.name, value: (d.bySubject[sub.id] ?? 0) / 60 })),
                  { color: "var(--ink-soft)", name: "Other", value: d.other / 60 },
                ],
              }))}
            />
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-soft">
              {SUBJECTS.map((sub) => (
                <li key={sub.id} className="inline-flex items-center gap-1">
                  <span className="size-2.5 rounded-sm" style={{ background: sub.color }} /> {sub.name}
                </li>
              ))}
              <li className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-sm bg-ink-soft" /> Other (from your check-in)
              </li>
            </ul>
          </Card>

          <Card>
            <h2 className="font-extrabold">Sleep, last 14 nights</h2>
            {sleepLogged.length ? (
              <>
                <StackedBars
                  ariaLabel="Hours of sleep per night"
                  height={120}
                  max={9}
                  days={sleep.map((d) => ({ label: d.day.slice(8), marker: 7, parts: [{ color: "var(--primary)", name: "Sleep", value: d.hours ?? 0 }] }))}
                />
                <p className="text-sm text-ink-soft">
                  {sleepAvg !== undefined && sleepLogged.length >= 3 && sleepAvg < 7
                    ? `You're averaging about ${sleepAvg.toFixed(1)} hours. Sleep is when today's reading settles in, so an earlier night will help more than a late chapter.`
                    : sleepAvg !== undefined
                      ? `Averaging ${sleepAvg.toFixed(1)} hours. The line marks 7 hours.`
                      : ""}
                </p>
              </>
            ) : (
              <p className="text-sm text-ink-soft">Add your sleep and wake time in tonight&apos;s check-in on Today and the chart starts here. Only you can see this.</p>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-3">
          <Card>
            <h2 className="font-extrabold">Syllabus coverage</h2>
            <p className="mb-2 text-sm text-ink-soft">Weighted by priority, so High chapters count most.</p>
            <ul className="space-y-2.5">
              {cover.map(({ sub, value }) => (
                <li key={sub.id}>
                  <Link href={`/subjects/${sub.id}`} className="block min-h-11">
                    <span className="mb-1 flex justify-between text-sm font-bold">
                      <span>{sub.name}</span>
                      <span>{Math.round(value * 100)}%</span>
                    </span>
                    <Bar value={value} color={sub.color} label={`${sub.name} coverage`} />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <h2 className="font-extrabold">Mock-paper scores</h2>
            <div className="my-2 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Subject">
              {SUBJECTS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={x.id === scoreSubject}
                  onClick={() => setScoreSubject(x.id)}
                  className={`min-h-11 shrink-0 rounded-xl border px-3 text-sm font-bold ${x.id === scoreSubject ? "border-transparent" : "border-line bg-surface"}`}
                  style={x.id === scoreSubject ? { background: x.color, color: "var(--surface)" } : undefined}
                >
                  {x.short}
                </button>
              ))}
            </div>
            {scored.length ? (
              <LineChart points={scored} target={s.targets[scoreSubject]} color={scoreSub.color} ariaLabel={`${scoreSub.name} paper scores as a percentage`} />
            ) : (
              <p className="text-sm text-ink-soft">
                No {scoreSub.name} scores yet.{" "}
                <Link href={`/papers?paper=sqp-${scoreSubject}`} className="font-bold text-primary underline">
                  Start with the sample paper
                </Link>
                .
              </p>
            )}
          </Card>

          <Card>
            <h2 className="font-extrabold">Streak</h2>
            <p className="text-sm text-ink-soft">
              {streak.current} day{streak.current === 1 ? "" : "s"} now · best {streak.best}. One rest day a week never breaks it.
            </p>
            <ol className="mt-2 grid grid-cols-7 gap-1.5 sm:grid-cols-[repeat(14,minmax(0,1fr))]" aria-label="Last 28 days">
              {streak.history.slice(-28).map((h) => (
                <li key={h.day} className="flex flex-col items-center gap-0.5" title={`${formatDay(h.day)}: ${DOT_LABEL[h.state]}`}>
                  <span className={`size-6 rounded-full ${DOT[h.state]}`} role="img" aria-label={`${formatDay(h.day)}: ${DOT_LABEL[h.state]}`} />
                  <span className="text-[10px] text-ink-soft">{h.day.slice(8)}</span>
                </li>
              ))}
            </ol>
            <ul className="mt-2 flex flex-wrap gap-x-3 text-xs text-ink-soft">
              <li className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-good" /> studied
              </li>
              <li className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-accent" /> rest day
              </li>
              <li className="inline-flex items-center gap-1">
                <span className="size-2.5 rounded-full bg-line" /> missed
              </li>
            </ul>
          </Card>

          {s.clat && (
            <Card>
              <h2 className="font-extrabold">⚖ CLAT Bridge</h2>
              <p className="text-sm">
                Board study this week that also counted for CLAT: <span className="font-extrabold">{minutesLabel(week.clatMinutes)}</span>
              </p>
              <p className="text-xs text-ink-soft">No extra work. This is board study on chapters that CLAT also draws on.</p>
              <Link href="/clat" className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-primary">
                Open CLAT Bridge
              </Link>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

export default whenReady(ProgressPage);
