"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { whenReady } from "@/components/ready";
import { AnswerPhoto } from "@/components/tests/Photo";
import { Button, Card, EmptyState, Field, PageTitle, inputClass } from "@/components/ui";
import { subjectById } from "@/data/subjects";
import { formatDay, istDay } from "@/lib/dates";
import { ApiError } from "@/lib/sync";
import { LIMITS, finalScore, unmarked, wordCount, type Marking, type TestView } from "@/lib/testModel";
import { refreshTests, returnTestRemote, saveMarkingRemote, useTests } from "@/lib/testsClient";

function Check({ t }: { t: TestView }) {
  const router = useRouter();
  const editable = t.status === "submitted";
  const [m, setM] = useState<Marking>(() => t.marking ?? { perQuestion: {} });
  const [state, setState] = useState<"" | "saving" | "saved" | "returning">("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(m);

  const change = (next: Marking) => {
    setM(next);
    latest.current = next;
    setState("saving");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      saveMarkingRemote(t.id, latest.current)
        .then(() => setState("saved"))
        .catch(() => setState(""));
    }, 1200);
  };
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const setPer = (id: string, patch: { marks?: number; comment?: string }) => change({ ...m, perQuestion: { ...m.perQuestion, [id]: { ...m.perQuestion[id], ...patch } } });

  const send = async () => {
    if (timer.current) clearTimeout(timer.current);
    setState("returning");
    setError("");
    try {
      await returnTestRemote(t.id, latest.current);
      router.push("/guardian/tests");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That couldn't be sent. Check the internet and try again.");
      setState("");
      setConfirm(false);
    }
  };

  const left = unmarked(t.spec, m).length;
  const score = finalScore({ spec: t.spec, marking: m, mcq: t.mcq });
  const sub = subjectById(t.spec.subject);

  return (
    <main className="mx-auto w-full max-w-4xl px-3 py-4 sm:px-5">
      <PageTitle
        title={t.spec.title}
        sub={`${sub.name} · handed in ${t.submittedAt ? formatDay(istDay(t.submittedAt)) : ""}${t.timeUsedSec !== undefined ? ` · used ${Math.round(t.timeUsedSec / 60)} of ${t.spec.minutes} min` : ""}${t.autoSubmitted ? " · handed in by the clock" : ""}${t.late ? " · her tablet was offline, so it arrived late" : ""}`}
        right={
          <Link href="/guardian/tests" className="min-h-11 content-center font-bold text-primary underline">
            All tests
          </Link>
        }
      />
      <div className="space-y-3">
        {t.spec.questions.map((q, i) => {
          const parts = q.type === "source" ? (q.parts ?? []).map((p, j) => ({ id: p.id, text: `(${"abcdefgh"[j]}) ${p.text}`, marks: p.marks })) : [{ id: q.id, text: "", marks: q.marks }];
          return (
            <Card key={q.id} as="article">
              <p className="text-sm font-bold text-ink-soft">Question {i + 1}</p>
              {q.passage && <blockquote className="mt-1 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-sm">{q.passage}</blockquote>}
              {q.text && <p className="mt-1 whitespace-pre-wrap font-bold">{q.text}</p>}
              {parts.map((p) => {
                const a = t.answers[p.id];
                const k = t.key?.[p.id];
                const mine = m.perQuestion[p.id];
                if (q.type === "mcq") {
                  const right = t.mcq?.correct?.[q.id];
                  return (
                    <div key={p.id} className="mt-2 text-sm">
                      <ul className="space-y-1">
                        {(q.options ?? []).map((o, j) => (
                          <li key={j} className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 ${k?.correct === j ? "border-good" : a?.choice === j ? "border-warn" : "border-line"}`}>
                            <b>{"ABCD"[j]}</b>
                            <span className="flex-1">{o}</span>
                            {a?.choice === j && <span className="text-xs font-bold">Her answer</span>}
                            {k?.correct === j && <span className="text-xs font-bold text-good">Correct</span>}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1 font-extrabold">
                        Marked automatically: {right ? p.marks : 0} / {p.marks}
                        {a?.choice === undefined ? " (not answered)" : ""}
                      </p>
                    </div>
                  );
                }
                return (
                  <div key={p.id} className={parts.length > 1 ? "mt-3 border-t border-line pt-3" : "mt-2"}>
                    {p.text && <p className="font-bold">{p.text}</p>}
                    <div className="mt-1 grid gap-3 md:grid-cols-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink-soft">
                          Her answer{a?.text ? ` · ${wordCount(a.text)} words${q.wordLimit ? ` (limit ${q.wordLimit})` : ""}` : ""}
                        </p>
                        {a?.text ? <p className="mt-1 whitespace-pre-wrap rounded-xl bg-surface-2 p-3 text-[15px]">{a.text}</p> : !a?.photos?.length && <p className="mt-1 text-sm text-ink-soft">Left blank.</p>}
                        {!!a?.photos?.length && (
                          <div className="mt-2 flex flex-wrap gap-3">
                            {a.photos.map((id, n) => (
                              <AnswerPhoto key={id} id={id} label={`Photo ${n + 1} for question ${i + 1}`} />
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-ink-soft">Your marking points</p>
                        <p className="mt-1 whitespace-pre-wrap rounded-xl bg-accent-bg p-3 text-sm">{k?.points || "None written for this question."}</p>
                      </div>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-[8rem_1fr]">
                      <Field label={`Marks (out of ${p.marks})`}>
                        <input
                          className={inputClass}
                          inputMode="decimal"
                          disabled={!editable}
                          value={mine?.marks ?? ""}
                          aria-label={`Marks for question ${i + 1}${p.text ? ` ${p.text.slice(0, 3)}` : ""}`}
                          onChange={(e) => {
                            const v = e.target.value.trim();
                            const n = Number(v);
                            setPer(p.id, { marks: v === "" || Number.isNaN(n) ? undefined : Math.max(0, Math.min(p.marks, n)) });
                          }}
                        />
                      </Field>
                      <Field label="Short comment (optional)">
                        <input className={inputClass} disabled={!editable} value={mine?.comment ?? ""} maxLength={LIMITS.comment} onChange={(e) => setPer(p.id, { comment: e.target.value })} aria-label={`Comment for question ${i + 1}`} />
                      </Field>
                    </div>
                  </div>
                );
              })}
            </Card>
          );
        })}

        <Card>
          <h2 className="font-extrabold">Overall</h2>
          <div className="mt-2 grid gap-2">
            <Field label="Overall comment">
              <textarea className={`${inputClass} min-h-20 py-2`} disabled={!editable} value={m.overall ?? ""} maxLength={LIMITS.comment} onChange={(e) => change({ ...m, overall: e.target.value })} />
            </Field>
            <Field label="One thing to improve">
              <input className={inputClass} disabled={!editable} value={m.improve ?? ""} maxLength={LIMITS.comment} onChange={(e) => change({ ...m, improve: e.target.value })} />
            </Field>
          </div>
          <p className="mt-3 text-lg font-extrabold">
            Total: {score.marks} / {score.max} ({score.percent}%)
          </p>
          <p className="min-h-5 text-sm text-ink-soft" role="status" aria-live="polite">
            {!editable ? "Returned. She can see the marks, your comments and the model answers." : state === "saving" ? "Saving…" : state === "saved" ? "Marks saved. She can't see them until you return the test." : left ? `${left} written ${left === 1 ? "answer still needs" : "answers still need"} marks.` : "Every answer has marks."}
          </p>
          {error && (
            <p className="mt-1 text-sm font-bold text-warn" role="alert">
              {error}
            </p>
          )}
          {editable &&
            (confirm ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold">Send it back? Marks can&apos;t be changed afterwards.</span>
                <Button onClick={() => void send()} disabled={state === "returning"}>
                  {state === "returning" ? "Sending…" : "Yes, return it"}
                </Button>
                <Button variant="soft" onClick={() => setConfirm(false)}>
                  Not yet
                </Button>
              </div>
            ) : (
              <Button size="lg" className="mt-2" onClick={() => setConfirm(true)} disabled={left > 0}>
                Return to her
              </Button>
            ))}
        </Card>
      </div>
    </main>
  );
}

function CheckScreen() {
  const id = useSearchParams().get("id") ?? "";
  const t = useTests().find((x) => x.id === id);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    void refreshTests().then(() => setChecked(true));
  }, [id]);
  if (!t) return checked ? <EmptyState title="That test isn't here." action={<Link href="/guardian/tests" className="font-bold text-primary underline">Back to tests</Link>} /> : <p className="p-6 text-center text-sm font-bold text-ink-soft">Opening…</p>;
  if (t.status !== "submitted" && t.status !== "returned") {
    return <EmptyState title={t.status === "in_progress" ? "She is doing this test now." : "She hasn't started this test yet."} hint="It will appear under “To check” once she hands it in." action={<Link href="/guardian/tests" className="font-bold text-primary underline">Back to tests</Link>} />;
  }
  // Remount when the test changes state so the form always starts from what the server has.
  return <Check key={`${t.id}:${t.status}`} t={t} />;
}

const Screen = whenReady(CheckScreen);

export default function CheckTestPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}
