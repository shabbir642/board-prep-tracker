"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { replan } from "@/lib/actions";
import { applyTheme, useSettings } from "@/lib/settings";
import { initStore, useReady } from "@/lib/store";
import { onPulled, onSynced, startSync, useLink } from "@/lib/sync";
import { refreshTests } from "@/lib/testsClient";
import { onDayChange } from "@/lib/useToday";

/** Loads her data, sends a first-time visitor to onboarding, and keeps the plan current. */
export function Gate({ children }: { children: React.ReactNode }) {
  const ready = useReady();
  const s = useSettings();
  const router = useRouter();
  const pathname = usePathname();
  const link = useLink();
  const guardian = link?.role === "guardian";

  useEffect(() => {
    void initStore();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (guardian) router.replace("/guardian");
    else if (!s.onboarded && pathname !== "/onboarding") router.replace("/onboarding");
  }, [ready, guardian, s.onboarded, pathname, router]);

  useEffect(() => {
    if (!ready) return;
    const off = onSynced(() => void refreshTests());
    startSync();
    return () => void off();
  }, [ready]);

  useEffect(() => {
    if (!ready || !s.onboarded || guardian) return;
    replan();
    const offDay = onDayChange(() => replan());
    // Work done on her other device changes what's left to plan here.
    const offPull = onPulled((tables) => {
      if (tables.has("tasks") || tables.has("chapters") || tables.has("settings") || tables.has("papers")) replan();
    });
    return () => {
      offDay();
      offPull();
    };
  }, [ready, s.onboarded, guardian]);

  useEffect(() => {
    if (ready) applyTheme(s.theme);
  }, [ready, s.theme]);

  const show = ready && s.onboarded && !guardian;

  // Links such as /settings#dates land before her data is on screen, so scroll once it is.
  useEffect(() => {
    if (!show || !window.location.hash) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [show, pathname]);

  // The page is always rendered (hidden until her data is loaded) so routes prerender fully and
  // navigation between them stays instant.
  return (
    <>
      {!show && (
        <div className="grid min-h-dvh place-items-center text-ink-soft" role="status" aria-live="polite">
          <p className="text-sm font-bold">Opening your desk…</p>
        </div>
      )}
      <div hidden={!show}>{children}</div>
    </>
  );
}
