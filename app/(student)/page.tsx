"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { Checkin } from "@/components/today/Checkin";
import { SundayCard } from "@/components/today/SundayCard";
import { NudgeCards } from "@/components/today/NudgeCard";
import { TestCards } from "@/components/today/TestCards";
import { TaskItem, TaskRow } from "@/components/today/TaskRow";
import { Bar, Button, Card, EmptyState } from "@/components/ui";
import { quoteFor } from "@/data/quotes";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { acceptLighterDay, declineLighterDay, planConfig, replan, saveProgress, studiedDays, type PlanNotice } from "@/lib/actions";
import { lighterDayReason } from "@/lib/burnout";
import { addDays, daysBetween, formatDay, formatShort } from "@/lib/dates";
import { PHASE_NAME, adjustedText, phaseOf, warningText, type PlanWarning } from "@/lib/planner";
import { setSetting, useSettings } from "@/lib/settings";
import { computeStreak, missedRun } from "@/lib/streak";
import { localSet, useLocal, useTable } from "@/lib/store";
import { useMinute, useToday } from "@/lib/useToday";
import { clockLabel, finishEstimate, minutesLabel, plural } from "@/lib/view";
import { whenReady } from "@/components/ready";

const NO_WARNINGS: PlanWarning[] = [];

