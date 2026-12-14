"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LineChart } from "@/components/charts";
import { whenReady } from "@/components/ready";
import { Button, Card, PageTitle, inputClass } from "@/components/ui";
import { CHAPTERS, shortTitle } from "@/data/chapters";
import { SUBJECTS, subjectById } from "@/data/subjects";
import { formatDay, formatShort, istDay } from "@/lib/dates";
import { useBank } from "@/lib/bank";
import { ApiError } from "@/lib/sync";
import { filterBank, finalScore, totalMarks, type TestView } from "@/lib/testModel";
import { deleteTestRemote, refreshTests, useTests } from "@/lib/testsClient";

function Row({ t, children }: { t: TestView; children: React.ReactNode }) {
  const sub = subjectById(t.spec.subject);
  return (
    <li className="flex flex-wrap items-center gap-2 py-2.5">
      <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: sub.color }} />
      <span className="min-w-0 flex-1 basis-48">
        <span className="block truncate font-bold">{t.spec.title || "Untitled test"}</span>
        <span className="block text-sm text-ink-soft">
          {sub.name} · {t.spec.questions.length} {t.spec.questions.length === 1 ? "question" : "questions"} · {totalMarks(t.spec)} marks · {t.spec.minutes} min
        </span>
      </span>
      <span className="flex flex-wrap items-center gap-1">{children}</span>
    </li>
  );
}

const linkBtn = "inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-bold";

