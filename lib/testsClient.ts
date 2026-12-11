"use client";

// Tests on this device. The list is cached locally so Today and a started test keep working
// offline; her answers are saved on the tablet first and sent whenever the server can be reached.

import { completeTask, nudgeConfidence, replan } from "./actions";
import { compressImage } from "./image";
import type { PendingTest } from "./planner";
import { all, blobGet, blobPut, get, localGet, localSet, put, useLocal } from "./store";
import { ApiError, api, getLink } from "./sync";
import { LIMITS, LOW_TEST_PERCENT, finalScore, type Answer, type Answers, type AnswerKey, type Marking, type TestSpec, type TestView } from "./testModel";

const CACHE = "tests";
const OFFSET = "tests:clockOffset";
const EMPTY: TestView[] = [];

export function useTests(): TestView[] {
  return useLocal<TestView[]>(CACHE, EMPTY);
}

export function cachedTests(): TestView[] {
  return localGet<TestView[]>(CACHE, EMPTY);
}

function upsert(t: TestView): void {
  const rest = cachedTests().filter((x) => x.id !== t.id);
  localSet(CACHE, [t, ...rest].sort((a, b) => b.createdAt - a.createdAt));
  afterChange();
}

/** Server time minus this device's time, so a test's clock is right even if the tablet's isn't. */
export function clockOffset(): number {
  return localGet<number>(OFFSET, 0);
}

let refreshing: Promise<void> | null = null;

/** Fetches the tests this device may see. Quietly does nothing when offline or not linked. */
export function refreshTests(): Promise<void> {
  if (!getLink()) return Promise.resolve();
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const sent = Date.now();
      const r = await api<{ tests: TestView[]; now: number }>("/api/tests");
      // A slow round trip (or a device clock that jumped meanwhile) says nothing reliable about the
      // difference between the two clocks, so the last good reading is kept.
      const took = Date.now() - sent;
      if (took >= 0 && took < 10_000) localSet(OFFSET, Math.round(r.now - (sent + took / 2)));
      localSet(CACHE, r.tests);
      afterChange();
      if (getLink()?.role === "student") await flushAll();
    } catch {
      /* offline: the cached list stays */
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Student only: keeps her plan and chapter confidence in step with her tests. */
function afterChange(): void {
  if (getLink()?.role !== "student") return;
  const tests = cachedTests();
  const pending: PendingTest[] = tests
    .filter((t) => t.status === "assigned" || t.status === "in_progress")
    .map((t) => ({ id: t.id, title: t.spec.title, subject: t.spec.subject, due: t.spec.due, minutes: t.spec.minutes }));
  let changed = JSON.stringify(pending) !== JSON.stringify(localGet<PendingTest[]>("pendingTests", []));
  if (changed) localSet("pendingTests", pending);

  for (const t of tests) {
    if (t.status !== "submitted" && t.status !== "returned") continue;
    for (const task of all("tasks")) if (task.testId === t.id && task.status === "todo") completeTask(task.id, t.timeUsedSec ? Math.round(t.timeUsedSec / 60) : undefined);
    // A low score gives each of the test's chapters one more revision slot. The fixed id makes
    // this happen once, whichever of her devices sees the result first.
    if (t.status === "returned" && finalScore(t).percent < LOW_TEST_PERCENT) {
      for (const chapterId of t.spec.chapterIds) {
        const id = `test:${t.id}:${chapterId}`;
        if (get("weakFixes", id)) continue;
        put("weakFixes", { id, updatedAt: 0, chapterId, since: localDay(), source: "test" });
        nudgeConfidence(chapterId, -1);
        changed = true;
      }
    }
  }
  if (changed) replan();
}

const localDay = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export const newId = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);

// ---------- Guardian ----------

export async function saveTestRemote(input: { id: string; spec: TestSpec; key: AnswerKey; assign?: boolean; isTemplate?: boolean }): Promise<TestView> {
  const r = await api<{ test: TestView }>("/api/tests/save", input);
  upsert(r.test);
  return r.test;
}

