"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { whenReady } from "@/components/ready";
import { AnswerPhoto } from "@/components/tests/Photo";
import { Button, Card, EmptyState, inputClass } from "@/components/ui";
import { subjectById } from "@/data/subjects";
import { formatDay } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { ApiError } from "@/lib/sync";
import { finalScore, slots, totalMarks, wordCount, type Answer, type TestQuestion, type TestView } from "@/lib/testModel";
import { addPhoto, finishTest, flushTest, refreshTests, remainingMs, removePhoto, setAnswer, startTestRemote, useTests, useWork, type Work } from "@/lib/testsClient";
import { clock } from "@/lib/timer";
import { useWakeLock } from "@/lib/useTimer";

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = active ? setInterval(tick, 500) : undefined;
    document.addEventListener("visibilitychange", tick);
    return () => {
      if (id) clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [active]);
  return now;
}

// ---------- before starting ----------

function StartScreen({ t }: { t: TestView }) {
  const s = useSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = async () => {
    setBusy(true);
    setError("");
    try {
      await startTestRemote(t.id);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 0 ? "You need the internet for a moment to start a test. After that it works offline." : e instanceof ApiError ? e.message : "Something went wrong. Please try again.");
    } finally {
      setBusy(false);
    }
  };
  const n = slots(t.spec).length;
  return (
    <Card className="mx-auto max-w-xl">
      <p className="text-sm font-bold" style={{ color: subjectById(t.spec.subject).color }}>
        {subjectById(t.spec.subject).name} · test from {s.brotherName}
      </p>
      <h1 className="text-2xl font-extrabold">{t.spec.title}</h1>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
        {[
          ["Time", `${t.spec.minutes} min`],
          ["Questions", String(n)],
          ["Marks", String(totalMarks(t.spec))],
        ].map(([k, v]) => (
          <div key={k} className="rounded-xl bg-surface-2 p-2">
            <dt className="text-xs font-bold text-ink-soft">{k}</dt>
            <dd className="text-lg font-extrabold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm">Due {formatDay(t.spec.due)}.</p>
      {t.spec.note && <p className="mt-2 rounded-xl bg-accent-bg p-3 text-sm">“{t.spec.note}”</p>}
      <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-soft">
        <li>The clock starts when you tap Start and can&apos;t be paused. It hands in by itself when time is up.</li>
        <li>Your answers save as you go. You can type, or write on paper and add photos.</li>
        <li>Keep paper, pens and water ready before you start.</li>
      </ul>
      {error && (
        <p className="mt-3 text-sm font-bold text-warn" role="alert">
          {error}
        </p>
      )}
      <div className="mt-4 flex items-center gap-3">
        <Button size="lg" onClick={start} disabled={busy}>
          {busy ? "Starting…" : "Start the test"}
        </Button>
        <Link href="/tests" className="min-h-12 content-center font-bold text-primary">
          Not now
        </Link>
      </div>
    </Card>
  );
}

// ---------- during ----------

function Written({ testId, slotId, answer, wordLimit, locked, label }: { testId: string; slotId: string; answer: Answer | undefined; wordLimit?: number; locked: boolean; label: string }) {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const words = wordCount(answer?.text);
  const pick = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    setError("");
    try {
      await addPhoto(testId, slotId, f);
    } catch (e) {
      setError(e instanceof Error ? e.message : "That photo couldn't be added. Try again.");
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  };
  return (
    <div className="mt-2">
      <textarea
        className={`${inputClass} min-h-32 py-2`}
        value={answer?.text ?? ""}
        onChange={(e) => setAnswer(testId, slotId, { text: e.target.value })}
        placeholder="Type your answer here, or write on paper and add a photo below"
        aria-label={`Answer to ${label}`}
        disabled={locked}
        rows={5}
      />
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-soft">
        <span className={wordLimit && words > wordLimit ? "font-bold text-warn" : ""}>
          {words} {words === 1 ? "word" : "words"}
          {wordLimit ? ` · limit ${wordLimit}` : ""}
        </span>
        <input ref={file} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick(e.target.files?.[0])} />
        <Button variant="soft" onClick={() => file.current?.click()} disabled={locked || busy}>
          {busy ? "Adding photo…" : "Add a photo of your answer"}
        </Button>
      </div>
      {error && (
        <p className="mt-1 text-sm font-bold text-warn" role="alert">
          {error}
        </p>
      )}
      {!!answer?.photos?.length && (
        <div className="mt-2 flex flex-wrap gap-3">
          {answer.photos.map((p, i) => (
            <AnswerPhoto key={p} id={p} label={`Photo ${i + 1} for ${label}`} onRemove={locked ? undefined : () => removePhoto(testId, slotId, p)} />
          ))}
        </div>
      )}
    </div>
  );
}

function QuestionCard({ t, q, n, work, locked }: { t: TestView; q: TestQuestion; n: number; work: Work; locked: boolean }) {
  const label = `question ${n}`;
  return (
    <Card as="article" className="scroll-mt-24">
      <div id={`q-${q.id}`} className="scroll-mt-24">
        <p className="flex items-baseline justify-between gap-2 text-sm font-bold text-ink-soft">
          <span>Question {n}</span>
          <span>
            {q.type === "source" ? (q.parts ?? []).reduce((s, p) => s + p.marks, 0) : q.marks} {q.marks === 1 && q.type !== "source" ? "mark" : "marks"}
          </span>
        </p>
        {q.type === "source" && q.passage && <blockquote className="mt-1 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-[15px] leading-relaxed">{q.passage}</blockquote>}
        {q.text && <p className="mt-1 whitespace-pre-wrap text-base font-bold">{q.text}</p>}

        {q.type === "mcq" && (
          <div className="mt-2 grid gap-2" role="radiogroup" aria-label={`Options for ${label}`}>
            {(q.options ?? []).map((o, i) => {
              const on = work.answers[q.id]?.choice === i;
              return (
                <button
                  key={i}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  disabled={locked}
                  onClick={() => setAnswer(t.id, q.id, { choice: i })}
                  className={`flex min-h-12 items-center gap-3 rounded-xl border px-3 py-2 text-left ${on ? "border-primary bg-primary text-primary-ink" : "border-line bg-surface"}`}
                >
                  <span className={`grid size-7 shrink-0 place-items-center rounded-full border text-sm font-extrabold ${on ? "border-primary-ink" : "border-line"}`}>{"ABCD"[i]}</span>
                  <span>{o}</span>
                </button>
              );
            })}
          </div>
        )}
        {(q.type === "short" || q.type === "long") && <Written testId={t.id} slotId={q.id} answer={work.answers[q.id]} wordLimit={q.wordLimit} locked={locked} label={label} />}
        {q.type === "source" &&
          (q.parts ?? []).map((p, i) => (
            <div key={p.id} className="mt-3 border-t border-line pt-3">
              <p className="flex items-baseline justify-between gap-2">
                <span className="font-bold">
                  ({"abcdefgh"[i]}) {p.text}
                </span>
                <span className="shrink-0 text-sm font-bold text-ink-soft">{p.marks}</span>
              </p>
              <Written testId={t.id} slotId={p.id} answer={work.answers[p.id]} locked={locked} label={`${label} part ${"abcdefgh"[i]}`} />
            </div>
          ))}
      </div>
    </Card>
  );
}

function Attempt({ t }: { t: TestView }) {
  const work = useWork(t.id);
  const now = useNow(!work.submit);
  const left = remainingMs(t, now);
  const locked = !!work.submit;
  const [confirm, setConfirm] = useState(false);
  useWakeLock(!locked);

  // Time's up: hand in whatever is there.
  useEffect(() => {
    if (left <= 0 && !work.submit && t.status === "in_progress") finishTest(t.id, true, t.spec.minutes * 60);
  }, [left, work.submit, t.id, t.status, t.spec.minutes]);

  // Keep trying to send while this screen is open (she may have been offline).
  useEffect(() => {
    const again = () => void flushTest(t.id);
    window.addEventListener("online", again);
    const id = setInterval(again, 20_000);
    return () => {
      window.removeEventListener("online", again);
      clearInterval(id);
    };
  }, [t.id]);

  const all = slots(t.spec);
  const answered = all.filter((s) => {
    const a = work.answers[s.id];
    return a && (a.choice !== undefined || a.text?.trim() || a.photos?.length);
  }).length;
  const used = t.spec.minutes * 60 - Math.max(0, left) / 1000;
  const low = left < 5 * 60_000;
  const saved = work.submit ? "Handing in…" : work.dirty || work.pendingPhotos.length ? "Saving…" : work.savedAt ? "All answers saved" : "Answers save as you go";

  return (
    <div className="mx-auto max-w-3xl">
      <header className="sticky top-0 z-10 -mx-1 mb-3 rounded-b-2xl border border-t-0 border-line bg-surface px-3 py-2 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{t.spec.title}</p>
            <p className="text-xs text-ink-soft" role="status" aria-live="polite">
              {answered} of {all.length} answered · {saved}
            </p>
          </div>
          <p className={`shrink-0 font-mono text-2xl font-extrabold tabular-nums ${low ? "text-warn" : ""}`} role="timer" aria-label="Time left">
            {clock(Math.max(0, left))}
          </p>
        </div>
        <nav className="mt-1.5 flex gap-1.5 overflow-x-auto pb-1" aria-label="Jump to a question">
          {t.spec.questions.map((q, i) => {
            const ids = q.type === "source" ? (q.parts ?? []).map((p) => p.id) : [q.id];
            const done = ids.every((id) => {
              const a = work.answers[id];
              return a && (a.choice !== undefined || a.text?.trim() || a.photos?.length);
            });
            return (
              <a key={q.id} href={`#q-${q.id}`} className={`grid size-11 shrink-0 place-items-center rounded-full border text-sm font-extrabold ${done ? "border-transparent bg-primary text-primary-ink" : "border-line bg-surface"}`} aria-label={`Question ${i + 1}${done ? ", answered" : ""}`}>
                {i + 1}
              </a>
            );
          })}
        </nav>
      </header>

      <div className="space-y-3">
        {t.spec.questions.map((q, i) => (
          <QuestionCard key={q.id} t={t} q={q} n={i + 1} work={work} locked={locked} />
        ))}
      </div>

      <footer className="mt-4 rounded-2xl border border-line bg-surface p-4">
        {confirm ? (
          <div>
            <p className="font-bold">
              Hand in now? {all.length - answered > 0 ? `${all.length - answered} ${all.length - answered === 1 ? "question is" : "questions are"} still blank.` : "Every question has an answer."}
            </p>
            <p className="text-sm text-ink-soft">You can&apos;t change answers after this.</p>
            <div className="mt-2 flex gap-2">
              <Button size="lg" onClick={() => finishTest(t.id, false, used)} disabled={locked}>
                Yes, hand in
              </Button>
              <Button variant="soft" size="lg" onClick={() => setConfirm(false)}>
                Keep going
              </Button>
            </div>
          </div>
        ) : (
          <Button size="lg" onClick={() => setConfirm(true)} disabled={locked}>
            {locked ? "Handing in…" : "Hand in the test"}
          </Button>
        )}
        {locked && <p className="mt-2 text-sm text-ink-soft">Your answers are safe on this tablet. If you&apos;re offline they will be sent as soon as you&apos;re back online.</p>}
      </footer>
    </div>
  );
}

// ---------- after ----------

function Review({ t }: { t: TestView }) {
  const s = useSettings();
  const returned = t.status === "returned";
  const score = returned ? finalScore(t) : null;
  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <Card>
        <p className="text-sm font-bold" style={{ color: subjectById(t.spec.subject).color }}>
          {subjectById(t.spec.subject).name}
        </p>
        <h1 className="text-2xl font-extrabold">{t.spec.title}</h1>
        {returned && score ? (
          <>
            <p className="mt-2 text-4xl font-extrabold text-primary">
              {score.marks}
              <span className="text-xl text-ink-soft"> / {score.max}</span>
            </p>
            {t.marking?.overall && <p className="mt-2 rounded-xl bg-accent-bg p-3">“{t.marking.overall}”</p>}
            {t.marking?.improve && (
              <p className="mt-2">
                <b>One thing to work on:</b> {t.marking.improve}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="mt-2 text-lg font-bold">Handed in{t.autoSubmitted ? " when time ran out" : ""}. Well done for doing it.</p>
            {t.mcq && t.mcq.max > 0 && (
              <p className="mt-1">
                Multiple choice: <b>{t.mcq.score}</b> of {t.mcq.max}.
              </p>
            )}
            <p className="mt-1 text-ink-soft">Waiting for {s.brotherName} to check the written answers. Your marks and his comments will appear here.</p>
          </>
        )}
        {t.timeUsedSec !== undefined && (
          <p className="mt-2 text-sm text-ink-soft">
            Time used: {Math.round(t.timeUsedSec / 60)} of {t.spec.minutes} min.
          </p>
        )}
        <Link href="/tests" className="mt-3 inline-flex min-h-12 items-center font-bold text-primary underline">
          Back to all tests
        </Link>
      </Card>

      {t.spec.questions.map((q, i) => {
        const parts = q.type === "source" ? (q.parts ?? []).map((p, j) => ({ id: p.id, text: `(${"abcdefgh"[j]}) ${p.text}`, marks: p.marks })) : [{ id: q.id, text: "", marks: q.marks }];
        return (
          <Card key={q.id} as="article">
            <p className="text-sm font-bold text-ink-soft">Question {i + 1}</p>
            {q.passage && <blockquote className="mt-1 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-[15px]">{q.passage}</blockquote>}
            {q.text && <p className="mt-1 whitespace-pre-wrap font-bold">{q.text}</p>}
            {parts.map((p) => {
              const a = t.answers[p.id];
              const m = t.marking?.perQuestion[p.id];
              const k = t.key?.[p.id];
              return (
                <div key={p.id} className={parts.length > 1 ? "mt-3 border-t border-line pt-3" : "mt-2"}>
                  {p.text && <p className="font-bold">{p.text}</p>}
                  {q.type === "mcq" ? (
                    <ul className="mt-1 space-y-1">
                      {(q.options ?? []).map((o, j) => {
                        const mine = a?.choice === j;
                        const right = returned && k?.correct === j;
                        return (
                          <li key={j} className={`flex items-center gap-2 rounded-xl border px-3 py-2 ${right ? "border-good" : mine ? "border-primary" : "border-line"}`}>
                            <span className="font-extrabold">{"ABCD"[j]}</span>
                            <span className="flex-1">{o}</span>
                            {mine && <span className="text-xs font-bold text-ink-soft">Your answer</span>}
                            {right && <span className="text-xs font-bold text-good">Correct</span>}
                          </li>
                        );
                      })}
                      {a?.choice === undefined && <li className="text-sm text-ink-soft">Not answered.</li>}
                    </ul>
                  ) : (
                    <>
                      {a?.text ? <p className="mt-1 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-[15px]">{a.text}</p> : !a?.photos?.length && <p className="mt-1 text-sm text-ink-soft">Not answered.</p>}
                      {!!a?.photos?.length && (
                        <div className="mt-2 flex flex-wrap gap-3">
                          {a.photos.map((id, n) => (
                            <AnswerPhoto key={id} id={id} label={`Photo ${n + 1} for question ${i + 1}`} />
                          ))}
                        </div>
                      )}
                    </>
                  )}
                  {returned && (
                    <div className="mt-2 text-sm">
                      <p className="font-extrabold">
                        {q.type === "mcq" ? (t.mcq?.correct?.[q.id] ? p.marks : 0) : (m?.marks ?? 0)} / {p.marks}
                      </p>
                      {m?.comment && <p className="mt-0.5">“{m.comment}”</p>}
                      {k?.points && (
                        <details className="mt-1">
                          <summary className="min-h-11 cursor-pointer content-center font-bold text-primary">Model answer / marking points</summary>
                          <p className="whitespace-pre-wrap rounded-xl bg-accent-bg p-3">{k.points}</p>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </Card>
        );
      })}
    </div>
  );
}

function TestScreen() {
  const id = useSearchParams().get("id") ?? "";
  const tests = useTests();
  const router = useRouter();
  const t = tests.find((x) => x.id === id);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    void refreshTests().then(() => setChecked(true));
  }, [id]);

  if (!t) {
    if (!checked) return <p className="p-6 text-center text-sm font-bold text-ink-soft">Opening the test…</p>;
    return <EmptyState title="That test isn't here any more." hint="It may have been withdrawn." action={<Button onClick={() => router.replace("/tests")}>Back to tests</Button>} />;
  }
  if (t.status === "assigned") return <StartScreen t={t} />;
  if (t.status === "in_progress") return <Attempt t={t} />;
  return <Review t={t} />;
}

const Screen = whenReady(TestScreen);

export default function TestAttemptPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}
