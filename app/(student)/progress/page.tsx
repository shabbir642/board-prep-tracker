"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LineChart, StackedBars } from "@/components/charts";
import { WeeklyReviewCard } from "@/components/WeeklyReviewCard";
import { Bar, Card, PageTitle } from "@/components/ui";
import { CHAPTERS, shortTitle } from "@/data/chapters";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { planConfig, progressOf, studiedDays, weekInput } from "@/lib/actions";
import { average, sleepHours } from "@/lib/burnout";
import { addDays, daysBetween, eachDay, formatDay, formatShort, weekStart } from "@/lib/dates";
import { phaseDates } from "@/lib/planner";
import { useSettings } from "@/lib/settings";
import { fixNext, readingPace, subjectStanding, type FixItem, type Pace } from "@/lib/standing";
import { hoursSeries, weekSummary } from "@/lib/stats";
import { useTable } from "@/lib/store";
import { computeStreak, type DayState } from "@/lib/streak";
import { useToday } from "@/lib/useToday";
import { minutesLabel, plural } from "@/lib/view";
import { whenReady } from "@/components/ready";

const DOT: Record<DayState, string> = {
  studied: "bg-good",
  rest: "bg-accent",
  missed: "bg-line",
  pending: "border-2 border-dashed border-line",
};
const DOT_LABEL: Record<DayState, string> = { studied: "studied", rest: "rest day", missed: "missed", pending: "today, not done yet" };

const FIX_REASON = (x: FixItem): string =>
  x.reason === "weak_paper"
    ? "Cost marks in a paper"
    : x.reason === "not_started"
      ? `${x.level} priority · not started`
      : x.reason === "low_confidence"
        ? `Confidence ${x.confidence} of 5`
        : "Read once · due a revision";

