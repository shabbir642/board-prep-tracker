"use client";

import { LineChart, StackedBars } from "@/components/charts";
import { Bar, Card } from "@/components/ui";
import { SUBJECTS } from "@/data/subjects";
import { formatDay, formatShort } from "@/lib/dates";
import { STATUS_TEXT, type GuardianView, type Status } from "@/lib/guardianView";
import { MIN_DAYS_FOR_AVERAGE, MOOD_WORD, type HabitWeek } from "@/lib/habits";
import { STATUS_LABEL } from "@/lib/types";

export const hm = (min: number) => {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return h ? (m ? `${h} h ${m} m` : `${h} h`) : `${m} min`;
};

const STATUS_STYLE: Record<Status, string> = {
  starting: "bg-surface-2 text-ink-soft",
  on_track: "bg-geography-bg text-good",
  slightly_behind: "bg-accent-bg text-ink",
  needs_nudge: "bg-history-bg text-warn",
};

export function StatusChip({ status }: { status: Status }) {
  return <span className={`inline-flex min-h-8 items-center rounded-full px-3 text-sm font-extrabold ${STATUS_STYLE[status]}`}>{STATUS_TEXT[status]}</span>;
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3">
      <p className="text-xs font-bold text-ink-soft">{label}</p>
      <p className="text-2xl font-extrabold leading-tight">{value}</p>
      {sub && <p className="text-xs text-ink-soft">{sub}</p>}
    </div>
  );
}

export function Glance({ v }: { v: GuardianView }) {
  const t = v.todayPlan;
  return (
    <section aria-label="At a glance">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <StatusChip status={v.status} />
        <p className="text-sm text-ink-soft">{v.statusWhy}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <Tile label="Prep finishes (20 Feb)" value={v.daysToDeadline >= 0 ? `${v.daysToDeadline} days` : "Done"} />
        <Tile label="First exam" value={v.daysToFirstExam >= 0 ? `${v.daysToFirstExam} days` : "Started"} sub={v.examDatesConfirmed ? undefined : "Exam dates not entered yet"} />
        <Tile label="Streak" value={`${v.streak} ${v.streak === 1 ? "day" : "days"}`} sub={v.lastActive ? `Last studied ${formatShort(v.lastActive)}` : "No study logged yet"} />
        <Tile label="Today" value={t ? `${t.done}/${t.planned} tasks` : "Not opened yet"} sub={t?.partial ? `${t.partial} partly done` : undefined} />
        <Tile label="Hours this week" value={hm(v.week.minutes)} sub={`Her target so far: ${hm(v.week.targetMinutes)}`} />
      </div>
    </section>
  );
}

