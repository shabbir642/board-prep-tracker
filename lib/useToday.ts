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

export function useToday(): Day {
  return useSyncExternalStore(
    onDayChange,
    () => current,
    () => current,
  );
}