function paceText(p: Pace, by: string): { title: string; body: string } {
  const need = `about ${p.perWeek} a week`;
  if (p.state === "done") return { title: "Every chapter has had its first read", body: "From here it is revision and full papers. That is where marks are made." };
  if (p.state === "past")
    return {
      title: `${plural(p.left, "chapter")} still unread`,
      body: `The date for first reads (${by}) has passed. In Subjects, mark the ones you will leave as low priority so the plan stops chasing them.`,
    };
  if (p.state === "starting") return { title: `${plural(p.left, "chapter")} to read by ${by}`, body: `That is ${need}. Come back after your first week to see your pace.` };
  if (p.state === "on_track") return { title: "First reads are on pace", body: `You read ${p.lastWeek} in the last 7 days and need ${need} to finish by ${by}. ${p.left} to go.` };
  return {
    title: "First reads need a small push",
    body: `You read ${p.lastWeek} in the last 7 days. Finishing by ${by} takes ${need}, with ${p.left} to go. One extra chapter on two days this week closes most of the gap.`,
  };
}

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
  const weakFixes = useTable("weakFixes");
  const [scoreSubject, setScoreSubject] = useState<SubjectId>("history");

  const hours = useMemo(() => hoursSeries(dayLogs, today), [dayLogs, today]);
  const hoursTotal = hours.reduce((n, d) => n + d.total, 0);

  // Where she stands in each subject, what to fix next, and whether first reads are on pace.
  const view = useMemo(() => {
    void chapters;
    const standing = SUBJECTS.map((sub) => ({ sub, ...subjectStanding(CHAPTERS, progressOf, papers, sub.id, s.targets[sub.id]) }));
    const weak = new Set(weakFixes.filter((w) => !w.done).map((w) => w.chapterId));
    const cfg = planConfig();
    const a = phaseDates(cfg).aEnd;
    const by = today <= a ? a : s.prepDeadline;
    return {
      standing,
      fix: fixNext(CHAPTERS, progressOf, weak),
      pace: readingPace(CHAPTERS, progressOf, today, by, s.planStart),
      by,
      chapters: standing.reduce((n, x) => n + x.chapters, 0),
      read: standing.reduce((n, x) => n + x.read, 0),
      papersDone: standing.reduce((n, x) => n + x.papersDone, 0),
    };
  }, [chapters, papers, weakFixes, today, s.targets, s.prepDeadline, s.planStart]);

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
  const scoreStanding = view.standing.find((x) => x.subject === scoreSubject)!;
  const firstExam = SUBJECTS.map((x) => s.examDates[x.id]).sort()[0];
  const papersPlanned = s.mocksPerSubject * SUBJECTS.length;
  const pace = paceText(view.pace, formatShort(view.by));
  const tiles = [
    {
      label: "First exam",
      big: plural(Math.max(0, daysBetween(today, firstExam)), "day"),
      small: s.examDatesConfirmed ? formatDay(firstExam) : `${formatDay(firstExam)} · date not confirmed`,
      bar: undefined,
    },
    { label: "Preparation left", big: plural(Math.max(0, daysBetween(today, s.prepDeadline)), "day"), small: `Until ${formatDay(s.prepDeadline)}`, bar: undefined },
    { label: "Chapters read", big: `${view.read} of ${view.chapters}`, small: undefined, bar: view.chapters ? view.read / view.chapters : 0 },
    { label: "Full papers done", big: `${view.papersDone} of ${papersPlanned}`, small: undefined, bar: papersPlanned ? view.papersDone / papersPlanned : 0 },
  ];
  const nothingYet = hoursTotal === 0 && !papers.length && streak.best === 0;

  return (
    <>
      <PageTitle title="Progress" sub="Where you stand for the boards, and what to do next. Only your own numbers." />

      {nothingYet && (
        <Card className="mb-3 border-accent bg-accent-bg">
          <p className="font-extrabold">Nothing to show yet, and that&apos;s fine on day one.</p>
          <p className="text-sm">Finish one task on Today and this page starts filling in.</p>
          <Link href="/" className="mt-2 inline-flex min-h-12 items-center rounded-xl bg-primary px-4 font-bold text-primary-ink">
            Go to Today
          </Link>
        </Card>
      )}

      <ul className="mb-3 grid grid-cols-2 gap-3 wide:grid-cols-4">
        {tiles.map((t) => (
          <Card as="li" key={t.label} className="p-3.5">
            <p className="text-xs font-bold text-ink-soft">{t.label}</p>
            <p className="text-xl font-extrabold">{t.big}</p>
            {t.bar !== undefined ? (
              <div className="mt-1.5">
                <Bar value={t.bar} label={t.label} />
              </div>
            ) : (
              <p className="text-xs text-ink-soft">{t.small}</p>
            )}
          </Card>
        ))}
      </ul>

      <Card className="mb-3">
        <h2 className="font-extrabold">Subject by subject</h2>
        <p className="mb-1 text-sm text-ink-soft">Chapters read, and your latest full paper against your target. Theory papers are out of 80; tap a subject to open it.</p>
        <ul className="divide-y divide-line">
          {view.standing.map((x) => {
            const days = daysBetween(today, s.examDates[x.subject]);
            const targetMarks = Math.round((s.targets[x.subject] / 100) * x.sub.maxMarks);
            return (
              <li key={x.subject}>
                <Link href={`/subjects/${x.subject}`} className="grid gap-x-4 gap-y-1.5 py-3 wide:grid-cols-[11rem_minmax(0,1fr)_15rem] wide:items-center">
                  <span className="min-w-0">
                    <span className="flex items-center gap-2 font-extrabold">
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: x.sub.color }} aria-hidden="true" />
                      {x.sub.name}
                    </span>
                    <span className="block text-xs text-ink-soft">
                      {s.examDatesConfirmed ? (days >= 0 ? `Exam ${formatShort(s.examDates[x.subject])} · ${plural(days, "day")}` : "Exam done") : "Exam date not added yet"}
                    </span>
                  </span>
                  <span className="min-w-0">
                    <span className="mb-1 flex justify-between gap-2 text-sm">
                      <span className="font-bold">
                        {x.read} of {x.chapters} read
                      </span>
                      <span className="text-ink-soft">{x.revised} revised</span>
                    </span>
                    <Bar value={x.chapters ? x.read / x.chapters : 0} color={x.sub.color} label={`${x.sub.name} chapters read`} />
                  </span>
                  <span className="min-w-0 text-sm">
                    {x.latest ? (
                      <>
                        <span className="font-extrabold">
                          {x.latest.marks}/{x.latest.maxMarks}
                        </span>{" "}
                        <span className="text-ink-soft">latest paper · target {targetMarks}</span>
                        <span className={`block text-xs font-bold ${x.gap! >= 0 ? "text-good" : "text-warn"}`}>
                          {x.gap! >= 0 ? "At or above your target" : `${Math.abs(Math.round(((x.gap ?? 0) / 100) * x.latest.maxMarks))} marks below target`}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="font-bold">No full paper yet</span>
                        <span className="block text-xs text-ink-soft">
                          Target {targetMarks}/{x.sub.maxMarks}
                        </span>
                      </>
                    )}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </Card>

      <div className="grid gap-3 wide:grid-cols-2 wide:items-start">
        <div className="min-w-0 space-y-3">
          <Card>
            <h2 className="font-extrabold">Fix these next</h2>
            <p className="mb-1 text-sm text-ink-soft">Where your next free hour earns the most marks.</p>
            {view.fix.length ? (
              <ol className="divide-y divide-line">
                {view.fix.map((x) => {
                  const sub = subjectById(x.chapter.subject);
                  return (
                    <li key={x.chapter.id}>
                      <Link href={`/subjects/${sub.id}`} className="flex min-h-13 items-center gap-3 py-2">
                        <span className="size-2.5 shrink-0 rounded-full" style={{ background: sub.color }} aria-hidden="true" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[15px] font-extrabold leading-tight">{shortTitle(x.chapter)}</span>
                          <span className="block truncate text-xs text-ink-soft">
                            {sub.name} · {FIX_REASON(x)}
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-sm text-ink-soft">Nothing is waiting. Every chapter is marked confident.</p>
            )}
          </Card>

          <Card className={view.pace.state === "behind" || view.pace.state === "past" ? "border-accent bg-accent-bg" : ""}>
            <h2 className="font-extrabold">{pace.title}</h2>
            <p className="text-sm">{pace.body}</p>
            <Link href="/plan" className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-primary">
              See the plan
            </Link>
          </Card>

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
                parts: [...SUBJECTS.map((sub) => ({ color: sub.color, name: sub.name, value: (d.bySubject[sub.id] ?? 0) / 60 })), { color: "var(--ink-soft)", name: "Other", value: d.other / 60 }],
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
            <h2 className="font-extrabold">Full-paper scores</h2>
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
              <>
                <LineChart points={scored} target={s.targets[scoreSubject]} color={scoreSub.color} ariaLabel={`${scoreSub.name} paper scores as a percentage`} />
                <p className="text-sm text-ink-soft">
                  Latest {scoreStanding.latest?.percent}% · best {scoreStanding.best?.percent}% · your target {s.targets[scoreSubject]}%
                </p>
              </>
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
