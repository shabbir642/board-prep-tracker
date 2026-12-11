"use client";

import Link from "next/link";
import { subjectById } from "@/data/subjects";
import { addDays, formatDay, istDay } from "@/lib/dates";
import { useSettings } from "@/lib/settings";
import { useTests } from "@/lib/testsClient";
import { useToday } from "@/lib/useToday";

/** "Test from Bhai · Political Science · due Sat", plus a card when one comes back checked. */
export function TestCards() {
  const s = useSettings();
  const tests = useTests();
  const today = useToday();
  const open = tests.filter((t) => t.status === "assigned" || t.status === "in_progress").slice(0, 3);
  const fresh = tests.filter((t) => t.status === "returned" && t.returnedAt && istDay(t.returnedAt) >= addDays(today, -2)).slice(0, 2);
  if (!open.length && !fresh.length) return null;
  return (
    <div className="space-y-2">
      {open.map((t) => (
        <Link key={t.id} href={`/tests/attempt?id=${t.id}`} className="flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface p-3">
          <span className="h-10 w-1.5 shrink-0 rounded-full" style={{ background: subjectById(t.spec.subject).color }} />
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold text-ink-soft">
              Test from {s.brotherName} · {subjectById(t.spec.subject).name} · due {formatDay(t.spec.due)}
            </span>
            <span className="block truncate font-bold">{t.spec.title}</span>
            <span className="block text-sm text-ink-soft">{t.status === "in_progress" ? "Started. Tap to carry on." : `${t.spec.minutes} minutes, when you're ready.`}</span>
          </span>
          <span className="shrink-0 font-bold text-primary">{t.status === "in_progress" ? "Continue" : "Open"}</span>
        </Link>
      ))}
      {fresh.map((t) => (
        <Link key={t.id} href={`/tests/attempt?id=${t.id}`} className="flex min-h-14 items-center gap-3 rounded-2xl border border-line bg-accent-bg p-3">
          <span className="min-w-0 flex-1">
            <span className="block text-xs font-bold text-ink-soft">{s.brotherName} has checked your test</span>
            <span className="block truncate font-bold">{t.spec.title}</span>
          </span>
          <span className="shrink-0 font-bold text-primary">See marks</span>
        </Link>
      ))}
    </div>
  );
}
