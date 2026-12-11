"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { LineChart } from "@/components/charts";
import { whenReady } from "@/components/ready";
import { Button, Card, Chip, PageTitle, inputClass } from "@/components/ui";
import { CHAPTERS, chapterById, chaptersOf, shortTitle } from "@/data/chapters";
import seed from "@/data/drillQuestions.json";
import { OFFICIAL_LINKS, SUBJECTS, subjectById, type SubjectId } from "@/data/subjects";
import { progressOf, saveDrill, uid } from "@/lib/actions";
import { formatDay, formatShort } from "@/lib/dates";
import { answerType, drillAverage, drillMinutes, mergeQuestions, normaliseSeed, rankDrills, rubricScore, wordGuide, type DrillQuestion } from "@/lib/drills";
import { compressImage } from "@/lib/image";
import { rankAll } from "@/lib/priority";
import { blobGet, localSet, put, remove, useLocal, useTable } from "@/lib/store";
import { MIN, clock } from "@/lib/timer";
import type { DrillRubric } from "@/lib/types";
import { useTimer, useWakeLock } from "@/lib/useTimer";
import { useToday } from "@/lib/useToday";

const SEED = normaliseSeed(seed, CHAPTERS);
const NO_META: { questionId: string } | null = null;
const EMPTY_RUBRIC: DrillRubric = { keyPoints: 2, withinLimit: false, structure: false, terms: false, checkedScheme: false };

function ChapterSelect({ subject, value, onChange }: { subject: SubjectId; value: string; onChange: (v: string) => void }) {
  return (
    <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Chapter">
      <option value="">No chapter</option>
      {chaptersOf(subject)
        .filter((c) => c.inSyllabus)
        .map((c) => (
          <option key={c.id} value={c.id}>
            {shortTitle(c)}
          </option>
        ))}
    </select>
  );
}

function MarksPicker({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Marks">
      {[1, 2, 3, 4, 5, 6, 8].map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === m}
          onClick={() => onChange(m)}
          className={`min-h-11 min-w-11 rounded-xl border px-3 text-sm font-bold ${value === m ? "border-transparent bg-primary text-primary-ink" : "border-line bg-surface"}`}
        >
          {m}
        </button>
      ))}
    </div>
  );
}

function AddQuestion({ subject, onAdded }: { subject: SubjectId; onAdded: (id: string) => void }) {
  const [text, setText] = useState("");
  const [sub, setSub] = useState<SubjectId>(subject);
  const [chapterId, setChapterId] = useState("");
  const [marks, setMarks] = useState(4);
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="mb-1 block text-sm font-bold">Question</span>
        <textarea className={`${inputClass} min-h-20 py-2`} value={text} maxLength={600} onChange={(e) => setText(e.target.value)} placeholder="Copy one from a past paper or your textbook exercises" />
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1 block text-sm font-bold">Subject</span>
          <select
            className={inputClass}
            value={sub}
            onChange={(e) => {
              setSub(e.target.value as SubjectId);
              setChapterId("");
            }}
          >
            {SUBJECTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div>
          <span className="mb-1 block text-sm font-bold">Chapter</span>
          <ChapterSelect subject={sub} value={chapterId} onChange={setChapterId} />
        </div>
      </div>
      <div>
        <span className="mb-1 block text-sm font-bold">Marks</span>
        <MarksPicker value={marks} onChange={setMarks} />
      </div>
      <Button
        disabled={text.trim().length < 5}
        onClick={() => {
          const id = uid();
          put("questions", { id, updatedAt: 0, subject: sub, chapterId: chapterId || undefined, marks, text: text.trim() });
          setText("");
          onAdded(id);
        }}
      >
        Add question
      </Button>
    </div>
  );
}