export function SundaySection({ v, brother = "you" }: { v: GuardianView; brother?: string }) {
  return (
    <Card>
      <h2 className="font-extrabold">Sunday check-in and shared notes</h2>
      {v.sunday ? (
        <div className="mt-2 rounded-xl bg-accent-bg p-3">
          <p className="text-xs font-bold text-ink-soft">Week of {formatShort(v.sunday.weekStart)}</p>
          <p className="text-sm">
            <b>{hm(v.sunday.minutes)}</b> studied this week · <b>{v.sunday.behind.length}</b> {v.sunday.behind.length === 1 ? "chapter" : "chapters"} behind plan
            {v.sunday.behind.length ? `: ${v.sunday.behind.slice(0, 5).join(", ")}${v.sunday.behind.length > 5 ? "…" : ""}` : ""}
          </p>
          <p className="mt-1 text-base font-bold">{v.sunday.note ? `“${v.sunday.note}”` : "She hasn't written this week's note yet."}</p>
        </div>
      ) : (
        <p className="mt-1 text-sm text-ink-soft">Her Sunday note appears here each week.</p>
      )}
      {v.reflections.length ? (
        <ul className="mt-3 space-y-2">
          {v.reflections.map((r) => (
            <li key={r.id} className="border-l-4 border-line pl-3 text-sm">
              <span className="block text-xs font-bold text-ink-soft">{formatDay(r.date)}</span>
              {r.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-ink-soft">Notes appear here only when she chooses to share them with {brother}.</p>
      )}
    </Card>
  );
}

function Dots({ n }: { n: number }) {
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={`Confidence ${n} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`size-2 rounded-full ${i <= n ? "bg-primary" : "bg-line"}`} />
      ))}
    </span>
  );
}

export function SubjectsSection({ v }: { v: GuardianView }) {
  return (
    <Card>
      <h2 className="font-extrabold">Subjects</h2>
      <ul className="mt-2 divide-y divide-line">
        {v.subjects.map((s) => (
          <li key={s.id} className="py-2.5">
            <div className="flex items-center gap-2">
              <span className="size-3 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="flex-1 font-bold">{s.name}</span>
              <span className="text-sm font-extrabold">{s.coverage}%</span>
            </div>
            <div className="mt-1">
              <Bar value={s.coverage / 100} color={s.color} label={`${s.name} coverage`} />
            </div>
            {s.behind.length > 0 && (
              <p className="mt-1.5 text-sm">
                <b className="text-warn">Behind plan ({s.behind.length}):</b> {s.behind.join(", ")}
              </p>
            )}
            {s.atRisk.length > 0 && (
              <p className="mt-1 text-sm">
                <b className="text-warn">At risk ({s.atRisk.length}):</b> {s.atRisk.join(", ")}
              </p>
            )}
            <details className="mt-1">
              <summary className="min-h-11 cursor-pointer content-center text-sm font-bold text-primary">Confidence by chapter</summary>
              <ul className="mt-1 space-y-1">
                {s.chapters.map((c) => (
                  <li key={c.id} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                    <span className="shrink-0 text-xs text-ink-soft">{STATUS_LABEL[c.status]}</span>
                    <Dots n={c.confidence} />
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function PracticeSection({ v, children }: { v: GuardianView; children?: React.ReactNode }) {
  const withPapers = v.subjects.filter((s) => s.papers.length);
  const withDrills = v.subjects.filter((s) => s.drills.length);
  return (
    <Card>
      <h2 className="font-extrabold">Practice</h2>
      <h3 className="mt-2 text-sm font-bold text-ink-soft">Full papers</h3>
      {withPapers.length ? (
        withPapers.map((s) => (
          <div key={s.id} className="mt-2">
            <p className="text-sm font-bold">
              {s.name} <span className="font-normal text-ink-soft">· latest {s.papers.at(-1)!.percent}% · target {s.target}%</span>
            </p>
            <LineChart points={s.papers.map((p) => ({ label: formatShort(p.date), value: p.percent }))} target={s.target} color={s.color} height={120} unit="%" ariaLabel={`${s.name} paper scores`} />
          </div>
        ))
      ) : (
        <p className="text-sm text-ink-soft">No full paper scored yet. Timed papers start in January.</p>
      )}
      <h3 className="mt-3 text-sm font-bold text-ink-soft">Answer-writing drills (her own self-check, out of 100)</h3>
      {withDrills.length ? (
        withDrills.map((s) => (
          <div key={s.id} className="mt-2">
            <p className="text-sm font-bold">
              {s.name} <span className="font-normal text-ink-soft">· {s.drills.length} done · latest {s.drills.at(-1)!.score}</span>
            </p>
            <LineChart points={s.drills.slice(-12).map((p) => ({ label: formatShort(p.date), value: p.score }))} color={s.color} height={110} ariaLabel={`${s.name} drill scores`} />
          </div>
        ))
      ) : (
        <p className="text-sm text-ink-soft">No drills yet.</p>
      )}
      {children}
    </Card>
  );
}

function habitLine(w: HabitWeek | undefined, what: "mood" | "sleep"): string {
  if (!w) return "No check-ins yet.";
  const n = what === "mood" ? w.moodDays : w.sleepDays;
  const avg = what === "mood" ? w.moodAvg : w.sleepAvg;
  if (avg === undefined) return n ? `Only ${n} ${n === 1 ? "check-in" : "check-ins"} so far (an average needs ${MIN_DAYS_FOR_AVERAGE}).` : "No check-ins this week.";
  return what === "mood" ? `${MOOD_WORD[Math.round(avg)] ?? ""} (${avg} of 5), from ${n} check-ins` : `${avg} h a night, from ${n} nights`;
}

export function HabitsSection({ v }: { v: GuardianView }) {
  const color = Object.fromEntries(SUBJECTS.map((s) => [s.id, s])) as Record<string, (typeof SUBJECTS)[number]>;
  const [thisWeek, lastWeek] = v.habits;
  const target = v.targetMinutesPerDay / 60;
  return (
    <Card>
      <h2 className="font-extrabold">Habits</h2>
      <h3 className="mt-2 text-sm font-bold text-ink-soft">Study hours, last 14 days</h3>
      <StackedBars
        ariaLabel="Study hours for the last 14 days"
        max={Math.max(target + 1, ...v.hours.map((h) => h.total / 60))}
        days={v.hours.map((h) => ({
          label: h.day.slice(8),
          marker: target,
          parts: [
            ...SUBJECTS.filter((s) => h.bySubject[s.id]).map((s) => ({ color: color[s.id].color, value: (h.bySubject[s.id] ?? 0) / 60, name: s.name })),
            ...(h.other ? [{ color: "var(--ink-soft)", value: h.other / 60, name: "Other study" }] : []),
          ],
        }))}
      />
      <dl className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-xs font-bold text-ink-soft">Sleep, weekly average</dt>
          <dd className="text-sm font-bold">{habitLine(thisWeek, "sleep")}</dd>
          <dd className="text-xs text-ink-soft">Last week: {habitLine(lastWeek, "sleep")}</dd>
        </div>
        <div className="rounded-xl bg-surface-2 p-3">
          <dt className="text-xs font-bold text-ink-soft">Mood, weekly average</dt>
          <dd className="text-sm font-bold">{habitLine(thisWeek, "mood")}</dd>
          <dd className="text-xs text-ink-soft">Last week: {habitLine(lastWeek, "mood")}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm">
        <b>CLAT Bridge this week:</b> {hm(v.clatMinutes)} <span className="text-ink-soft">(board chapters that also help CLAT, plus optional reading)</span>
      </p>
      <p className="mt-1 text-xs text-ink-soft">Day-by-day mood and sleep stay private to her. Only weekly averages are shared.</p>
    </Card>
  );
}
