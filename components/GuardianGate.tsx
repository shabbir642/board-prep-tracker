"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { initStore, useReady } from "@/lib/store";
import { onSynced, startSync, useLink } from "@/lib/sync";
import { refreshTests } from "@/lib/testsClient";

/** Only a device linked as Guardian gets past this. Everything it shows is read-only. */
export function GuardianGate({ children }: { children: React.ReactNode }) {
  const ready = useReady();
  const link = useLink();
  const router = useRouter();
  const ok = ready && link?.role === "guardian";

  useEffect(() => {
    void initStore();
  }, []);
  useEffect(() => {
    if (ready && link?.role !== "guardian") router.replace("/");
  }, [ready, link?.role, router]);
  useEffect(() => {
    if (!ok) return;
    const off = onSynced(() => void refreshTests());
    startSync();
    void refreshTests();
    return () => void off();
  }, [ok]);

  return (
    <>
      {!ok && (
        <div className="grid min-h-dvh place-items-center text-ink-soft" role="status" aria-live="polite">
          <p className="text-sm font-bold">Opening the dashboard…</p>
        </div>
      )}
      <div hidden={!ok}>{children}</div>
    </>
  );
}
