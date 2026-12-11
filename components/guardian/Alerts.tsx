"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/ui";
import { formatShort } from "@/lib/dates";
import { dismissAlert, refreshReports, useReports } from "@/lib/reportsClient";
import { useSyncState } from "@/lib/sync";

const ACTION: Partial<Record<string, { href: string; label: string }>> = {
  test_waiting: { href: "/guardian/tests", label: "Open tests" },
};

/** Unread alerts at the top of his dashboard. At most one new one arrives a day. */
export function AlertCards() {
  const { alerts } = useReports();
  const { lastSyncedAt } = useSyncState();
  useEffect(() => {
    void refreshReports();
  }, [lastSyncedAt]);
  const unread = alerts.filter((a) => !a.seen).slice(0, 3);
  if (!unread.length) return null;
  return (
    <section aria-label="Alerts" className="space-y-2">
      {unread.map((a) => (
        <div key={a.day} className="flex flex-wrap items-center gap-3 rounded-2xl border border-accent bg-accent-bg p-3">
          <div className="min-w-0 flex-1 basis-56">
            <p className="font-extrabold">{a.title}</p>
            <p className="text-sm">{a.body}</p>
            <p className="text-xs text-ink-soft">{formatShort(a.day)}</p>
          </div>
          {ACTION[a.kind] && (
            <Link href={ACTION[a.kind]!.href} className="inline-flex min-h-11 items-center rounded-xl bg-primary px-3 text-sm font-bold text-primary-ink">
              {ACTION[a.kind]!.label}
            </Link>
          )}
          <Button variant="soft" size="sm" onClick={() => dismissAlert(a.day)}>
            Got it
          </Button>
        </div>
      ))}
    </section>
  );
}