export async function deleteTestRemote(id: string): Promise<void> {
  await api("/api/tests/delete", { id });
  localSet(CACHE, cachedTests().filter((t) => t.id !== id));
}

export async function saveMarkingRemote(id: string, marking: Marking): Promise<TestView> {
  const r = await api<{ test: TestView }>("/api/tests/mark", { id, marking });
  upsert(r.test);
  return r.test;
}

export async function returnTestRemote(id: string, marking: Marking): Promise<TestView> {
  const r = await api<{ test: TestView }>("/api/tests/return", { id, marking });
  upsert(r.test);
  return r.test;
}

// ---------- Student: her work on one test, kept on the tablet ----------

export interface Work {
  answers: Answers;
  /** Answers changed since they were last sent. */
  dirty: boolean;
  /** Photos stored on the tablet and not uploaded yet. */
  pendingPhotos: { id: string; slotId: string }[];
  /** Set when she (or the clock) has handed it in but the server hasn't confirmed yet. */
  submit?: { at: number; auto: boolean; usedSec: number };
  savedAt?: number;
}

const NO_WORK: Work = { answers: {}, dirty: false, pendingPhotos: [] };
const workKey = (id: string) => `testwork:${id}`;

export function useWork(id: string): Work {
  return useLocal<Work>(workKey(id), NO_WORK);
}

function getWork(id: string): Work {
  return localGet<Work>(workKey(id), NO_WORK);
}

function setWork(id: string, w: Work): void {
  localSet(workKey(id), w);
}