function TodayPage() {
  const day = useToday();
  const s = useSettings();
  const tasks = useTable("tasks");
  const dayLogs = useTable("dayLogs");
  const checkins = useTable("checkins");
  useTable("focus");
  useTable("drills");
  const notice = useLocal<PlanNotice | null>("planNotice", null);
  const warnings = useLocal<PlanWarning[]>("planWarnings", NO_WARNINGS);
  const lighterChoice = useLocal<string>(`lighter:${day}`, "");
  const now = useMinute();
  const [allNotes, setAllNotes] = useState(false);

  const cfg = planConfig();
  const phase = phaseOf(day, cfg);
  const todays = useMemo(() => tasks.filter((t) => t.date === day).sort((a, b) => a.order - b.order), [tasks, day]);
  const todo = todays.filter((t) => t.status === "todo");
  const acted = todays.filter((t) => t.status !== "todo");
  const board = todays.filter((t) => !t.optional && t.kind !== "exam");
  const boardDone = board.filter((t) => t.status === "done").length;
  const minutesLeft = todo.filter((t) => !t.optional).reduce((n, t) => n + t.minutes, 0);
  // Time, not just a count: a finished 50-minute chapter moves the bar more than a 15-minute drill.
  const boardMinutes = board.reduce((n, t) => n + t.minutes, 0);
  const minutesDone = board.reduce((n, t) => n + (t.status === "done" ? t.minutes : t.status === "partial" ? Math.round(t.minutes / 2) : 0), 0);
  const finish = now ? finishEstimate(now, minutesLeft) : null;
  const first = todo[0];
  const rest = todo.slice(1);

  const studied = studiedDays();
  const streak = computeStreak(studied, day, s.planStart);
  const missed = missedRun(studied, day, s.planStart > day ? day : s.planStart);

  const exams = SUBJECTS.map((x) => ({
    subject: x,
    date: s.examDates[x.id],
  })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const next = exams.filter((e) => e.date >= day);
  const nextDate = next[0]?.date;
  const nextSubjects = next.filter((e) => e.date === nextDate).map((e) => e.subject.name);
  const firstExam = exams[0].date;
  const prepLeft = daysBetween(day, s.prepDeadline);
  const toFirst = daysBetween(day, firstExam);

  // Gentle nudge when a subject hasn't had a turn in 4 or more days.
  const quietSubject = useMemo(() => {
    if (!s.nudges || phase === "D" || phase === "after") return null;
    const last = new Map<SubjectId, string>();
    for (const l of dayLogs) {
      for (const [sub, min] of Object.entries(l.minutesBySubject)) {
        if ((min ?? 0) > 0 && (last.get(sub as SubjectId) ?? "") < l.date) last.set(sub as SubjectId, l.date);
      }
    }
    let worst: { id: SubjectId; days: number } | null = null;
    for (const sub of SUBJECTS) {
      const since = last.get(sub.id) ?? addDays(s.planStart, -1);
      const gap = daysBetween(since, day);
      if (gap >= 4 && (!worst || gap > worst.days)) worst = { id: sub.id, days: gap };
    }
    return worst;
  }, [dayLogs, day, s.nudges, s.planStart, phase]);

  const lighter = lighterChoice ? null : lighterDayReason(checkins, dayLogs, day);
  const greeting = s.name ? `Hi ${s.name}` : "Hi";
  const noticeText = notice && notice.day === day ? adjustedText(notice) : null;
  const chapterWarnings = warnings.filter((w) => w.kind !== "trimmed");

  // What she should know before starting, most important first. Only the first shows above the
  // tasks; the rest wait behind "more notes" so today's work is always on the first screen.
  const notes: { key: string; node: ReactNode }[] = [];
  if (phase === "D") {
    notes.push({
      key: "revision",
      node: (
        <Card className="border-accent bg-accent-bg">
          <p className="font-extrabold">Revision week</p>
          <p className="text-sm">Preparation is done. From here it&apos;s only light revision, your notes, formats and maps. No new chapters, no full papers. Stay fresh.</p>
        </Card>
      ),
    });
  }
  if (lighter) {
    notes.push({
      key: "lighter",
      node: (
        <Card className="border-accent bg-accent-bg">
          <p className="font-extrabold">{lighter === "low_mood" ? "It's been a heavy few days." : "The last two days were a lot."}</p>
          <p className="text-sm">How about a lighter day? About 60% of the usual, easy revision first, and one thing you enjoy. The rest simply moves along.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button onClick={acceptLighterDay}>Yes, a lighter day</Button>
            <Button variant="ghost" onClick={declineLighterDay}>
              I&apos;m fine today
            </Button>
          </div>
        </Card>
      ),
    });
  }
  if (missed >= 2 && boardDone === 0) {
    notes.push({
      key: "missed",
      node: (
        <Card className="border-accent bg-accent-bg">
          <p className="font-extrabold">You missed {plural(missed, "day")} — let&apos;s restart with something easy.</p>
          <p className="text-sm">Nothing is lost. The plan has already made room. Pick the shortest task below and just begin.</p>
        </Card>
      ),
    });
  }
  chapterWarnings.forEach((w, i) => {
    notes.push({
      key: `warning-${i}`,
      node: (
        <Card>
          <p className="text-sm font-bold">{warningText(w, (id) => subjectById(id).name, formatShort(s.prepDeadline))}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {w.kind === "chapters_wont_fit" && (
              <>
                <Button
                  size="sm"
                  onClick={() => {
                    setSetting("hoursPerDay", Math.min(10, Math.round((s.hoursPerDay + w.extraMinPerDay / 60) * 4) / 4));
                    replan("rebaseline");
                  }}
                >
                  Add {w.extraMinPerDay} min/day
                </Button>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    w.chapterIds.forEach((id, idx) => saveProgress(id, { lowPriority: true }, { replan: idx === w.chapterIds.length - 1 }));
                  }}
                >
                  Mark low priority
                </Button>
              </>
            )}
            {w.kind === "mocks_wont_fit" && (
              <Link href="/settings#plan" className="inline-flex min-h-11 items-center rounded-xl bg-surface-2 px-3 text-sm font-bold">
                Adjust in Settings
              </Link>
            )}
          </div>
        </Card>
      ),
    });
  });
  if (noticeText) {
    notes.push({
      key: "adjusted",
      node: (
        <Card>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-bold">{noticeText}</p>
            <button type="button" className="min-h-11 px-2 text-sm font-bold text-primary" onClick={() => localSet("planNotice", null)}>
              OK
            </button>
          </div>
        </Card>
      ),
    });
  }
  if (quietSubject) {
    notes.push({
      key: "quiet",
      node: (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 text-sm">
              <span className="font-bold">{subjectById(quietSubject.id).name}</span> hasn&apos;t had a turn in {quietSubject.days} days. Twenty easy minutes today would keep it warm.
            </p>
            <Link href={`/subjects/${quietSubject.id}`} className="inline-flex min-h-12 items-center rounded-xl bg-surface-2 px-4 text-sm font-bold">
              Open {subjectById(quietSubject.id).short}
            </Link>
          </div>
        </Card>
      ),
    });
  }
  if (!s.examDatesConfirmed) {
    notes.push({
      key: "dates",
      node: (
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 text-sm">
              <span className="font-bold">Add your exam dates</span> when you have the date sheet. For now every subject is set to 25 Feb.
            </p>
            <Link href="/settings#dates" className="inline-flex min-h-12 items-center rounded-xl bg-surface-2 px-4 text-sm font-bold">
              Add dates
            </Link>
          </div>
        </Card>
      ),
    });
  }
  const shownNotes = allNotes ? notes : notes.slice(0, 1);

  return (
    <div className="wide:grid wide:grid-cols-[minmax(0,1fr)_19rem] wide:items-start wide:gap-5">
      <div className="min-w-0 space-y-3">
        <header>
          <h1 className="text-2xl font-extrabold leading-tight">{greeting}, here&apos;s today.</h1>
          <p className="mt-0.5 text-sm text-ink-soft">
            {formatDay(day, true)} · {quoteFor(daysBetween(s.planStart, day))}
          </p>
        </header>

        {/* Countdowns sit above the tasks in portrait; the side panel shows them in landscape. */}
        <div className="wide:hidden">
          <Countdowns phase={phase} prepLeft={prepLeft} toFirst={toFirst} prepDeadline={s.prepDeadline} firstExam={firstExam} nextDate={nextDate} nextSubjects={nextSubjects} day={day} />
        </div>

        <NudgeCards />
        <TestCards />
        <SundayCard />

        {shownNotes.map((n) => (
          <div key={n.key}>{n.node}</div>
        ))}
        {notes.length > 1 && (
          <button type="button" onClick={() => setAllNotes(!allNotes)} aria-expanded={allNotes} className="-my-1 min-h-11 px-1 text-sm font-bold text-primary">
            {allNotes ? "Show fewer notes" : `${plural(notes.length - 1, "more note")}`}
          </button>
        )}

        <section aria-labelledby="todo-h">
          <h2 id="todo-h" className="sr-only">
            To do
          </h2>
          {first ? (
            <>
              <ul>
                <TaskRow key={first.id} task={first} hero showClat={s.clat && (phase === "A" || phase === "B")} />
              </ul>
              {rest.length > 0 && (
                <>
                  <div className="mb-2 mt-4 flex items-baseline justify-between gap-3">
                    <h3 className="text-lg font-extrabold">Up next</h3>
                    <p className="text-sm text-ink-soft">
                      {plural(rest.length, "task")} · {minutesLabel(rest.filter((t) => !t.optional).reduce((n, t) => n + t.minutes, 0))} · tap one to open it
                    </p>
                  </div>
                  <ul className="space-y-2">
                    {rest.map((t) => (
                      <TaskItem key={t.id} task={t} showClat={s.clat && (phase === "A" || phase === "B")} />
                    ))}
                  </ul>
                </>
              )}
            </>
          ) : todays.length ? (
            <EmptyState title="That's everything for today. Well done." hint="Do the check-in below, then rest. Tomorrow's plan is ready when you are." />
          ) : phase === "after" ? (
            <EmptyState
              title="Boards are done. You did it."
              hint="Take a real break first. When you're ready, see what your board study already built for CLAT."
              action={
                <Link href="/clat" className="inline-flex min-h-12 items-center rounded-xl bg-primary px-4 font-bold text-primary-ink">
                  Next up: CLAT
                </Link>
              }
            />
          ) : (
            <EmptyState
              title="No tasks planned for today"
              hint="Open the plan to see what's coming, or pick any chapter and start reading."
              action={
                <Link href="/plan" className="inline-flex min-h-12 items-center rounded-xl bg-primary px-4 font-bold text-primary-ink">
                  Open plan
                </Link>
              }
            />
          )}
        </section>

        {acted.length > 0 && (
          <section aria-labelledby="done-h">
            <h2 id="done-h" className="mb-2 text-lg font-extrabold">
              Done today
            </h2>
            <ul className="space-y-2.5">
              {acted.map((t) => (
                <TaskRow key={t.id} task={t} showClat={false} />
              ))}
            </ul>
          </section>
        )}

        <Checkin day={day} />
      </div>

      <aside className="mt-3 space-y-3 wide:sticky wide:top-4 wide:mt-0">
        <div className="hidden wide:block">
          <Countdowns phase={phase} prepLeft={prepLeft} toFirst={toFirst} prepDeadline={s.prepDeadline} firstExam={firstExam} nextDate={nextDate} nextSubjects={nextSubjects} day={day} />
        </div>
        <Card>
          <div className="flex items-center gap-3">
            <span className={`text-3xl ${streak.current > 0 ? "anim-flame" : "opacity-40"}`} aria-hidden="true">
              🔥
            </span>
            <div>
              <p className="text-xl font-extrabold text-accent">{plural(streak.current, "day")} streak</p>
              <p className="text-xs text-ink-soft">
                {streak.current === 0
                  ? "Finish one task to start it."
                  : streak.restUsedThisWeek
                    ? "This week's rest day is used. Best so far: " + streak.best
                    : "One rest day a week won't break it. Best so far: " + streak.best}
              </p>
            </div>
          </div>
        </Card>
        <Card>
          <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">Today</p>
          <p className="text-xl font-extrabold">
            {minutesLabel(minutesDone)} <span className="text-sm font-bold text-ink-soft">of {minutesLabel(boardMinutes)}</span>
          </p>
          <div className="my-2">
            <Bar value={boardMinutes ? minutesDone / boardMinutes : 0} label="Today's study time done" />
          </div>
          <p className="text-sm font-bold">
            {boardDone} of {board.length} done
          </p>
          <p className="text-xs text-ink-soft">
            {finish
              ? finish.late
                ? "That's more than fits tonight. Do what you can; the rest moves along by itself."
                : `Start now and you finish around ${clockLabel(finish.at)}, short breaks included.`
              : `Phase ${phase === "after" ? "—" : phase}: ${PHASE_NAME[phase]}`}
          </p>
        </Card>
      </aside>
    </div>
  );
}