function PhotoView({ id }: { id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let made: string | null = null;
    let off = false;
    void blobGet(`drill:${id}`).then((b) => {
      if (off) return;
      if (!b) return setMissing(true);
      made = URL.createObjectURL(b);
      setUrl(made);
    });
    return () => {
      off = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [id]);
  if (missing) return <p className="text-xs text-ink-soft">The photo is stored on the device where it was taken.</p>;
  // eslint-disable-next-line @next/next/no-img-element -- a local blob, not a remote image
  return url ? <img src={url} alt="Your handwritten answer" className="mt-2 max-h-[70vh] w-full rounded-xl border border-line object-contain" /> : null;
}

function DrillsInner() {
  const params = useSearchParams();
  const today = useToday();
  const tasks = useTable("tasks");
  const custom = useTable("questions");
  const attempts = useTable("drills");
  const stored = useTable("chapters");
  const timer = useTimer("drill");
  const meta = useLocal<{ questionId: string } | null>("drillMeta", NO_META);

  const task = tasks.find((t) => t.id === (params.get("task") ?? `drill:${today}`)) ?? tasks.find((t) => t.id === `drill:${today}`);
  const [chosen, setChosen] = useState<SubjectId | null>(null);
  const subject: SubjectId = chosen ?? task?.subject ?? "history";
  const sub = subjectById(subject);
  const [skip, setSkip] = useState(0);
  const [pinned, setPinned] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [rubric, setRubric] = useState<DrillRubric>(EMPTY_RUBRIC);
  const [photo, setPhoto] = useState<{ blob: Blob; name: string } | null>(null);
  const [photoError, setPhotoError] = useState("");
  const [savedScore, setSavedScore] = useState<number | null>(null);
  const [savedChapter, setSavedChapter] = useState(false);
  const [trendSubject, setTrendSubject] = useState<SubjectId | null>(null);
  const [openPhoto, setOpenPhoto] = useState<string | null>(null);

  const questions = useMemo(() => mergeQuestions(SEED, custom), [custom]);
  const ranks = useMemo(() => {
    void stored;
    return rankAll(CHAPTERS, new Set(CHAPTERS.filter((c) => progressOf(c.id).hidden).map((c) => c.id)));
  }, [stored]);
  const ranked = useMemo(
    () => rankDrills({ questions, subject, date: today, attempts, level: (id) => ranks.get(id)?.level, starred: (id) => !!ranks.get(id)?.starred }),
    [questions, subject, today, attempts, ranks],
  );

  const v = timer.view;
  const active = v && meta ? questions.find((x) => x.id === meta.questionId) : undefined;
  const q: DrillQuestion | undefined = active ?? (pinned ? questions.find((x) => x.id === pinned) : undefined) ?? (ranked.length ? ranked[skip % ranked.length] : undefined);
  const writing = !!v && !!active && (v.phase === "running" || v.phase === "paused" || v.phase === "reading");
  const checking = !!v && !!active && (v.phase === "done" || v.phase === "stopped");
  useWakeLock(writing && v?.phase === "running");
  const doneToday = attempts.some((a) => a.date === today);
  const chapter = q?.chapterId ? chapterById(q.chapterId) : undefined;
  const qSub = q ? subjectById(q.subject) : sub;

  const start = () => {
    if (!q) return;
    setSavedScore(null);
    setRubric(EMPTY_RUBRIC);
    setPhoto(null);
    localSet("drillMeta", { questionId: q.id });
    timer.start(drillMinutes(q.marks) * MIN);
  };
  const cancel = () => {
    timer.clear();
    localSet("drillMeta", undefined);
  };
  const save = () => {
    if (!q || !v) return;
    saveDrill({ questionId: q.id, subject: q.subject, chapterId: q.chapterId, marks: q.marks, secondsTaken: Math.round(v.usedMs / 1000), rubric, photo: photo?.blob });
    setSavedScore(rubricScore(rubric));
    setSavedChapter(!!q.chapterId);
    cancel();
    setPinned(null);
    setSkip(0);
  };

  const tSub = trendSubject ?? subject;
  const trend = attempts
    .filter((a) => a.subject === tSub)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.updatedAt - b.updatedAt))
    .slice(-12)
    .map((a) => ({ label: formatShort(a.date), value: a.score }));
  const recent = [...attempts].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.updatedAt - a.updatedAt)).slice(0, 8);

  return (
    <>
      <PageTitle title="Answer-writing drill" sub="One question a day, written by hand, then a quick honest self-check. About 15 minutes." />

      <div className="grid gap-3 wide:grid-cols-[minmax(0,1fr)_22rem] wide:items-start">
        <div className="min-w-0 space-y-3">
          {savedScore !== null && (
            <Card className="border-good">
              <p className="font-extrabold">Saved. Your self-check comes to {savedScore} out of 100.</p>
              <p className="text-sm text-ink-soft">{savedScore < 50 && savedChapter ? "That chapter will get a little more revision in your plan." : "That's today's drill done. Showing up is the hard part."}</p>
              <Link href="/" className="mt-2 inline-flex min-h-12 items-center rounded-xl bg-primary px-4 font-bold text-primary-ink">
                Back to Today
              </Link>
            </Card>
          )}

          {!writing && !checking && (
            <div className="flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Subject">
              {SUBJECTS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={x.id === subject}
                  onClick={() => {
                    setChosen(x.id);
                    setSkip(0);
                    setPinned(null);
                    setEditing(false);
                  }}
                  className={`min-h-12 shrink-0 rounded-xl border px-4 text-sm font-bold ${x.id === subject ? "border-transparent" : "border-line bg-surface"}`}
                  style={x.id === subject ? { background: x.color, color: "var(--surface)" } : undefined}
                >
                  {x.name}
                  {task?.subject === x.id && !doneToday ? " · today" : ""}
                </button>
              ))}
            </div>
          )}

          {q ? (
            <Card className={writing || checking ? "border-primary" : ""}>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full px-2.5 py-1 text-xs font-bold" style={{ background: qSub.color, color: "var(--surface)" }}>
                  {qSub.name}
                </span>
                <Chip className="bg-surface-2">{answerType(q.marks)}</Chip>
                <Chip className="bg-surface-2">{wordGuide(q.marks)}</Chip>
                <Chip className="bg-surface-2">{drillMinutes(q.marks)} min</Chip>
                {q.repeated && <Chip className="bg-accent-bg">★ asked in more than one year</Chip>}
              </div>
              {chapter && <p className="mt-2 text-sm font-bold text-ink-soft">{shortTitle(chapter)}</p>}
              <p className="mt-1 text-lg font-bold leading-snug">{q.text}</p>
              {q.papers.length > 0 && <p className="mt-1 text-xs text-ink-soft">Asked in: {q.papers.join(", ")}</p>}
              {q.custom && <p className="mt-1 text-xs text-ink-soft">Your own question</p>}

              {!writing && !checking && (
                <>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size="lg" onClick={start}>
                      Start the timer
                    </Button>
                    {ranked.length > 1 && (
                      <Button
                        variant="soft"
                        onClick={() => {
                          setPinned(null);
                          setSkip(skip + 1);
                          setEditing(false);
                        }}
                      >
                        A different question
                      </Button>
                    )}
                    <Button variant="ghost" onClick={() => setEditing(!editing)}>
                      {editing ? "Close" : "Fix chapter or marks"}
                    </Button>
                  </div>
                  {editing && (
                    <div className="mt-3 space-y-2 rounded-xl bg-surface-2 p-3">
                      <p className="text-sm text-ink-soft">Chapter and marks were tagged automatically. Change them if they look wrong.</p>
                      <ChapterSelect
                        subject={q.subject}
                        value={q.chapterId ?? ""}
                        onChange={(val) => put("questions", { id: q.id, updatedAt: 0, override: !q.custom || undefined, subject: q.subject, chapterId: val || undefined, marks: q.marks, text: q.custom ? q.text : "" })}
                      />
                      <MarksPicker value={q.marks} onChange={(m) => put("questions", { id: q.id, updatedAt: 0, override: !q.custom || undefined, subject: q.subject, chapterId: q.chapterId, marks: m, text: q.custom ? q.text : "" })} />
                      {q.custom && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            remove("questions", q.id);
                            setPinned(null);
                            setEditing(false);
                          }}
                        >
                          Delete this question
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}

              {writing && v && (
                <div className="mt-3 border-t border-line pt-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-ink-soft" aria-live="polite">
                    {v.phase === "paused" ? "Paused" : "Write on paper. Time left"}
                  </p>
                  <p className="text-5xl font-extrabold tabular-nums" style={{ color: qSub.color }} role="timer">
                    {clock(v.remainingMs)}
                  </p>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-surface-2">
                    <div className="h-full rounded-full" style={{ width: `${v.fraction * 100}%`, background: qSub.color }} />
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button onClick={timer.stop}>Done writing</Button>
                    {v.phase === "paused" ? (
                      <Button variant="soft" onClick={timer.resume}>
                        Resume
                      </Button>
                    ) : (
                      <Button variant="soft" onClick={timer.pause}>
                        Pause
                      </Button>
                    )}
                    <Button variant="ghost" onClick={cancel}>
                      Cancel
                    </Button>
                  </div>
                </div>
              )}

              {checking && v && (
                <div className="mt-3 space-y-3 border-t border-line pt-3">
                  <p className="font-extrabold">{v.phase === "done" ? "Time's up. Pen down." : `Done in ${clock(v.usedMs)}.`} Now check your own answer.</p>
                  <fieldset>
                    <legend className="mb-1 text-sm font-bold">Covered the key points?</legend>
                    <div className="grid grid-cols-4 gap-1.5">
                      {["None", "Some", "Most", "All"].map((label, i) => (
                        <button
                          key={label}
                          type="button"
                          aria-pressed={rubric.keyPoints === i}
                          onClick={() => setRubric({ ...rubric, keyPoints: i })}
                          className={`min-h-12 rounded-xl border text-sm font-bold ${rubric.keyPoints === i ? "border-transparent bg-primary text-primary-ink" : "border-line bg-surface"}`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                  {(
                    [
                      ["withinLimit", `Within the word limit (${wordGuide(q.marks)})?`],
                      ["structure", "Clear structure: opening, points, closing line?"],
                      ["terms", "Used subject terms or examples?"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex min-h-12 items-center gap-3">
                      <input type="checkbox" className="size-6 shrink-0 accent-[var(--primary)]" checked={rubric[key]} onChange={(e) => setRubric({ ...rubric, [key]: e.target.checked })} />
                      <span>{label}</span>
                    </label>
                  ))}
                  <label className="flex min-h-12 items-center gap-3">
                    <input type="checkbox" className="size-6 shrink-0 accent-[var(--primary)]" checked={rubric.checkedScheme} onChange={(e) => setRubric({ ...rubric, checkedScheme: e.target.checked })} />
                    <span>
                      Checked against the marking scheme?{" "}
                      <a className="font-bold text-primary underline" href={OFFICIAL_LINKS.markingSchemes} target="_blank" rel="noopener noreferrer">
                        Open CBSE marking schemes
                      </a>
                    </span>
                  </label>

                  <div>
                    <label className="inline-flex min-h-12 cursor-pointer items-center rounded-xl border border-line bg-surface-2 px-4 text-sm font-bold">
                      {photo ? "Change photo" : "Add a photo of your answer (optional)"}
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="sr-only"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (!f) return;
                          setPhotoError("");
                          try {
                            const c = await compressImage(f);
                            setPhoto({ blob: c.blob, name: f.name });
                          } catch (err) {
                            setPhotoError(err instanceof Error ? err.message : "Could not use that photo.");
                          }
                        }}
                      />
                    </label>
                    {photo && <span className="ml-2 text-sm text-good">Photo ready ({Math.round(photo.blob.size / 1024)} KB). It stays on this tablet.</span>}
                    {photoError && <p className="mt-1 text-sm text-warn">{photoError}</p>}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button size="lg" onClick={save}>
                      Save drill
                    </Button>
                    <Button variant="ghost" onClick={cancel}>
                      Discard
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          ) : (
            <Card>
              <p className="font-extrabold">No {sub.name} questions in the bank yet.</p>
              <p className="text-sm text-ink-soft">Add one from a past paper below and it becomes today&apos;s drill.</p>
            </Card>
          )}

          {!writing && !checking && (
            <Card>
              <button type="button" className="flex min-h-11 w-full items-center justify-between text-left font-extrabold" aria-expanded={adding || !q} onClick={() => setAdding(!adding)}>
                Add your own question
                <span className="text-ink-soft">{adding || !q ? "−" : "+"}</span>
              </button>
              {(adding || !q) && (
                <div className="mt-2">
                  <AddQuestion
                    key={subject}
                    subject={subject}
                    onAdded={(id) => {
                      setPinned(id);
                      setAdding(false);
                    }}
                  />
                </div>
              )}
            </Card>
          )}
        </div>

        <div className="min-w-0 space-y-3">
          <Card>
            <h2 className="font-extrabold">Answer-writing score</h2>
            <p className="text-sm text-ink-soft">From your own self-checks. The app never grades your answers.</p>
            <div className="my-2 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Subject for trend">
              {SUBJECTS.map((x) => (
                <button
                  key={x.id}
                  type="button"
                  role="tab"
                  aria-selected={x.id === tSub}
                  onClick={() => setTrendSubject(x.id)}
                  className={`min-h-11 shrink-0 rounded-xl border px-3 text-sm font-bold ${x.id === tSub ? "border-transparent" : "border-line bg-surface"}`}
                  style={x.id === tSub ? { background: x.color, color: "var(--surface)" } : undefined}
                >
                  {x.short}
                </button>
              ))}
            </div>
            {trend.length ? (
              <>
                <LineChart points={trend} color={subjectById(tSub).color} unit="" ariaLabel={`${subjectById(tSub).name} answer-writing scores out of 100`} />
                <p className="text-sm text-ink-soft">Average of your last few: {drillAverage(attempts, tSub)} out of 100.</p>
              </>
            ) : (
              <p className="text-sm text-ink-soft">No {subjectById(tSub).name} drills yet. Your first one starts the trend.</p>
            )}
          </Card>

          <Card>
            <h2 className="font-extrabold">Recent drills</h2>
            {recent.length ? (
              <ul className="mt-1 divide-y divide-line">
                {recent.map((a) => {
                  const question = questions.find((x) => x.id === a.questionId);
                  return (
                    <li key={a.id} className="py-2">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="line-clamp-2 text-sm font-bold">{question?.text ?? "Question removed"}</p>
                          <p className="text-xs text-ink-soft">
                            {formatDay(a.date)} · {subjectById(a.subject).name} · {a.marks} marks · {clock(a.secondsTaken * 1000)}
                          </p>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold">{a.score}</span>
                      </div>
                      {a.hasPhoto && (
                        <button type="button" className="min-h-11 text-sm font-bold text-primary" aria-expanded={openPhoto === a.id} onClick={() => setOpenPhoto(openPhoto === a.id ? null : a.id)}>
                          {openPhoto === a.id ? "Hide my answer" : "Look at my answer"}
                        </button>
                      )}
                      {openPhoto === a.id && <PhotoView id={a.id} />}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-ink-soft">Nothing yet. Start today&apos;s drill and it will show here.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function DrillsPage() {
  return (
    <Suspense fallback={null}>
      <DrillsInner />
    </Suspense>
  );
}

export default whenReady(DrillsPage);