function GuardianTests() {
  const tests = useTests();
  const bank = useBank(tests);
  const router = useRouter();
  const [quickSubject, setQuickSubject] = useState(SUBJECTS[0].id);
  const [quickChapter, setQuickChapter] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void refreshTests();
  }, []);

  const real = tests.filter((t) => !t.isTemplate);
  const toCheck = real.filter((t) => t.status === "submitted");
  const out = real.filter((t) => t.status === "assigned" || t.status === "in_progress");
  const drafts = real.filter((t) => t.status === "draft");
  const returned = real.filter((t) => t.status === "returned").sort((a, b) => (b.returnedAt ?? 0) - (a.returnedAt ?? 0));
  const templates = tests.filter((t) => t.isTemplate);
  const withTime = [...toCheck, ...returned].filter((t) => t.timeUsedSec !== undefined);
  const avgUsed = withTime.length ? Math.round((withTime.reduce((n, t) => n + (t.timeUsedSec ?? 0) / (t.spec.minutes * 60), 0) / withTime.length) * 100) : null;

  const remove = async (id: string) => {
    setError("");
    try {
      await deleteTestRemote(id);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That couldn't be removed. Try again.");
    }
    setConfirm(null);
  };
  const Delete = ({ id }: { id: string }) =>
    confirm === id ? (
      <>
        <Button variant="accent" size="sm" onClick={() => void remove(id)}>
          Delete
        </Button>
        <Button variant="ghost" size="sm" onClick={() => setConfirm(null)}>
          Keep
        </Button>
      </>
    ) : (
      <Button variant="ghost" size="sm" onClick={() => setConfirm(id)}>
        Delete…
      </Button>
    );

  const quickCount = quickChapter ? filterBank(bank, quickSubject, quickChapter).length : 0;

  return (
    <main className="mx-auto w-full max-w-4xl px-3 py-4 sm:px-5">
      <PageTitle
        title="Tests"
        sub="Set a short test, she attempts it on her tablet, you check it and send it back."
        right={
          <Link href="/guardian/tests/edit" className={`${linkBtn} bg-primary text-primary-ink`}>
            New test
          </Link>
        }
      />
      {error && (
        <p className="mb-2 text-sm font-bold text-warn" role="alert">
          {error}
        </p>
      )}
      <div className="space-y-3">
        {toCheck.length > 0 && (
          <Card className="border-accent">
            <h2 className="font-extrabold">To check ({toCheck.length})</h2>
            <ul className="divide-y divide-line">
              {toCheck.map((t) => (
                <Row key={t.id} t={t}>
                  <span className="text-sm text-ink-soft">
                    Handed in {t.submittedAt ? formatShort(istDay(t.submittedAt)) : ""}
                    {t.autoSubmitted ? " · time ran out" : ""}
                  </span>
                  <Link href={`/guardian/tests/check?id=${t.id}`} className={`${linkBtn} bg-primary text-primary-ink`}>
                    Check
                  </Link>
                </Row>
              ))}
            </ul>
          </Card>
        )}

        <Card>
          <h2 className="font-extrabold">Quick test on one chapter</h2>
          <p className="text-sm text-ink-soft">Pre-fills up to five past-paper questions from the bank (★ repeated ones first) for you to edit. Nothing is generated.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
            <select
              className={inputClass}
              value={quickSubject}
              aria-label="Subject"
              onChange={(e) => {
                setQuickSubject(e.target.value as typeof quickSubject);
                setQuickChapter("");
              }}
            >
              {SUBJECTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select className={inputClass} value={quickChapter} onChange={(e) => setQuickChapter(e.target.value)} aria-label="Chapter">
              <option value="">Choose a chapter</option>
              {CHAPTERS.filter((c) => c.subject === quickSubject && c.inSyllabus !== false).map((c) => (
                <option key={c.id} value={c.id}>
                  {shortTitle(c)} ({filterBank(bank, quickSubject, c.id).length})
                </option>
              ))}
            </select>
            <Button disabled={!quickChapter} onClick={() => router.push(`/guardian/tests/edit?quick=${quickChapter}`)}>
              Make it
            </Button>
          </div>
          {quickChapter && quickCount === 0 && <p className="mt-1 text-sm text-ink-soft">The bank has no questions for this chapter yet, so the test will start empty for you to fill in.</p>}
        </Card>

        {out.length > 0 && (
          <Card>
            <h2 className="font-extrabold">With her now</h2>
            <ul className="divide-y divide-line">
              {out.map((t) => (
                <Row key={t.id} t={t}>
                  <span className="text-sm text-ink-soft">{t.status === "in_progress" ? "She has started it" : `Due ${formatDay(t.spec.due)}`}</span>
                  {t.status === "assigned" && (
                    <>
                      <Link href={`/guardian/tests/edit?id=${t.id}`} className={`${linkBtn} text-primary`}>
                        Edit
                      </Link>
                      <Delete id={t.id} />
                    </>
                  )}
                </Row>
              ))}
            </ul>
          </Card>
        )}

        {drafts.length > 0 && (
          <Card>
            <h2 className="font-extrabold">Drafts</h2>
            <p className="text-sm text-ink-soft">Only you can see these.</p>
            <ul className="divide-y divide-line">
              {drafts.map((t) => (
                <Row key={t.id} t={t}>
                  <Link href={`/guardian/tests/edit?id=${t.id}`} className={`${linkBtn} text-primary`}>
                    Edit
                  </Link>
                  <Delete id={t.id} />
                </Row>
              ))}
            </ul>
          </Card>
        )}

        {templates.length > 0 && (
          <Card>
            <h2 className="font-extrabold">Templates</h2>
            <ul className="divide-y divide-line">
              {templates.map((t) => (
                <Row key={t.id} t={t}>
                  <Link href={`/guardian/tests/edit?from=${t.id}`} className={`${linkBtn} bg-surface-2`}>
                    Use
                  </Link>
                  <Link href={`/guardian/tests/edit?id=${t.id}`} className={`${linkBtn} text-primary`}>
                    Edit
                  </Link>
                  <Delete id={t.id} />
                </Row>
              ))}
            </ul>
          </Card>
        )}

        <Card>
          <h2 className="font-extrabold">Scores so far</h2>
          {returned.length ? (
            <>
              {SUBJECTS.filter((s) => returned.some((t) => t.spec.subject === s.id)).map((s) => {
                const mine = returned.filter((t) => t.spec.subject === s.id).sort((a, b) => (a.submittedAt ?? 0) - (b.submittedAt ?? 0));
                return (
                  <div key={s.id} className="mt-2">
                    <p className="text-sm font-bold">{s.name}</p>
                    <LineChart points={mine.map((t) => ({ label: formatShort(istDay(t.submittedAt ?? 0)), value: finalScore(t).percent }))} color={s.color} height={110} unit="%" ariaLabel={`${s.name} test scores`} />
                  </div>
                );
              })}
              {avgUsed !== null && <p className="mt-2 text-sm">On average she uses about <b>{avgUsed}%</b> of the time allowed.</p>}
              <ul className="mt-2 divide-y divide-line">
                {returned.map((t) => (
                  <Row key={t.id} t={t}>
                    <span className="text-sm font-extrabold">
                      {finalScore(t).marks}/{finalScore(t).max} ({finalScore(t).percent}%)
                    </span>
                    <Link href={`/guardian/tests/check?id=${t.id}`} className={`${linkBtn} text-primary`}>
                      View
                    </Link>
                    <Link href={`/guardian/tests/edit?from=${t.id}`} className={`${linkBtn} text-primary`}>
                      Duplicate
                    </Link>
                  </Row>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-sm text-ink-soft">{real.length ? "Checked tests and her score trend will show here." : "No tests yet. Start with a quick test on one chapter, or build one from scratch."}</p>
          )}
        </Card>
      </div>
    </main>
  );
}

export default whenReady(GuardianTests);