function Countdowns(p: { phase: string; prepLeft: number; toFirst: number; prepDeadline: string; firstExam: string; nextDate?: string; nextSubjects: string[]; day: string }) {
  const toNext = p.nextDate ? daysBetween(p.day, p.nextDate) : null;
  return (
    <Card>
      {toNext !== null ? (
        <>
          <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">Next exam</p>
          <p className="text-4xl font-extrabold leading-none text-primary">
            {toNext === 0 ? "Today" : toNext}
            {toNext > 0 && <span className="text-lg"> {toNext === 1 ? "day" : "days"}</span>}
          </p>
          <p className="mt-1 text-sm font-bold">
            {p.nextSubjects.length > 2 ? "Your first paper" : p.nextSubjects.join(" & ")} · {formatDay(p.nextDate!)}
          </p>
        </>
      ) : (
        <p className="text-lg font-extrabold">All exams done 🎉</p>
      )}
      {toNext !== null && (
        <div className="mt-3 grid grid-cols-2 gap-2 text-center">
          {p.prepLeft >= 0 ? (
            <div className="rounded-xl bg-surface-2 p-2">
              <p className="text-xl font-extrabold">{p.prepLeft}</p>
              <p className="text-[11px] font-bold leading-tight text-ink-soft">days of preparation left (until {formatShort(p.prepDeadline)})</p>
            </div>
          ) : (
            <div className="rounded-xl bg-accent-bg p-2">
              <p className="text-sm font-extrabold">Revision week</p>
              <p className="text-[11px] font-bold leading-tight text-ink-soft">preparation finished {formatShort(p.prepDeadline)}</p>
            </div>
          )}
          <div className="rounded-xl bg-surface-2 p-2">
            <p className="text-xl font-extrabold">{Math.max(0, p.toFirst)}</p>
            <p className="text-[11px] font-bold leading-tight text-ink-soft">{p.toFirst >= 0 ? `days to first exam (${formatShort(p.firstExam)})` : "first exam is behind you"}</p>
          </div>
        </div>
      )}
    </Card>
  );
}

export default whenReady(TodayPage);
