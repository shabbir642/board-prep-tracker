"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { LineChart } from "@/components/charts";
import { Button, Card, Chip, PageTitle, inputClass } from "@/components/ui";
import { chaptersOf, shortTitle } from "@/data/chapters";
import { CLAT_SKILLS } from "@/data/clatLinks";
import { PAPERS, PAPER_SOURCES, paperById, plannedMockIds, type Paper } from "@/data/papers";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { logPaper, removePaperLog } from "@/lib/actions";
import { formatShort } from "@/lib/dates";
import { setSetting, useSettings } from "@/lib/settings";
import { useTable } from "@/lib/store";
import { MIN, clock } from "@/lib/timer";
import type { ClatSkills, PaperAttempt } from "@/lib/types";
import { useTimer, useWakeLock } from "@/lib/useTimer";
import { whenReady } from "@/components/ready";

const STATUS_TEXT = { todo: "To do", attempted: "Attempted", checked: "Checked" } as const;

function ExamTimer({ paper }: { paper: Paper }) {
  const subject = subjectById(paper.subject);
  const timer = useTimer(`paper:${paper.id}`);
  const v = timer.view;
  const live = !!v && (v.phase === "reading" || v.phase === "running");
  const awake = useWakeLock(live);

  if (!v) {
    return (
      <div>
        <p className="text-sm text-ink-soft">
          {subject.durationMin / 60} hours, like the real paper. The timer keeps going if you switch apps or the screen sleeps.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button onClick={() => timer.start(subject.durationMin * MIN, 15 * MIN)}>Start with 15 min reading time</Button>
          <Button variant="soft" onClick={() => timer.start(subject.durationMin * MIN)}>
            Start writing now
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <p className="text-xs font-bold uppercase tracking-wide text-ink-soft" aria-live="polite">
        {v.phase === "reading"
          ? "Reading time: read the whole paper, don't write yet"
          : v.phase === "running"
            ? "Writing time left"
            : v.phase === "paused"
              ? "Paused"
              : v.phase === "done"
                ? "Time's up. Pens down."
                : "Stopped"}
      </p>
      <p className="text-5xl font-extrabold tabular-nums leading-tight" style={{ color: subject.color }} role="timer">
        {v.phase === "stopped" || v.phase === "done" ? clock(v.usedMs) : clock(v.remainingMs)}
      </p>
      {(v.phase === "stopped" || v.phase === "done") && <p className="text-sm text-ink-soft">time used · log your score below when you&apos;re ready</p>}
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full" style={{ width: `${v.fraction * 100}%`, background: subject.color }} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {live && (
          <>
            <Button variant="soft" onClick={timer.pause}>
              Pause
            </Button>
            <Button onClick={timer.stop}>I&apos;ve finished</Button>
          </>
        )}
        {v.phase === "paused" && (
          <>
            <Button onClick={timer.resume}>Resume</Button>
            <Button variant="soft" onClick={timer.stop}>
              Stop here
            </Button>
          </>
        )}
        {(v.phase === "done" || v.phase === "stopped") && (
          <Button variant="ghost" onClick={timer.clear}>
            Reset timer
          </Button>
        )}
      </div>
      {live && <p className="mt-2 text-xs text-ink-soft">{awake ? "Screen will stay on while the timer runs." : "Tip: if the screen sleeps, the timer still counts correctly."}</p>}
    </div>
  );
}

