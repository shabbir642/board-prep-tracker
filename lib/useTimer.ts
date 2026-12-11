"use client";

import { useEffect, useState } from "react";
import { localSet, useLocal } from "./store";
import { pauseTimer, resumeTimer, startTimer, stopTimer, viewTimer, type TimerState, type TimerView } from "./timer";

const NONE = null;

/** A persisted timer: reloads, tab switches and a sleeping screen don't lose a second. */
export function useTimer(key: string) {
  const state = useLocal<TimerState | null>(`timer:${key}`, NONE);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const live = state && state.stoppedAt === undefined && state.pausedAt === undefined;
    const id = live ? setInterval(tick, 500) : undefined;
    document.addEventListener("visibilitychange", tick);
    window.addEventListener("focus", tick);
    return () => {
      if (id) clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
      window.removeEventListener("focus", tick);
    };
  }, [state]);

  const view: TimerView | null = state ? viewTimer(state, now) : null;
  const save = (t: TimerState | null) => localSet(`timer:${key}`, t ?? undefined);
  return {
    state,
    view,
    start: (durationMs: number, readingMs = 0) => save(startTimer(Date.now(), durationMs, readingMs)),
    pause: () => state && save(pauseTimer(state, Date.now())),
    resume: () => state && save(resumeTimer(state, Date.now())),
    stop: () => state && save(stopTimer(state, Date.now())),
    clear: () => save(null),
  };
}

/** Keeps the screen on while something is being timed, where the browser supports it. */
export function useWakeLock(active: boolean): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!active || typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        lock = await navigator.wakeLock.request("screen");
        if (cancelled) void lock.release();
        else {
          setHeld(true);
          lock.addEventListener("release", () => setHeld(false));
        }
      } catch {
        setHeld(false); // battery saver or an unsupported browser: the timer still works
      }
    };
    void acquire();
    // The lock is dropped whenever the page is hidden, so take it again on return.
    document.addEventListener("visibilitychange", acquire);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", acquire);
      void lock?.release().catch(() => undefined);
      setHeld(false);
    };
  }, [active]);
  return held;
}
