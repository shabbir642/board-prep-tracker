"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { whenReady } from "@/components/ready";
import { Button, Card, Field, PageTitle, inputClass } from "@/components/ui";
import { CHAPTERS, chapterById, shortTitle } from "@/data/chapters";
import { SUBJECTS, type SubjectId } from "@/data/subjects";
import { useBank } from "@/lib/bank";
import { addDays } from "@/lib/dates";
import { localGet, localSet } from "@/lib/store";
import { ApiError } from "@/lib/sync";
import { LIMITS, filterBank, fromBank, quickQuestions, slots, suggestMinutes, totalMarks, type AnswerKey, type BankQuestion, type QuestionType, type TestQuestion, type TestSpec } from "@/lib/testModel";
import { cachedTests, newId, refreshTests, saveTestRemote, useTests } from "@/lib/testsClient";
import { useToday } from "@/lib/useToday";

interface Draft {
  id: string;
  spec: TestSpec;
  key: AnswerKey;
  isTemplate: boolean;
  /** True once this test exists on the server as assigned. */
  assigned: boolean;
}

const qid = () => `q${newId().slice(0, 8)}`;
const TYPE_LABEL: Record<QuestionType, string> = { mcq: "Multiple choice", short: "Short answer", long: "Long answer", source: "Source / case-based" };

function blank(type: QuestionType): TestQuestion {
  if (type === "mcq") return { id: qid(), type, text: "", marks: 1, options: ["", "", "", ""] };
  if (type === "source") return { id: qid(), type, text: "", marks: 0, passage: "", parts: [{ id: qid(), text: "", marks: 1 }] };
  return { id: qid(), type, text: "", marks: type === "long" ? 8 : 3 };
}

/** A copy with fresh ids, so a duplicate never shares question ids (or answers) with the original. */
function copyOf(spec: TestSpec, key: AnswerKey): { spec: TestSpec; key: AnswerKey } {
  const nk: AnswerKey = {};
  const move = (from: string, to: string) => {
    if (key[from]) nk[to] = key[from];
  };
  const questions = spec.questions.map((q) => {
    const id = qid();
    move(q.id, id);
    const parts = q.parts?.map((p) => {
      const pid = qid();
      move(p.id, pid);
      return { ...p, id: pid };
    });
    return { ...q, id, parts };
  });
  return { spec: { ...spec, questions }, key: nk };
}

function initial(params: URLSearchParams, today: string, bank: BankQuestion[]): Draft {
  const id = params.get("id");
  const from = params.get("from");
  const quick = params.get("quick");
  const tests = cachedTests();
  if (id) {
    const t = tests.find((x) => x.id === id);
    const saved = localGet<Draft | null>(`testdraft:${id}`, null);
    if (saved) return saved;
    if (t) return { id, spec: t.spec, key: t.key ?? {}, isTemplate: t.isTemplate, assigned: t.status === "assigned" };
  }
  const base: Draft = { id: newId(), spec: { title: "", subject: "history", chapterIds: [], minutes: 20, due: addDays(today, 3), questions: [] }, key: {}, isTemplate: false, assigned: false };
  if (from) {
    const t = tests.find((x) => x.id === from);
    if (t) {
      const c = copyOf(t.spec, t.key ?? {});
      return { ...base, spec: { ...c.spec, title: t.isTemplate ? t.spec.title : `${t.spec.title} (copy)`, due: addDays(today, 3) }, key: c.key };
    }
  }
  if (quick) {
    const c = chapterById(quick);
    if (c) {
      // "Quick test on Chapter X": up to five bank questions from that chapter, for him to edit.
      const questions = quickQuestions(bank, c.subject, c.id, qid);
      return { ...base, spec: { ...base.spec, title: `Quick test: ${shortTitle(c)}`, subject: c.subject, chapterIds: [c.id], questions, minutes: questions.length ? suggestMinutes({ questions }) : base.spec.minutes } };
    }
  }
  return base;
}

function EditorWithBank() {
  const bank = useBank(useTests());
  return <Editor bank={bank} />;
}

