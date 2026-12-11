// Timers that survive the screen sleeping or the app being backgrounded.
// Remaining time is always computed from stored timestamps, never from a running counter.

export interface TimerState {
  startedAt: number;
  /** Optional reading time before the writing time starts. */
  readingMs: number;
  durationMs: number;
  pausedAt?: number;
  pausedTotal: number;
  stoppedAt?: number;
}

export type TimerPhase = "reading" | "running" | "paused" | "done" | "stopped";

export function startTimer(now: number, durationMs: number, readingMs = 0): TimerState {
  return { startedAt: now, readingMs, durationMs, pausedTotal: 0 };
}

/** Time actually spent (excluding pauses), in ms. */
export function elapsedMs(t: TimerState, now: number): number {
  const end = t.stoppedAt ?? t.pausedAt ?? now;
  return Math.max(0, end - t.startedAt - t.pausedTotal);
}

export interface TimerView {
  phase: TimerPhase;
  /** Ms left in the current part (reading or writing). */
  remainingMs: number;
  /** Ms of writing time used so far. */
  usedMs: number;
  /** 0–1 through the writing time. */
  fraction: number;
}

export function viewTimer(t: TimerState, now: number): TimerView {
  const total = t.readingMs + t.durationMs;
  const el = Math.min(elapsedMs(t, now), total);
  const usedMs = Math.max(0, el - t.readingMs);
  const fraction = t.durationMs ? usedMs / t.durationMs : 1;
  if (t.stoppedAt !== undefined) return { phase: "stopped", remainingMs: Math.max(0, total - el), usedMs, fraction };
  if (el >= total) return { phase: "done", remainingMs: 0, usedMs: t.durationMs, fraction: 1 };
  if (t.pausedAt !== undefined) return { phase: "paused", remainingMs: el < t.readingMs ? t.readingMs - el : total - el, usedMs, fraction };
  if (el < t.readingMs) return { phase: "reading", remainingMs: t.readingMs - el, usedMs: 0, fraction: 0 };
  return { phase: "running", remainingMs: total - el, usedMs, fraction };
}

export function pauseTimer(t: TimerState, now: number): TimerState {
  if (t.pausedAt !== undefined || t.stoppedAt !== undefined) return t;
  return { ...t, pausedAt: now };
}

export function resumeTimer(t: TimerState, now: number): TimerState {
  if (t.pausedAt === undefined || t.stoppedAt !== undefined) return t;
  return { ...t, pausedAt: undefined, pausedTotal: t.pausedTotal + (now - t.pausedAt) };
}

export function stopTimer(t: TimerState, now: number): TimerState {
  if (t.stoppedAt !== undefined) return t;
  const base = t.pausedAt !== undefined ? resumeTimer({ ...t }, t.pausedAt) : t;
  const total = t.readingMs + t.durationMs;
  // Never record more than the allowed time, even if she stops it late.
  const cap = base.startedAt + base.pausedTotal + total;
  return { ...base, pausedAt: undefined, stoppedAt: Math.min(t.pausedAt ?? now, cap) };
}

/** "2:59:41" or "24:05" */
export function clock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

export const MIN = 60_000;