function ScoreForm({ paper, attempt, onSaved }: { paper: Paper; attempt?: PaperAttempt; onSaved: () => void }) {
  const subject = subjectById(paper.subject);
  const timer = useTimer(`paper:${paper.id}`);
  const usedMin = timer.view && (timer.view.phase === "stopped" || timer.view.phase === "done") ? Math.round(timer.view.usedMs / MIN) : undefined;
  const [marks, setMarks] = useState(attempt?.marks !== undefined ? String(attempt.marks) : "");
  const [minutes, setMinutes] = useState(attempt?.minutesTaken !== undefined ? String(attempt.minutesTaken) : usedMin ? String(usedMin) : "");
  const [weak, setWeak] = useState<string[]>(attempt?.weakChapters ?? []);
  const [skills, setSkills] = useState<ClatSkills>(attempt?.skills ?? {});
  const [checked, setChecked] = useState(attempt?.status === "checked");
  const s = useSettings();
  const chapters = chaptersOf(paper.subject).filter((c) => c.inSyllabus);
  const m = marks === "" ? undefined : Number(marks);
  const invalid = m !== undefined && (!Number.isFinite(m) || m < 0 || m > subject.maxMarks);

  const save = () => {
    const mins = minutes === "" ? undefined : Math.max(0, Math.min(240, Number(minutes)));
    logPaper({
      paperId: paper.id,
      subject: paper.subject,
      maxMarks: subject.maxMarks,
      status: checked ? "checked" : "attempted",
      marks: m,
      minutesTaken: mins !== undefined && Number.isFinite(mins) ? mins : undefined,
      weakChapters: weak,
      skills: Object.keys(skills).length ? skills : undefined,
    });
    onSaved();
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Marks scored (out of {subject.maxMarks})</span>
          <input
            className={inputClass}
            inputMode="decimal"
            value={marks}
            onChange={(e) => setMarks(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))}
            aria-invalid={invalid}
            placeholder="e.g. 58"
          />
          {invalid && <span className="mt-1 block text-xs text-warn">Enter a number from 0 to {subject.maxMarks}.</span>}
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Time taken (minutes)</span>
          <input className={inputClass} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="e.g. 170" />
        </label>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-bold">Which chapters cost you marks?</legend>
        <p className="mb-1.5 text-xs text-ink-soft">Tap all that apply. They get a short fix in your plan and a little more revision.</p>
        <div className="flex flex-wrap gap-1.5">
          {chapters.map((c) => {
            const on = weak.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => setWeak(on ? weak.filter((x) => x !== c.id) : [...weak, c.id])}
                className={`min-h-11 rounded-xl border px-3 text-sm font-bold ${on ? "border-transparent" : "border-line bg-surface"}`}
                style={on ? { background: subject.color, color: "var(--surface)" } : undefined}
              >
                {shortTitle(c)}
              </button>
            );
          })}
        </div>
      </fieldset>

      {s.clat && (
        <fieldset>
          <legend className="mb-1 text-sm font-bold">Optional: how did these question types go?</legend>
          <p className="mb-1.5 text-xs text-ink-soft">Board papers already contain CLAT-style formats. This only fills your ⚖ skill meters.</p>
          <div className="space-y-1.5">
            {CLAT_SKILLS.map((sk) => (
              <div key={sk.id} className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 text-sm">{sk.label}</span>
                <div className="flex gap-1">
                  {["Skip", "Shaky", "OK", "Strong"].map((label, i) => {
                    const val = i === 0 ? undefined : i;
                    const on = skills[sk.id] === val;
                    return (
                      <button
                        key={label}
                        type="button"
                        aria-pressed={on}
                        onClick={() => {
                          const next = { ...skills };
                          if (val === undefined) delete next[sk.id];
                          else next[sk.id] = val;
                          setSkills(next);
                        }}
                        className={`min-h-11 rounded-lg border px-2.5 text-xs font-bold ${on ? "border-primary bg-accent-bg" : "border-line bg-surface text-ink-soft"}`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex min-h-12 items-center gap-3">
        <input type="checkbox" className="size-6 accent-[var(--primary)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <span className="text-sm">
          <span className="font-bold">I checked it against the marking scheme</span>
          <span className="block text-xs text-ink-soft">
            Marking schemes are on{" "}
            <a className="font-bold text-primary underline" href={paper.sample ? PAPER_SOURCES.samplePapers : PAPER_SOURCES.markingSchemes} target="_blank" rel="noopener noreferrer">
              {paper.sample ? "cbseacademic.nic.in" : "cbse.gov.in"}
            </a>
          </span>
        </span>
      </label>

      <div className="flex flex-wrap justify-end gap-2">
        {attempt && (
          <Button
            variant="ghost"
            onClick={() => {
              removePaperLog(paper.id);
              onSaved();
            }}
          >
            Remove this attempt
          </Button>
        )}
        <Button onClick={save} disabled={invalid}>
          Save
        </Button>
      </div>
    </div>
  );
}

function PapersInner() {
  const params = useSearchParams();
  const router = useRouter();
  const s = useSettings();
  const attempts = useTable("papers");
  const openId = params.get("paper");
  const open = openId ? paperById(openId) : undefined;
  const [subjectId, setSubjectId] = useState<SubjectId>(open?.subject ?? "history");
  const [scoring, setScoring] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const activeSubject = open?.subject ?? subjectId;
  const subject = subjectById(activeSubject);
  const byPaper = useMemo(() => new Map(attempts.map((a) => [a.paperId, a])), [attempts]);
  const planned = new Set(plannedMockIds(activeSubject).slice(0, s.mocksPerSubject));
  const list = PAPERS.filter((p) => p.subject === activeSubject);
  const years = [2027, 2026, 2025, 2024];

  const scored = attempts
    .filter((a) => a.subject === activeSubject && a.marks !== undefined)
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((a) => ({ label: formatShort(a.date), value: (a.marks! / a.maxMarks) * 100 }));

  const select = (id: string | null) => {
    setScoring(false);
    router.replace(id ? `/papers?paper=${encodeURIComponent(id)}` : "/papers", { scroll: false });
  };

  return (
    <>
      <PageTitle title="Past papers" sub="Time yourself, log the score, and mark the chapters that cost you marks." />

      <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Subject">
        {SUBJECTS.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            aria-selected={x.id === activeSubject}
            onClick={() => {
              setSubjectId(x.id);
              if (open) select(null);
            }}
            className={`min-h-12 shrink-0 rounded-xl border px-4 text-sm font-bold ${x.id === activeSubject ? "border-transparent" : "border-line bg-surface"}`}
            style={x.id === activeSubject ? { background: x.color, color: "var(--surface)" } : undefined}
          >
            {x.name}
          </button>
        ))}
      </div>

      <div className="grid gap-3 wide:grid-cols-[minmax(0,1fr)_22rem] wide:items-start">
        <div className="min-w-0 space-y-3">
          {open && (
            <Card className="border-primary">
              <div className="mb-2 flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-extrabold">{open.label}</h2>
                  {open.note && <p className="text-sm font-bold text-accent">{open.note}</p>}
                </div>
                <button type="button" onClick={() => select(null)} className="min-h-11 px-2 text-sm font-bold text-primary">
                  Close
                </button>
              </div>
              {scoring ? <ScoreForm key={open.id} paper={open} attempt={byPaper.get(open.id)} onSaved={() => {
                setScoring(false);
                window.scrollTo({ top: 0 });
              }} /> : <ExamTimer key={open.id} paper={open} />}
              {!scoring && (
                <div className="mt-3 border-t border-line pt-3">
                  <Button variant="soft" onClick={() => setScoring(true)}>
                    {byPaper.get(open.id) ? "Edit score and weak chapters" : "Log score and weak chapters"}
                  </Button>
                </div>
              )}
            </Card>
          )}

          {years.map((year) => {
            const group = list.filter((p) => p.year === year);
            if (!group.length) return null;
            return (
              <section key={year} aria-label={year === 2027 ? "Sample paper" : String(year)}>
                <h2 className="mb-1.5 text-sm font-extrabold uppercase tracking-wide text-ink-soft">{year === 2027 ? "2026-27 Sample Question Paper" : year}</h2>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {group.map((p) => {
                    const a = byPaper.get(p.id);
                    const status = a?.status ?? "todo";
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => select(p.id)}
                          className={`flex min-h-16 w-full items-center gap-3 rounded-2xl border bg-surface p-3 text-left ${open?.id === p.id ? "border-primary" : "border-line"}`}
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block font-extrabold">{p.sample ? "Sample paper" : p.code}</span>
                            <span className="block text-xs text-ink-soft">
                              {p.note ?? (planned.has(p.id) ? "In your plan" : "Extra practice")}
                              {a?.marks !== undefined ? ` · ${a.marks}/${a.maxMarks}` : ""}
                            </span>
                          </span>
                          <Chip className={status === "todo" ? "bg-surface-2 text-ink-soft" : status === "checked" ? "bg-good text-white" : "bg-accent-bg text-ink"}>{STATUS_TEXT[status]}</Chip>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </div>

        <div className="space-y-3">
          <Card>
            <h2 className="font-extrabold">{subject.name} score trend</h2>
            {scored.length ? (
              <LineChart points={scored} target={s.targets[activeSubject]} color={subject.color} ariaLabel={`${subject.name} paper scores as a percentage`} />
            ) : (
              <p className="mt-1 text-sm text-ink-soft">No scores yet. Do the sample paper first, log your marks, and the trend starts here.</p>
            )}
            <label className="mt-2 flex items-center gap-2 text-sm">
              <span className="font-bold">Target %</span>
              <input
                className="min-h-11 w-20 rounded-xl border border-line bg-surface px-3"
                inputMode="numeric"
                value={target ?? String(s.targets[activeSubject])}
                onChange={(e) => setTarget(e.target.value.replace(/\D/g, "").slice(0, 3))}
                onBlur={() => {
                  if (target !== null && target !== "") setSetting("targets", { ...s.targets, [activeSubject]: Math.max(33, Math.min(100, Number(target))) });
                  setTarget(null);
                }}
                aria-label={`Target percentage for ${subject.name}`}
              />
            </label>
          </Card>
          <Card>
            <p className="text-sm font-bold">{PAPER_SOURCES.note}</p>
            <ul className="mt-1 space-y-1 text-sm">
              <li>
                <a className="inline-flex min-h-11 items-center font-bold text-primary underline" href={PAPER_SOURCES.questionPapers} target="_blank" rel="noopener noreferrer">
                  Previous years&apos; question papers (cbse.gov.in)
                </a>
              </li>
              <li>
                <a className="inline-flex min-h-11 items-center font-bold text-primary underline" href={PAPER_SOURCES.markingSchemes} target="_blank" rel="noopener noreferrer">
                  Marking schemes (cbse.gov.in)
                </a>
              </li>
              <li>
                <a className="inline-flex min-h-11 items-center font-bold text-primary underline" href={PAPER_SOURCES.samplePapers} target="_blank" rel="noopener noreferrer">
                  Sample papers 2026-27 (cbseacademic.nic.in)
                </a>
              </li>
            </ul>
            <p className="mt-1 text-xs text-ink-soft">Open the PDF beside this app in split-screen and run the timer here.</p>
          </Card>
        </div>
      </div>
    </>
  );
}

function PapersPage() {
  return (
    <Suspense fallback={null}>
      <PapersInner />
    </Suspense>
  );
}

export default whenReady(PapersPage);
