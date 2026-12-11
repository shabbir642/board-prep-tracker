"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { whenReady } from "@/components/ready";
import { Bar, Button, Card, PageTitle, inputClass } from "@/components/ui";
import { chapterById, chaptersOf, shortTitle } from "@/data/chapters";
import { CLAT_INFO, CLAT_NEXT_STEPS } from "@/data/clat";
import { CLAT_CHAPTER_IDS, CLAT_SKILLS, clatLinkFor } from "@/data/clatLinks";
import { SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { currentPhase, logCaNote, progressOf, weekInput } from "@/lib/actions";
import { boardsOver, skillMeters } from "@/lib/clatStats";
import { daysBetween, formatDay, weekStart } from "@/lib/dates";
import { setSetting, useSettings } from "@/lib/settings";
import { weekSummary } from "@/lib/stats";
import { remove, useTable } from "@/lib/store";
import { useToday } from "@/lib/useToday";
import { minutesLabel } from "@/lib/view";

function LogForm() {
  const [headline, setHeadline] = useState("");
  const [learned, setLearned] = useState("");
  const [subject, setSubject] = useState<SubjectId | "">("");
  const [chapterId, setChapterId] = useState("");
  const [saved, setSaved] = useState(false);
  const ok = headline.trim().length > 2 && learned.trim().length > 2;
  return (
    <Card>
      <h2 id="log" className="scroll-mt-4 font-extrabold">
        Read like a CLAT aspirant
      </h2>
      <p className="text-sm text-ink-soft">Optional, 10 minutes: read one newspaper editorial or news article, then note it here. It helps your English reading for boards too.</p>
      <div className="mt-2 space-y-2">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Headline</span>
          <input className={inputClass} value={headline} maxLength={140} onChange={(e) => setHeadline(e.target.value)} placeholder="What was the article about?" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-bold">One line on what you learned</span>
          <input className={inputClass} value={learned} maxLength={240} onChange={(e) => setLearned(e.target.value)} placeholder="In your own words" />
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-sm font-bold">Connects to a subject? (optional)</span>
            <select
              className={inputClass}
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value as SubjectId | "");
                setChapterId("");
              }}
            >
              <option value="">No tag</option>
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          {subject && (
            <label className="block">
              <span className="mb-1 block text-sm font-bold">Chapter (optional)</span>
              <select className={inputClass} value={chapterId} onChange={(e) => setChapterId(e.target.value)}>
                <option value="">Whole subject</option>
                {chaptersOf(subject)
                  .filter((c) => c.inSyllabus && c.kind !== "skill")
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {shortTitle(c)}
                    </option>
                  ))}
              </select>
            </label>
          )}
        </div>
        <div className="flex items-center gap-3">
          <Button
            disabled={!ok}
            onClick={() => {
              logCaNote({ headline, learned, subject: subject || undefined, chapterId: chapterId || undefined });
              setHeadline("");
              setLearned("");
              setSubject("");
              setChapterId("");
              setSaved(true);
            }}
          >
            Add to notebook
          </Button>
          {saved && (
            <span className="text-sm font-bold text-good" role="status">
              Added.
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}

function Notebook() {
  const notes = useTable("caNotes");
  const [q, setQ] = useState("");
  const sorted = useMemo(() => [...notes].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.updatedAt - a.updatedAt)), [notes]);
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? sorted.filter((n) => {
        const c = n.chapterId ? chapterById(n.chapterId) : undefined;
        return `${n.headline} ${n.learned} ${n.subject ? subjectById(n.subject).name : ""} ${c ? c.title : ""}`.toLowerCase().includes(needle);
      })
    : sorted;
  return (
    <Card>
      <h2 className="font-extrabold">Current affairs notebook</h2>
      {notes.length ? (
        <>
          <input className={`${inputClass} mt-2`} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${notes.length} note${notes.length === 1 ? "" : "s"}`} aria-label="Search your notebook" />
          <ul className="mt-2 divide-y divide-line">
            {shown.slice(0, 60).map((n) => {
              const c = n.chapterId ? chapterById(n.chapterId) : undefined;
              return (
                <li key={n.id} className="flex items-start gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="font-bold leading-snug">{n.headline}</p>
                    <p className="text-sm">{n.learned}</p>
                    <p className="mt-0.5 text-xs text-ink-soft">
                      {formatDay(n.date)}
                      {n.subject ? ` · ${subjectById(n.subject).name}` : ""}
                      {c ? `: ${shortTitle(c)}` : ""}
                    </p>
                  </div>
                  <button type="button" onClick={() => remove("caNotes", n.id)} aria-label={`Delete note: ${n.headline}`} className="min-h-11 shrink-0 px-2 text-xs font-bold text-ink-soft">
                    Delete
                  </button>
                </li>
              );
            })}
          </ul>
          {!shown.length && <p className="mt-2 text-sm text-ink-soft">No notes match “{q}”.</p>}
        </>
      ) : (
        <p className="mt-1 text-sm text-ink-soft">Empty for now. Read one article today and add your first note above.</p>
      )}
    </Card>
  );
}

function ClatPage() {
  const s = useSettings();
  const today = useToday();
  const papers = useTable("papers");
  const stored = useTable("chapters");
  const tasks = useTable("tasks");
  const phase = currentPhase(today);
  const over = boardsOver(s.examDates, today);
  const paused = !over && (phase === "C" || phase === "D");

  const meters = useMemo(() => skillMeters(papers), [papers]);
  const linked = useMemo(() => {
    void stored;
    return CLAT_CHAPTER_IDS.map((id) => ({ c: chapterById(id)!, p: progressOf(id) })).filter((x) => x.c && x.c.inSyllabus && !x.p.hidden);
  }, [stored]);
  const finished = linked.filter((x) => x.p.status !== "not_started");
  const weekMinutes = useMemo(() => {
    void tasks;
    return weekSummary(weekInput(weekStart(today), today)).clatMinutes;
  }, [tasks, today]);
  const [dateDraft, setDateDraft] = useState<string | null>(null);

  if (!s.clat) {
    return (
      <>
        <PageTitle title="⚖ CLAT Bridge" />
        <Card>
          <p className="font-extrabold">CLAT Bridge is switched off.</p>
          <p className="text-sm text-ink-soft">Nothing about CLAT will show in your plan. You can turn it back on any time.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button onClick={() => setSetting("clat", true)}>Turn it on</Button>
            <Link href="/settings" className="inline-flex min-h-12 items-center px-3 text-sm font-bold text-primary">
              Settings
            </Link>
          </div>
        </Card>
      </>
    );
  }

  return (
    <>
      <PageTitle
        title={over ? "Next up: CLAT" : "⚖ CLAT Bridge"}
        sub={over ? "Boards are done. Here is the head start you built without adding a single extra subject." : "Boards come first. This only shows where your board study already helps CLAT."}
      />

      {paused && (
        <Card className="mb-3 border-accent bg-accent-bg">
          <p className="font-extrabold">Paused until your boards are over</p>
          <p className="text-sm">From mock mode onwards the Bridge stays out of your way. Your notebook is still here to read.</p>
        </Card>
      )}

      <div className="grid gap-3 wide:grid-cols-2 wide:items-start">
        <div className="min-w-0 space-y-3">
          {over && (
            <Card className="border-primary">
              <h2 className="font-extrabold">A good way to start</h2>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                {CLAT_NEXT_STEPS.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ol>
            </Card>
          )}
          {!paused && <LogForm />}
          <Notebook />
        </div>

        <div className="min-w-0 space-y-3">
          {!over && (
            <Card>
              <p className="text-sm">
                Board study this week that also counted for CLAT: <span className="font-extrabold">{minutesLabel(weekMinutes)}</span>
              </p>
            </Card>
          )}

          <Card>
            <h2 className="font-extrabold">CLAT skills from board practice</h2>
            <p className="mb-2 text-sm text-ink-soft">These fill up when you rate question types while logging a past paper. Nothing extra to do.</p>
            <ul className="space-y-2.5">
              {CLAT_SKILLS.map((sk) => {
                const m = meters.find((x) => x.id === sk.id)!;
                return (
                  <li key={sk.id}>
                    <span className="mb-1 flex justify-between gap-2 text-sm">
                      <span className="font-bold">{sk.label}</span>
                      <span className="shrink-0 text-ink-soft">{sk.section}</span>
                    </span>
                    <Bar value={m.level} label={sk.label} />
                    <span className="text-xs text-ink-soft">{m.rated ? `Rated on ${m.rated} paper${m.rated === 1 ? "" : "s"}` : "Not rated yet"}</span>
                  </li>
                );
              })}
            </ul>
            {!papers.length && (
              <Link href="/papers" className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-primary">
                Log a past paper to start
              </Link>
            )}
          </Card>

          <Card>
            <h2 className="font-extrabold">⚖ chapters you have covered</h2>
            <p className="text-sm text-ink-soft">
              {finished.length} of {linked.length} board chapters that CLAT also draws on.
            </p>
            {finished.length ? (
              <ul className="mt-1 divide-y divide-line">
                {finished.map(({ c }) => (
                  <li key={c.id} className="py-1.5 text-sm">
                    <span className="font-bold">{shortTitle(c)}</span>
                    <span className="text-ink-soft"> · {subjectById(c.subject).name}</span>
                    <span className="block text-xs text-ink-soft">{clatLinkFor(c.id)?.clatSection.join(", ")}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm">None yet. They will appear here as you read them for boards.</p>
            )}
          </Card>

          <Card>
            <h2 className="font-extrabold">{CLAT_INFO.name}</h2>
            <p className="text-sm">{CLAT_INFO.summary}</p>
            <ul className="mt-1 space-y-1 text-sm">
              {CLAT_INFO.sections.map((x) => (
                <li key={x.name}>
                  <span className="font-bold">{x.name}:</span> <span className="text-ink-soft">{x.note}</span>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-sm">
              <span className="font-bold">Marking:</span> {CLAT_INFO.marking}
            </p>
            <a className="mt-1 inline-flex min-h-11 items-center text-sm font-bold text-primary underline" href={CLAT_INFO.checkLatest.url} target="_blank" rel="noopener noreferrer">
              {CLAT_INFO.checkLatest.label}
            </a>
            <label className="mt-1 block">
              <span className="mb-1 block text-sm font-bold">CLAT date (add it when it is announced)</span>
              <input
                type="date"
                className={inputClass}
                value={dateDraft ?? s.clatDate ?? ""}
                min={today}
                onChange={(e) => {
                  setDateDraft(e.target.value);
                  setSetting("clatDate", e.target.value || undefined);
                }}
              />
            </label>
            {s.clatDate && daysBetween(today, s.clatDate) >= 0 && <p className="mt-1 text-sm text-ink-soft">{daysBetween(today, s.clatDate)} days away.</p>}
            {!over && <p className="mt-2 text-xs text-ink-soft">{CLAT_INFO.reminder}</p>}
          </Card>
        </div>
      </div>
    </>
  );
}

export default whenReady(ClatPage);
