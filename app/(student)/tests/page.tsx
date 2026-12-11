"use client";

import Link from "next/link";
import { useEffect } from "react";
import { LineChart } from "@/components/charts";
import { whenReady } from "@/components/ready";
import { Card, EmptyState, PageTitle } from "@/components/ui";
import { SUBJECTS, subjectById } from "@/data/subjects";
import { formatDay, formatShort } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { useLink } from "@/lib/sync";
import { finalScore, totalMarks, type TestView } from "@/lib/testModel";
import { refreshTests, useTests } from "@/lib/testsClient";
import { useToday } from "@/lib/useToday";

const day = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(ms));

function Row({ t, today }: { t: TestView; today: string }) {
  const sub = subjectById(t.spec.subject);
  const overdue = t.status === "assigned" && t.spec.due < today;
  const state =
    t.status === "assigned"
      ? `Due ${formatDay(t.spec.due)}${overdue ? " · a little late, still fine to do" : ""}`
      : t.status === "in_progress"
        ? "Started. Tap to carry on"
        : t.status === "submitted"
          ? `Handed in · waiting to be checked${t.mcq && t.mcq.max ? ` · multiple choice ${t.mcq.score}/${t.mcq.max}` : ""}`
          : `Checked · ${finalScore(t).marks}/${finalScore(t).max} (${finalScore(t).percent}%)`;
  return (
    <li>
      <Link href={`/tests/attempt?id=${t.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3">
        <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: sub.color }} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-bold">{t.spec.title}</span>
          <span className="block text-sm text-ink-soft">
            {sub.name} · {t.spec.minutes} min · {totalMarks(t.spec)} marks
          </span>
          <span className="block text-sm">{state}</span>
        </span>
        <span className="shrink-0 font-bold text-primary">{t.status === "assigned" ? "Open" : t.status === "in_progress" ? "Continue" : "View"}</span>
      </Link>
    </li>
  );
}

function TestsPage() {
  const s = useSettings();
  const tests = useTests();
  const link = useLink();
  const today = useToday();
  useEffect(() => {
    void refreshTests();
  }, []);

  const open = tests.filter((t) => t.status === "assigned" || t.status === "in_progress").sort((a, b) => (a.spec.due < b.spec.due ? -1 : 1));
  const waiting = tests.filter((t) => t.status === "submitted");
  const done = tests.filter((t) => t.status === "returned").sort((a, b) => (b.returnedAt ?? 0) - (a.returnedAt ?? 0));
  const finished = [...waiting, ...done].filter((t) => t.timeUsedSec);
  const avgUsed = finished.length ? Math.round(finished.reduce((n, t) => n + (t.timeUsedSec ?? 0) / (t.spec.minutes * 60), 0) / finished.length * 100) : null;

  return (
    <>
      <PageTitle title="Tests" sub={`Short tests from ${s.brotherName}. Do them when you're ready; he checks them and sends them back.`} />
      {!tests.length ? (
        <EmptyState
          title="No tests yet."
          hint={link ? `When ${s.brotherName} sets one it appears here and on Today. Nothing to do for now.` : `Tests come from ${s.brotherName}. Connect this tablet in Settings, under Devices and sharing, and they will appear here.`}
          action={
            link ? undefined : (
              <Link href="/settings#devices" className="flex min-h-12 items-center rounded-xl bg-primary px-4 font-bold text-primary-ink">
                Open Settings
              </Link>
            )
          }
        />
      ) : (
        <div className="grid gap-3 wide:grid-cols-[3fr_2fr] wide:items-start">
          <div className="min-w-0 space-y-4">
            {open.length > 0 && (
              <section>
                <h2 className="mb-2 font-extrabold">To do</h2>
                <ul className="space-y-2">
                  {open.map((t) => (
                    <Row key={t.id} t={t} today={today} />
                  ))}
                </ul>
              </section>
            )}
            {waiting.length > 0 && (
              <section>
                <h2 className="mb-2 font-extrabold">Waiting for {s.brotherName} to check</h2>
                <ul className="space-y-2">
                  {waiting.map((t) => (
                    <Row key={t.id} t={t} today={today} />
                  ))}
                </ul>
              </section>
            )}
            {done.length > 0 && (
              <section>
                <h2 className="mb-2 font-extrabold">Checked</h2>
                <ul className="space-y-2">
                  {done.map((t) => (
                    <Row key={t.id} t={t} today={today} />
                  ))}
                </ul>
              </section>
            )}
            {!open.length && <p className="text-sm text-ink-soft">Nothing waiting for you right now.</p>}
          </div>
          <Card>
            <h2 className="font-extrabold">How your tests are going</h2>
            {done.length ? (
              <>
                {SUBJECTS.filter((sub) => done.some((t) => t.spec.subject === sub.id)).map((sub) => {
                  const mine = done.filter((t) => t.spec.subject === sub.id).sort((a, b) => (a.returnedAt ?? 0) - (b.returnedAt ?? 0));
                  return (
                    <div key={sub.id} className="mt-2">
                      <p className="text-sm font-bold">{sub.name}</p>
                      <LineChart points={mine.map((t) => ({ label: formatShort(day(t.submittedAt ?? t.returnedAt ?? 0)), value: finalScore(t).percent }))} color={sub.color} height={110} unit="%" ariaLabel={`${sub.name} test scores`} />
                    </div>
                  );
                })}
              </>
            ) : (
              <p className="mt-1 text-sm text-ink-soft">Your scores show here once a test has been checked.</p>
            )}
            {avgUsed !== null && <p className="mt-2 text-sm">On average you use about <b>{avgUsed}%</b> of the time allowed.</p>}
          </Card>
        </div>
      )}
    </>
  );
}

export default whenReady(TestsPage);
