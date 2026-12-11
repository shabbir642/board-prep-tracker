"use client";

// Gathers the records behind the Guardian view from this device's store. On his device those are
// the records the server let through; on hers they are her own, cut down by the same view-model.

import { useEffect, useMemo, useState } from "react";
import { buildGuardianView, NUDGE_MAX, type GuardianView } from "./guardianView";
import { weeklyHabits, type HabitWeek } from "./habits";
import { useSettings } from "./settings";
import { all, put, useTable } from "./store";
import { api, useSyncState } from "./sync";
import { useToday } from "./useToday";

export function useGuardianView(habits: HabitWeek[]): GuardianView {
  const today = useToday();
  const settings = useSettings();
  const dayLogs = useTable("dayLogs");
  const tasks = useTable("tasks");
  const chapters = useTable("chapters");
  const papers = useTable("papers");
  const drills = useTable("drills");
  const focus = useTable("focus");
  const weakFixes = useTable("weakFixes");
  const reviews = useTable("reviews");
  const reflections = useTable("reflections");
  const nudges = useTable("nudges");
  return useMemo(
    () => buildGuardianView({ today, settings, dayLogs, tasks, chapters, papers, drills, focus, weakFixes, reviews, reflections, nudges, habits }),
    [today, settings, dayLogs, tasks, chapters, papers, drills, focus, weakFixes, reviews, reflections, nudges, habits],
  );
}

const NONE: HabitWeek[] = [];

/** His device: weekly averages worked out on the server. Her day-level check-ins never arrive here. */
export function useServerHabits(): HabitWeek[] {
  const [habits, setHabits] = useState<HabitWeek[]>(NONE);
  const { lastSyncedAt } = useSyncState();
  useEffect(() => {
    let live = true;
    api<{ habits: HabitWeek[] }>("/api/guardian/habits")
      .then((r) => {
        if (live) setHabits(r.habits);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [lastSyncedAt]);
  return habits;
}

/** Her device: the same weekly averages, from her own check-ins, for the preview of what he sees. */
export function useLocalHabits(): HabitWeek[] {
  const checkins = useTable("checkins");
  const today = useToday();
  return useMemo(() => weeklyHabits(checkins, today, 2), [checkins, today]);
}

const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

export function sendNudge(message: string): void {
  const text = message.trim().slice(0, NUDGE_MAX);
  if (!text) return;
  put("nudges", { id: newId(), updatedAt: 0, kind: "nudge", message: text, createdAt: Date.now() });
}

export function suggestFocus(chapterId: string, chapterTitle: string): void {
  // One open suggestion per chapter is plenty.
  if (all("nudges").some((n) => n.kind === "focus_suggestion" && n.chapterId === chapterId && n.seenAt === undefined)) return;
  put("nudges", { id: newId(), updatedAt: 0, kind: "focus_suggestion", chapterId, message: `Could you give ${chapterTitle} some extra time next week?`, createdAt: Date.now() });
}

/** Takes back a message she hasn't seen yet. */
export function withdrawNudge(id: string): void {
  const n = all("nudges").find((x) => x.id === id);
  if (n && n.seenAt === undefined) put("nudges", { ...n, deleted: true });
}