function Editor({ bank }: { bank: BankQuestion[] }) {
  const params = useSearchParams();
  const today = useToday();
  const router = useRouter();
  const [d, setD] = useState<Draft>(() => initial(params, today, bank));
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [bankChapter, setBankChapter] = useState("");
  const [bankOpen, setBankOpen] = useState(false);

  const { spec, key } = d;
  const set = (next: Partial<Draft>) =>
    setD((cur) => {
      const merged = { ...cur, ...next };
      localSet(`testdraft:${merged.id}`, merged); // survives a reload on a phone
      return merged;
    });
  const setSpec = (patch: Partial<TestSpec>) => set({ spec: { ...spec, ...patch } });
  const setQ = (id: string, patch: Partial<TestQuestion>) => setSpec({ questions: spec.questions.map((q) => (q.id === id ? { ...q, ...patch } : q)) });
  const setKey = (id: string, patch: AnswerKey[string]) => set({ key: { ...key, [id]: { ...key[id], ...patch } } });

  const move = (i: number, by: number) => {
    const qs = [...spec.questions];
    const j = i + by;
    if (j < 0 || j >= qs.length) return;
    [qs[i], qs[j]] = [qs[j], qs[i]];
    setSpec({ questions: qs });
  };

  const save = async (mode: "draft" | "assign" | "template") => {
    setBusy(mode);
    setError("");
    try {
      await saveTestRemote({ id: d.id, spec, key, assign: mode === "assign", isTemplate: mode === "template" });
      localSet(`testdraft:${d.id}`, undefined);
      void refreshTests();
      router.push("/guardian/tests");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That couldn't be saved. Check the internet and try again.");
    } finally {
      setBusy("");
    }
  };

  const chapters = CHAPTERS.filter((c) => c.subject === spec.subject && c.inSyllabus !== false);
  const used = new Set(spec.questions.map((q) => q.bankId));
  const fromBankList = filterBank(bank, spec.subject, bankChapter || undefined).filter((q) => !used.has(q.id));
  const full = spec.questions.length >= LIMITS.questions;

  return (
    <main className="mx-auto w-full max-w-3xl px-3 py-4 sm:px-5">
      <PageTitle title={d.isTemplate ? "Template" : d.assigned ? "Edit test" : "New test"} sub="She only sees the questions. Model answers stay hidden until you return the checked test." />
      <div className="space-y-3">
        <Card>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field label="Title">
                <input className={inputClass} value={spec.title} maxLength={LIMITS.title} onChange={(e) => setSpec({ title: e.target.value })} placeholder="e.g. Era of One-Party Dominance: quick check" />
              </Field>
            </div>
            <Field label="Subject">
              <select className={inputClass} value={spec.subject} onChange={(e) => setSpec({ subject: e.target.value as SubjectId, chapterIds: [] })}>
                {SUBJECTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Due date">
              <input type="date" className={inputClass} value={spec.due} min={today} onChange={(e) => setSpec({ due: e.target.value })} />
            </Field>
            <Field label="Time limit (minutes)" hint={spec.questions.length ? `About 2 minutes a mark would be ${suggestMinutes(spec)}.` : undefined}>
              <input
                className={inputClass}
                inputMode="numeric"
                value={spec.minutes || ""}
                onChange={(e) => setSpec({ minutes: Math.min(LIMITS.maxMinutes, Number(e.target.value.replace(/\D/g, "")) || 0) })}
                aria-label="Time limit in minutes"
              />
            </Field>
            <Field label="Note for her (optional)">
              <input className={inputClass} value={spec.note ?? ""} maxLength={LIMITS.note} onChange={(e) => setSpec({ note: e.target.value })} placeholder="e.g. Write on paper and add photos" />
            </Field>
          </div>
          <fieldset className="mt-3">
            <legend className="mb-1 text-sm font-bold">Chapters it covers</legend>
            <p className="mb-1 text-xs text-ink-soft">A low score gives these chapters an extra revision slot in her plan.</p>
            <div className="flex flex-wrap gap-1.5">
              {chapters.map((c) => {
                const on = spec.chapterIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setSpec({ chapterIds: on ? spec.chapterIds.filter((x) => x !== c.id) : [...spec.chapterIds, c.id] })}
                    className={`min-h-11 rounded-full border px-3 text-sm font-bold ${on ? "border-transparent bg-primary text-primary-ink" : "border-line bg-surface"}`}
                  >
                    {shortTitle(c)}
                  </button>
                );
              })}
            </div>
          </fieldset>
        </Card>

        {spec.questions.map((q, i) => (
          <Card key={q.id} as="article">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-extrabold">
                Question {i + 1} <span className="font-normal text-ink-soft">· {TYPE_LABEL[q.type]}</span>
              </h2>
              <span className="flex gap-1">
                <Button variant="ghost" size="sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move question ${i + 1} up`}>
                  ↑
                </Button>
                <Button variant="ghost" size="sm" onClick={() => move(i, 1)} disabled={i === spec.questions.length - 1} aria-label={`Move question ${i + 1} down`}>
                  ↓
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setSpec({ questions: spec.questions.filter((x) => x.id !== q.id) })}>
                  Remove
                </Button>
              </span>
            </div>

            {q.type === "source" && (
              <Field label="Passage or source">
                <textarea className={`${inputClass} min-h-28 py-2`} value={q.passage ?? ""} maxLength={LIMITS.passage} onChange={(e) => setQ(q.id, { passage: e.target.value })} placeholder="Paste the passage here" />
              </Field>
            )}
            <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_6rem]">
              <Field label={q.type === "source" ? "Instruction (optional)" : "Question"}>
                <textarea className={`${inputClass} min-h-20 py-2`} value={q.text} maxLength={LIMITS.text} onChange={(e) => setQ(q.id, { text: e.target.value })} aria-label={`Question ${i + 1} text`} />
              </Field>
              {q.type !== "source" && (
                <Field label="Marks">
                  <input className={inputClass} inputMode="numeric" value={q.marks || ""} onChange={(e) => setQ(q.id, { marks: Math.min(LIMITS.maxMarks, Number(e.target.value.replace(/\D/g, "")) || 0) })} aria-label={`Question ${i + 1} marks`} />
                </Field>
              )}
            </div>

            {q.type === "mcq" && (
              <fieldset className="mt-2">
                <legend className="mb-1 text-sm font-bold">Options (tick the correct one)</legend>
                <div className="space-y-2">
                  {(q.options ?? []).map((o, j) => (
                    <div key={j} className="flex items-center gap-2">
                      <label className="grid size-12 shrink-0 cursor-pointer place-items-center rounded-xl border border-line">
                        <input type="radio" name={`correct-${q.id}`} className="size-5 accent-[var(--primary)]" checked={key[q.id]?.correct === j} onChange={() => setKey(q.id, { correct: j })} aria-label={`Option ${"ABCD"[j]} is correct`} />
                      </label>
                      <input
                        className={inputClass}
                        value={o}
                        maxLength={LIMITS.option}
                        placeholder={`Option ${"ABCD"[j]}`}
                        aria-label={`Question ${i + 1} option ${"ABCD"[j]}`}
                        onChange={(e) => setQ(q.id, { options: (q.options ?? []).map((x, k) => (k === j ? e.target.value : x)) })}
                      />
                    </div>
                  ))}
                </div>
              </fieldset>
            )}

            {(q.type === "short" || q.type === "long") && (
              <div className="mt-2 grid gap-2 sm:grid-cols-[10rem_1fr]">
                <Field label="Word limit (optional)">
                  <input className={inputClass} inputMode="numeric" value={q.wordLimit ?? ""} onChange={(e) => setQ(q.id, { wordLimit: Number(e.target.value.replace(/\D/g, "")) || undefined })} />
                </Field>
                <Field label="Marking points / model answer (hidden from her)">
                  <textarea className={`${inputClass} min-h-20 py-2`} value={key[q.id]?.points ?? ""} maxLength={LIMITS.points} onChange={(e) => setKey(q.id, { points: e.target.value })} />
                </Field>
              </div>
            )}

            {q.type === "source" && (
              <div className="mt-2 space-y-3">
                {(q.parts ?? []).map((p, j) => (
                  <div key={p.id} className="rounded-xl border border-line p-3">
                    <div className="grid gap-2 sm:grid-cols-[1fr_6rem]">
                      <Field label={`Sub-question (${"abcdefgh"[j]})`}>
                        <input className={inputClass} value={p.text} maxLength={LIMITS.text} onChange={(e) => setQ(q.id, { parts: q.parts!.map((x) => (x.id === p.id ? { ...x, text: e.target.value } : x)) })} />
                      </Field>
                      <Field label="Marks">
                        <input
                          className={inputClass}
                          inputMode="numeric"
                          value={p.marks || ""}
                          onChange={(e) => setQ(q.id, { parts: q.parts!.map((x) => (x.id === p.id ? { ...x, marks: Math.min(LIMITS.maxMarks, Number(e.target.value.replace(/\D/g, "")) || 0) } : x)) })}
                        />
                      </Field>
                    </div>
                    <div className="mt-2">
                      <Field label="Marking points (hidden from her)">
                        <textarea className={`${inputClass} min-h-16 py-2`} value={key[p.id]?.points ?? ""} maxLength={LIMITS.points} onChange={(e) => setKey(p.id, { points: e.target.value })} />
                      </Field>
                    </div>
                    {(q.parts ?? []).length > 1 && (
                      <Button variant="ghost" size="sm" onClick={() => setQ(q.id, { parts: q.parts!.filter((x) => x.id !== p.id) })}>
                        Remove sub-question
                      </Button>
                    )}
                  </div>
                ))}
                {(q.parts ?? []).length < 8 && (
                  <Button variant="soft" onClick={() => setQ(q.id, { parts: [...(q.parts ?? []), { id: qid(), text: "", marks: 1 }] })}>
                    Add a sub-question
                  </Button>
                )}
              </div>
            )}
          </Card>
        ))}

        <Card>
          <h2 className="font-extrabold">Add a question</h2>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(TYPE_LABEL) as QuestionType[]).map((type) => (
              <Button key={type} variant="soft" disabled={full} onClick={() => setSpec({ questions: [...spec.questions, blank(type)] })}>
                {TYPE_LABEL[type]}
              </Button>
            ))}
          </div>
          <div className="mt-3">
            <Button variant="soft" className="w-full" onClick={() => setBankOpen(!bankOpen)} aria-expanded={bankOpen}>
              {bankOpen ? "Close the question bank" : "Quick add from the question bank"}
            </Button>
            {bankOpen && (
              <div className="mt-2">
                <select className={inputClass} value={bankChapter} onChange={(e) => setBankChapter(e.target.value)} aria-label="Filter the bank by chapter">
                  <option value="">All {SUBJECTS.find((s) => s.id === spec.subject)?.name} chapters</option>
                  {chapters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {shortTitle(c)} ({filterBank(bank, spec.subject, c.id).length})
                    </option>
                  ))}
                </select>
                {fromBankList.length ? (
                  <ul className="mt-2 max-h-96 divide-y divide-line overflow-y-auto rounded-xl border border-line">
                    {fromBankList.slice(0, 60).map((b) => (
                      <li key={b.id} className="flex items-center gap-2 p-2">
                        <span className="min-w-0 flex-1 text-sm">
                          {b.repeated && <span title="Repeated across years" aria-label="Repeated across years">★ </span>}
                          {b.text}
                          <span className="block text-xs text-ink-soft">
                            {b.marks} marks{b.chapterId && chapterById(b.chapterId) ? ` · ${shortTitle(chapterById(b.chapterId)!)}` : ""}
                          </span>
                        </span>
                        <Button size="sm" variant="soft" disabled={full} onClick={() => setSpec({ questions: [...spec.questions, fromBank(b, qid())] })}>
                          Add
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-sm text-ink-soft">No bank questions here yet. Questions you write yourself are added to your bank for next time.</p>
                )}
              </div>
            )}
          </div>
        </Card>

        <Card>
          <p className="text-sm">
            <b>{slots(spec).length}</b> {slots(spec).length === 1 ? "question" : "questions"} · <b>{totalMarks(spec)}</b> marks · <b>{spec.minutes}</b> minutes
          </p>
          {error && (
            <p className="mt-2 text-sm font-bold text-warn" role="alert">
              {error}
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {!d.isTemplate && (
              <Button size="lg" onClick={() => void save("assign")} disabled={!!busy}>
                {busy === "assign" ? "Sending…" : d.assigned ? "Save changes" : "Send to her"}
              </Button>
            )}
            <Button variant="soft" size="lg" onClick={() => void save(d.isTemplate ? "template" : "draft")} disabled={!!busy}>
              {busy === "draft" || (busy === "template" && d.isTemplate) ? "Saving…" : d.isTemplate ? "Save template" : d.assigned ? "Take back to draft" : "Save draft"}
            </Button>
            {!d.isTemplate && !d.assigned && (
              <Button variant="ghost" size="lg" onClick={() => void save("template")} disabled={!!busy}>
                Save as template
              </Button>
            )}
            <Button
              variant="ghost"
              size="lg"
              onClick={() => {
                localSet(`testdraft:${d.id}`, undefined);
                router.push("/guardian/tests");
              }}
            >
              Cancel
            </Button>
          </div>
        </Card>
      </div>
    </main>
  );
}

const Screen = whenReady(EditorWithBank);

export default function EditTestPage() {
  return (
    <Suspense fallback={null}>
      <Screen />
    </Suspense>
  );
}
