"use client";

import { useSyncExternalStore } from "react";
import { istDay, type Day } from "./dates";

// The current day in India, kept fresh across midnight and when the tablet wakes up.
let current: Day = istDay(Date.now());
const subs = new Set<() => void>();
let started = false;

function check() {
  const d = istDay(Date.now());
  if (d !== current) {
    current = d;
    for (const s of subs) s();
  }
}

function start() {
  if (started || typeof document === "undefined") return;
  started = true;
  document.addEventListener("visibilitychange", check);
  window.addEventListener("focus", check);
  setInterval(check, 60_000);
}

export function onDayChange(fn: () => void): () => void {
  start();
  subs.add(fn);
  return () => subs.delete(fn);
}

// The current time to the minute, for "you finish around 8:40 pm". Zero until the page is live.
let minute = 0;
const minuteSubs = new Set<() => void>();
let minuteTimer: ReturnType<typeof setInterval> | undefined;

function tick() {
  const m = Math.floor(Date.now() / 60_000) * 60_000;
  if (m === minute) return;
  minute = m;
  for (const s of minuteSubs) s();
}

function onMinute(fn: () => void): () => void {
  minuteSubs.add(fn);
  if (!minuteTimer) {
    minuteTimer = setInterval(tick, 15_000);
    document.addEventListener("visibilitychange", tick);
  }
  queueMicrotask(tick);
  return () => minuteSubs.delete(fn);
}

export function useMinute(): number {
  return useSyncExternalStore(
    onMinute,
    () => minute,
    () => 0,
  );
}

export function useToday(): Day {
  return useSyncExternalStore(
    onDayChange,
    () => current,
    () => current,
  );
}
