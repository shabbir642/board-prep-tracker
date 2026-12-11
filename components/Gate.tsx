"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { replan } from "@/lib/actions";
import { applyTheme, useSettings } from "@/lib/settings";
import { initStore, useReady } from "@/lib/store";
import { onDayChange } from "@/lib/useToday";

/** Loads her data, sends a first-time visitor to onboarding, and keeps the plan current. */
export function Gate({ children }: { children: React.ReactNode }) {
  const ready = useReady();
  const s = useSettings();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    void initStore();
  }, []);

  useEffect(() => {
    if (ready && !s.onboarded && pathname !== "/onboarding") router.replace("/onboarding");
  }, [ready, s.onboarded, pathname, router]);

  useEffect(() => {
    if (!ready || !s.onboarded) return;
    replan();
    return onDayChange(() => replan());
  }, [ready, s.onboarded]);

  useEffect(() => {
    if (ready) applyTheme(s.theme);
  }, [ready, s.theme]);

  const show = ready && s.onboarded;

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
