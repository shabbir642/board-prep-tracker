"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Button, Card, PageTitle } from "@/components/ui";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { completeTask, focusMinutesFor, logFocus, partialTask } from "@/lib/actions";
import { useSettings } from "@/lib/settings";
import { localSet, useLocal, useTable } from "@/lib/store";
import { MIN, clock } from "@/lib/timer";
import { useTimer, useWakeLock } from "@/lib/useTimer";
import { useToday } from "@/lib/useToday";
import { minutesLabel, taskLine } from "@/lib/view";
import { whenReady } from "@/components/ready";

interface FocusMeta {
  mode: "focus" | "rest";
  taskId?: string;
  subject?: SubjectId;
  logged: boolean;
}
const NO_META: FocusMeta | null = null;

function FocusInner() {
  const params = useSearchParams();
  const s = useSettings();
  const today = useToday();
  const tasks = useTable("tasks");
  const sessions = useTable("focus");
  const timer = useTimer("focus");
  const meta = useLocal<FocusMeta | null>("focusMeta", NO_META);
  const pick = useLocal<SubjectId | "">("focusSubject", "");

  const v = timer.view;
  const running = !!v && (v.phase === "running" || v.phase === "reading");
  const awake = useWakeLock(running);
  // While a session is on, it stays tied to the task it was started for.
  const taskId = (v && meta ? meta.taskId : undefined) ?? params.get("task") ?? undefined;
  const task = taskId ? tasks.find((t) => t.id === taskId) : undefined;
  const subject = task?.subject ?? (meta && v ? meta.subject : undefined) ?? (pick || undefined);
  const color = subject ? subjectById(subject).color : "var(--primary)";
  const ended = !!v && (v.phase === "done" || v.phase === "stopped");

  // Log the session once, the moment it ends (also when the app was closed and reopened later).
  useEffect(() => {
    if (!meta || meta.logged || meta.mode !== "focus" || !timer.state || !v) return;
    if (v.phase !== "done" && v.phase !== "stopped") return;
    logFocus(Math.round(v.usedMs / MIN), timer.state.startedAt, meta.taskId, meta.subject);
    localSet("focusMeta", { ...meta, logged: true });
    if (v.phase === "done") navigator.vibrate?.(300);
  }, [meta, v, timer.state]);

  const start = (mode: "focus" | "rest") => {
    localSet("focusMeta", { mode, taskId: task?.id, subject, logged: mode === "rest" } satisfies FocusMeta);
    timer.start((mode === "focus" ? s.pomodoro.focus : s.pomodoro.rest) * MIN);
  };
  const reset = () => {
    timer.clear();
    localSet("focusMeta", undefined);
  };

  const todayMinutes = sessions.filter((f) => f.date === today).reduce((n, f) => n + f.minutes, 0);
  const taskMinutes = task ? focusMinutesFor(task.id) : 0;
  void sessions;

  return (
    <>
      <PageTitle title="Focus timer" sub={`${s.pomodoro.focus} minutes on, ${s.pomodoro.rest} off. Time is logged for you.`} />
      <div className="mx-auto max-w-xl space-y-3">
        {task ? (
          <Card>
            <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">Working on</p>
            <p className="font-extrabold">{taskLine(task)}</p>
            {taskMinutes > 0 && <p className="text-sm text-ink-soft">{minutesLabel(taskMinutes)} of focus time on this so far.</p>}
          </Card>
        ) : (
          !v && (
            <Card>
              <p className="mb-1.5 text-sm font-bold">What are you studying? (optional)</p>
              <div className="flex flex-wrap gap-1.5">
                {SUBJECTS.map((x) => (
                  <button
                    key={x.id}
                    type="button"
                    aria-pressed={pick === x.id}
                    onClick={() => localSet("focusSubject", pick === x.id ? "" : x.id)}
                    className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${pick === x.id ? "border-transparent" : "border-line bg-surface"}`}
                    style={pick === x.id ? { background: x.color, color: "var(--surface)" } : undefined}
                  >
                    {x.name}
                  </button>
                ))}
              </div>
            </Card>
          )
        )}

        <Card className="text-center">
          {!v && (
            <>
              <p className="text-6xl font-extrabold tabular-nums" style={{ color }}>
                {clock(s.pomodoro.focus * MIN)}
              </p>
              <Button size="lg" className="mt-3" onClick={() => start("focus")}>
                Start focus
              </Button>
            </>
          )}

          {v && !ended && (
            <>
              <p className="text-xs font-bold uppercase tracking-wide text-ink-soft" aria-live="polite">
                {meta?.mode === "rest" ? "Break" : v.phase === "paused" ? "Paused" : "Focus"}
              </p>
              <p className="text-6xl font-extrabold tabular-nums" style={{ color: meta?.mode === "rest" ? "var(--good)" : color }} role="timer">
                {clock(v.remainingMs)}
              </p>
              <div className="mx-auto mt-2 h-2.5 max-w-sm overflow-hidden rounded-full bg-surface-2">
                <div className="h-full rounded-full" style={{ width: `${v.fraction * 100}%`, background: meta?.mode === "rest" ? "var(--good)" : color }} />
              </div>
              <div className="mt-3 flex justify-center gap-2">
                {v.phase === "paused" ? <Button onClick={timer.resume}>Resume</Button> : <Button variant="soft" onClick={timer.pause}>Pause</Button>}
                <Button variant="soft" onClick={meta?.mode === "rest" ? reset : timer.stop}>
                  {meta?.mode === "rest" ? "Skip break" : "Stop early"}
                </Button>
              </div>
            </>
          )}

          {v && ended && meta?.mode === "focus" && (
            <>
              <p className="text-lg font-extrabold">{v.phase === "done" ? "Session done. Nice work." : "Stopped."}</p>
              <p className="text-sm text-ink-soft">{Math.round(v.usedMs / MIN) >= 1 ? `${minutesLabel(Math.round(v.usedMs / MIN))} logged.` : "Under a minute, so nothing was logged."}</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button onClick={() => start("rest")}>Take a {s.pomodoro.rest}-minute break</Button>
                <Button variant="soft" onClick={() => start("focus")}>
                  Another session
                </Button>
              </div>
              {task && task.status === "todo" && (
                <div className="mt-3 flex flex-wrap justify-center gap-2 border-t border-line pt-3">
                  <Button
                    variant="accent"
                    onClick={() => {
                      completeTask(task.id);
                      reset();
                    }}
                  >
                    Task finished
                  </Button>
                  <Button
                    variant="soft"
                    onClick={() => {
                      partialTask(task.id);
                      reset();
                    }}
                  >
                    Partly done
                  </Button>
                </div>
              )}
            </>
          )}

          {v && ended && meta?.mode !== "focus" && (
            <>
              <p className="text-lg font-extrabold">Break over.</p>
              <div className="mt-3 flex flex-wrap justify-center gap-2">
                <Button onClick={() => start("focus")}>Start next focus</Button>
                <Button variant="ghost" onClick={reset}>
                  Done for now
                </Button>
              </div>
            </>
          )}
        </Card>

        {running && meta?.mode === "focus" && (
          <Card className="bg-accent-bg">
            <p className="text-sm">
              <span className="font-bold">Focus mode on?</span> Switch on your tablet&apos;s study mode so other apps stay quiet.{" "}
              <Link href="/settings#focus" className="font-bold text-primary underline">
                Show me how
              </Link>
            </p>
            <p className="mt-1 text-xs text-ink-soft">{awake ? "The screen will stay on." : "If the screen sleeps, the timer still counts correctly."}</p>
          </Card>
        )}

        <p className="text-center text-sm text-ink-soft">
          {todayMinutes ? `${minutesLabel(todayMinutes)} of focus time today.` : "No focus sessions yet today. The first one is the hardest to start."}{" "}
          <Link href="/" className="font-bold text-primary">
            Back to Today
          </Link>
        </p>
      </div>
    </>
  );
}

function FocusPage() {
  return (
    <Suspense fallback={null}>
      <FocusInner />
    </Suspense>
  );
}

export default whenReady(FocusPage);