/** Starts the clock. Needs the internet once; after that the test works offline. */
export async function startTestRemote(id: string): Promise<TestView> {
  const sent = Date.now();
  const r = await api<{ test: TestView; now: number }>("/api/tests/start", { id });
  localSet(OFFSET, Math.round(r.now - (sent + Date.now()) / 2));
  if (!localGet<Work | null>(workKey(id), null)) setWork(id, { ...NO_WORK, answers: r.test.answers });
  upsert(r.test);
  return r.test;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
function soon(id: string): void {
  const t = timers.get(id);
  if (t) clearTimeout(t);
  timers.set(id, setTimeout(() => void flushTest(id), 1500));
}

export function setAnswer(id: string, slotId: string, patch: Answer): void {
  const w = getWork(id);
  if (w.submit) return;
  setWork(id, { ...w, dirty: true, answers: { ...w.answers, [slotId]: { ...w.answers[slotId], ...patch } } });
  soon(id);
}

export const photoKey = (photoId: string) => `tp:${photoId}`;

/** Compresses a camera photo on the tablet, keeps it locally, and queues the upload. */
export async function addPhoto(id: string, slotId: string, file: File): Promise<void> {
  const w0 = getWork(id);
  const have = w0.answers[slotId]?.photos ?? [];
  const total = Object.values(w0.answers).reduce((n, a) => n + (a.photos?.length ?? 0), 0);
  if (have.length >= LIMITS.photosPerAnswer) throw new Error(`Up to ${LIMITS.photosPerAnswer} photos for one answer.`);
  if (total >= LIMITS.photosPerTest) throw new Error("This test already has the most photos it can hold.");
  const { blob } = await compressImage(file, 1600, 500_000);
  const photoId = newId();
  await blobPut(photoKey(photoId), blob);
  const w = getWork(id);
  if (w.submit) return;
  setWork(id, {
    ...w,
    dirty: true,
    pendingPhotos: [...w.pendingPhotos, { id: photoId, slotId }],
    answers: { ...w.answers, [slotId]: { ...w.answers[slotId], photos: [...(w.answers[slotId]?.photos ?? []), photoId] } },
  });
  soon(id);
}

export function removePhoto(id: string, slotId: string, photoId: string): void {
  const w = getWork(id);
  if (w.submit) return;
  setWork(id, {
    ...w,
    dirty: true,
    pendingPhotos: w.pendingPhotos.filter((p) => p.id !== photoId),
    answers: { ...w.answers, [slotId]: { ...w.answers[slotId], photos: (w.answers[slotId]?.photos ?? []).filter((p) => p !== photoId) } },
  });
  soon(id);
}

/** Hands the test in. It is final on the tablet at once, and sent as soon as the server answers. */
export function finishTest(id: string, auto: boolean, usedSec: number): void {
  const w = getWork(id);
  if (w.submit) return;
  setWork(id, { ...w, submit: { at: Date.now(), auto, usedSec: Math.max(0, Math.round(usedSec)) } });
  void flushTest(id);
}

const queues = new Map<string, Promise<void>>();

/**
 * Sends whatever is waiting for one test: photos, then answers, then the hand-in.
 * Calls for the same test run one after another, never on top of each other.
 */
export function flushTest(id: string): Promise<void> {
  const next = (queues.get(id) ?? Promise.resolve()).then(() => flushOnce(id));
  queues.set(id, next);
  void next.then(() => {
    if (queues.get(id) === next) queues.delete(id);
  });
  return next;
}

/** Never rejects: anything that can't be sent now simply stays queued on the tablet. */
async function flushOnce(id: string): Promise<void> {
  try {
    for (const photo of getWork(id).pendingPhotos) {
      const blob = await blobGet(photoKey(photo.id));
      if (blob) {
        const res = await fetch(`/api/tests/photo?id=${encodeURIComponent(photo.id)}&test=${encodeURIComponent(id)}&slot=${encodeURIComponent(photo.slotId)}`, {
          method: "POST",
          body: blob,
          headers: { "Content-Type": blob.type || "image/jpeg" },
          credentials: "same-origin",
        }).catch(() => null);
        if (!res) return; // offline: try again later
        // A refusal (too large, test closed) won't succeed on retry, so the photo leaves the queue.
        if (!res.ok && res.status !== 409 && res.status !== 413 && res.status !== 400) return;
      }
      const w = getWork(id);
      setWork(id, { ...w, pendingPhotos: w.pendingPhotos.filter((x) => x.id !== photo.id) });
    }
    const w = getWork(id);
    if (w.submit) {
      const r = await api<{ test: TestView }>("/api/tests/submit", { id, answers: w.answers, timeUsedSec: w.submit.usedSec, auto: w.submit.auto });
      upsert(r.test); // the test is closed on screen before the local hand-in marker is cleared
      setWork(id, { ...getWork(id), dirty: false, submit: undefined, savedAt: Date.now() });
    } else if (w.dirty) {
      const sent = JSON.stringify(w.answers);
      await api("/api/tests/answers", { id, answers: w.answers });
      const now = getWork(id);
      setWork(id, { ...now, dirty: JSON.stringify(now.answers) !== sent, savedAt: Date.now() });
    }
  } catch (e) {
    // The test was closed on the server (handed in from another device): take the server's word.
    if (e instanceof ApiError && e.status === 409) {
      setWork(id, { ...getWork(id), dirty: false, submit: undefined });
      void refreshTests();
    }
  }
}

/** Remaining time on a test she has started, in ms, by the server's clock. */
export function remainingMs(t: Pick<TestView, "startedAt" | "spec">, now = Date.now()): number {
  if (!t.startedAt) return t.spec.minutes * 60_000;
  return t.startedAt + t.spec.minutes * 60_000 - (now + clockOffset());
}

/** Sends anything waiting, and hands in any test whose time ran out while the app was closed. */
export async function flushAll(): Promise<void> {
  for (const t of cachedTests()) {
    if (t.status !== "in_progress") continue;
    const w = getWork(t.id);
    if (!w.submit && remainingMs(t) <= 0) {
      if (!localGet<Work | null>(workKey(t.id), null)) setWork(t.id, { ...NO_WORK, answers: t.answers });
      finishTest(t.id, true, t.spec.minutes * 60);
    } else if (w.submit || w.dirty || w.pendingPhotos.length) {
      await flushTest(t.id);
    }
  }
}
