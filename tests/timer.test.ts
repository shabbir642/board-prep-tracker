import { describe, expect, it } from "vitest";
import { MIN, clock, elapsedMs, pauseTimer, resumeTimer, startTimer, stopTimer, viewTimer } from "@/lib/timer";

const T0 = 1_800_000_000_000;

describe("exam timer", () => {
  it("counts down from a stored start time, however long the screen slept", () => {
    const t = startTimer(T0, 180 * MIN);
    expect(viewTimer(t, T0 + 1000).remainingMs).toBe(180 * MIN - 1000);
    // No ticks for 2 hours (screen off): the remaining time is still right.
    const v = viewTimer(t, T0 + 120 * MIN);
    expect(v.phase).toBe("running");
    expect(v.remainingMs).toBe(60 * MIN);
    expect(v.fraction).toBeCloseTo(2 / 3);
  });

  it("runs 15 minutes of reading time first when asked", () => {
    const t = startTimer(T0, 180 * MIN, 15 * MIN);
    expect(viewTimer(t, T0 + 5 * MIN)).toMatchObject({ phase: "reading", remainingMs: 10 * MIN, usedMs: 0 });
    expect(viewTimer(t, T0 + 15 * MIN)).toMatchObject({ phase: "running", remainingMs: 180 * MIN });
    expect(viewTimer(t, T0 + 195 * MIN).phase).toBe("done");
  });

  it("finishes at time-up and never goes negative", () => {
    const t = startTimer(T0, 30 * MIN);
    const v = viewTimer(t, T0 + 10 * 60 * MIN);
    expect(v).toMatchObject({ phase: "done", remainingMs: 0, usedMs: 30 * MIN, fraction: 1 });
  });

  it("excludes paused time", () => {
    let t = startTimer(T0, 60 * MIN);
    t = pauseTimer(t, T0 + 10 * MIN);
    expect(viewTimer(t, T0 + 40 * MIN)).toMatchObject({ phase: "paused", remainingMs: 50 * MIN });
    t = resumeTimer(t, T0 + 40 * MIN);
    expect(viewTimer(t, T0 + 45 * MIN)).toMatchObject({ phase: "running", remainingMs: 45 * MIN });
    expect(elapsedMs(t, T0 + 45 * MIN)).toBe(15 * MIN);
  });

  it("records the time used when stopped, capped at the allowed time", () => {
    const t = startTimer(T0, 180 * MIN);
    const early = stopTimer(t, T0 + 150 * MIN);
    expect(viewTimer(early, T0 + 999 * MIN)).toMatchObject({ phase: "stopped", usedMs: 150 * MIN });
    const late = stopTimer(t, T0 + 400 * MIN);
    expect(viewTimer(late, T0 + 999 * MIN).usedMs).toBe(180 * MIN);
    const whilePaused = stopTimer(pauseTimer(t, T0 + 20 * MIN), T0 + 90 * MIN);
    expect(viewTimer(whilePaused, T0 + 999 * MIN).usedMs).toBe(20 * MIN);
  });

  it("formats the clock", () => {
    expect(clock(180 * MIN)).toBe("3:00:00");
    expect(clock(179 * MIN + 41_000)).toBe("2:59:41");
    expect(clock(24 * MIN + 5000)).toBe("24:05");
    expect(clock(-5)).toBe("0:00");
  });
});
