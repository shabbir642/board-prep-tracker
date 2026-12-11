"use client";

// Local-first store. Everything she sees is read from memory, which mirrors IndexedDB, so the
// app works with no internet. Writes update memory first (instant UI), then IndexedDB, and are
// queued in an outbox for the sync layer when the record is one that should leave the device.

import { openDB, type IDBPDatabase } from "idb";
import { useSyncExternalStore } from "react";
import type {
  CaNote,
  ChapterProgress,
  CheckinPrivate,
  ChecklistItem,
  CustomQuestion,
  DayLog,
  DrillAttempt,
  FocusSession,
  Nudge,
  PaperAttempt,
  PlanTask,
  Reflection,
  Synced,
  WeakFix,
  WeeklyReview,
} from "./types";

export interface KV extends Synced {
  value: unknown;
}

export interface TableTypes {
  tasks: PlanTask;
  chapters: ChapterProgress;
  dayLogs: DayLog;
  checkins: CheckinPrivate;
  reflections: Reflection;
  focus: FocusSession;
  papers: PaperAttempt;
  drills: DrillAttempt;
  questions: CustomQuestion;
  checklist: ChecklistItem;
  caNotes: CaNote;
  reviews: WeeklyReview;
  nudges: Nudge;
  weakFixes: WeakFix;
  settings: KV;
}

export type Table = keyof TableTypes;

export const TABLES: Table[] = [
  "tasks",
  "chapters",
  "dayLogs",
  "checkins",
  "reflections",
  "focus",
  "papers",
  "drills",
  "questions",
  "checklist",
  "caNotes",
  "reviews",
  "nudges",
  "weakFixes",
  "settings",
];

const DB_NAME = "board-prep";
const DB_VERSION = 1;
const LOCAL = "local"; // device-only key/value: timers, UI state, sync cursor
const OUTBOX = "outbox";
const BLOBS = "blobs"; // device-only photos

type Rec = Synced & Record<string, unknown>;

const mem = new Map<string, Map<string, Rec>>();
const localMem = new Map<string, unknown>();
const versions = new Map<string, number>();
const cache = new Map<string, { v: number; arr: unknown[] }>();
const listeners = new Set<() => void>();
let dbp: Promise<IDBPDatabase> | null = null;
let ready = false;
let readyPromise: Promise<void> | null = null;
let outboxListeners: Array<() => void> = [];

for (const t of TABLES) {
  mem.set(t, new Map());
  versions.set(t, 0);
}
versions.set(LOCAL, 0);
versions.set("ready", 0);

function bump(name: string) {
  versions.set(name, (versions.get(name) ?? 0) + 1);
}
function emit() {
  for (const l of listeners) l();
}

function db(): Promise<IDBPDatabase> {
  if (!dbp) {
    dbp = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        for (const t of TABLES) if (!d.objectStoreNames.contains(t)) d.createObjectStore(t, { keyPath: "id" });
        if (!d.objectStoreNames.contains(LOCAL)) d.createObjectStore(LOCAL);
        if (!d.objectStoreNames.contains(OUTBOX)) d.createObjectStore(OUTBOX);
        if (!d.objectStoreNames.contains(BLOBS)) d.createObjectStore(BLOBS);
      },
    });
  }
  return dbp;
}

/** Loads everything from IndexedDB into memory. Safe to call many times. */
export function initStore(): Promise<void> {
  if (typeof indexedDB === "undefined") return Promise.resolve();
  if (!readyPromise) {
    readyPromise = (async () => {
      const d = await db();
      for (const t of TABLES) {
        const rows = (await d.getAll(t)) as Rec[];
        const m = mem.get(t)!;
        for (const r of rows) m.set(r.id, r);
        bump(t);
      }
      const keys = await d.getAllKeys(LOCAL);
      const vals = await d.getAll(LOCAL);
      keys.forEach((k, i) => localMem.set(String(k), vals[i]));
      bump(LOCAL);
      ready = true;
      bump("ready");
      emit();
      // Ask the browser not to evict her data when storage runs low.
      try {
        await navigator.storage?.persist?.();
      } catch {
        /* not supported: fine */
      }
    })();
  }
  return readyPromise;
}

export function isReady(): boolean {
  return ready;
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const EMPTY: never[] = [];

/** All live (not deleted) records of a table. The array is stable until the table changes. */
export function all<T extends Table>(table: T): TableTypes[T][] {
  const v = versions.get(table) ?? 0;
  const c = cache.get(table);
  if (c && c.v === v) return c.arr as TableTypes[T][];
  const arr = [...mem.get(table)!.values()].filter((r) => !r.deleted);
  cache.set(table, { v, arr });
  return arr as unknown as TableTypes[T][];
}

/** Every record including tombstones: used by sync and backup. */
export function raw<T extends Table>(table: T): TableTypes[T][] {
  return [...mem.get(table)!.values()] as unknown as TableTypes[T][];
}

export function get<T extends Table>(table: T, id: string): TableTypes[T] | undefined {
  const r = mem.get(table)!.get(id);
  return r && !r.deleted ? (r as unknown as TableTypes[T]) : undefined;
}

/** One record as stored, tombstone or not: used by sync to compare stamps. */
export function peek<T extends Table>(table: T, id: string): TableTypes[T] | undefined {
  return mem.get(table)!.get(id) as unknown as TableTypes[T] | undefined;
}

export interface WriteOpts {
  /** Queue for sync (default true). The planner's own bookkeeping writes pass false. */
  sync?: boolean;
  /** Keep the record's updatedAt instead of stamping now (used when merging pulled records). */
  keepStamp?: boolean;
}

export function putMany<T extends Table>(table: T, recs: TableTypes[T][], opts: WriteOpts = {}): void {
  if (!recs.length) return;
  const now = Date.now();
  const m = mem.get(table)!;
  const stamped = recs.map((r) => (opts.keepStamp ? r : { ...r, updatedAt: now })) as unknown as Rec[];
  for (const r of stamped) m.set(r.id, r);
  bump(table);
  emit();
  if (typeof indexedDB === "undefined") return;
  void (async () => {
    const d = await db();
    const stores = opts.sync === false ? [table] : [table, OUTBOX];
    const tx = d.transaction(stores, "readwrite");
    for (const r of stamped) {
      void tx.objectStore(table).put(r);
      if (opts.sync !== false) void tx.objectStore(OUTBOX).put({ table, id: r.id }, `${table}:${r.id}`);
    }
    await tx.done;
    if (opts.sync !== false) for (const l of outboxListeners) l();
  })().catch((e) => console.error("store write failed", e));
}

export function put<T extends Table>(table: T, rec: TableTypes[T], opts: WriteOpts = {}): void {
  putMany(table, [rec], opts);
}

/** Soft delete: leaves a tombstone so the deletion syncs. */
export function remove<T extends Table>(table: T, id: string, opts: WriteOpts = {}): void {
  const cur = mem.get(table)!.get(id);
  if (!cur) return;
  putMany(table, [{ ...cur, deleted: true } as unknown as TableTypes[T]], opts);
}

/** Hard delete, local only: for planner tasks that were never shared. */
export function dropLocal<T extends Table>(table: T, ids: string[]): void {
  if (!ids.length) return;
  const m = mem.get(table)!;
  for (const id of ids) m.delete(id);
  bump(table);
  emit();
  if (typeof indexedDB === "undefined") return;
  void (async () => {
    const d = await db();
    const tx = d.transaction([table, OUTBOX], "readwrite");
    for (const id of ids) {
      void tx.objectStore(table).delete(id);
      void tx.objectStore(OUTBOX).delete(`${table}:${id}`);
    }
    await tx.done;
  })().catch((e) => console.error("store delete failed", e));
}

// ---------- device-only key/value ----------

export function localGet<T>(key: string, fallback: T): T {
  return localMem.has(key) ? (localMem.get(key) as T) : fallback;
}

export function localSet(key: string, value: unknown): void {
  localMem.set(key, value);
  bump(LOCAL);
  emit();
  if (typeof indexedDB === "undefined") return;
  void db()
    .then(async (d) => {
      if (value === undefined) await d.delete(LOCAL, key);
      else await d.put(LOCAL, value, key);
    })
    .catch((e) => console.error("local write failed", e));
}

// ---------- outbox (read by the sync layer) ----------

export async function outboxEntries(): Promise<{ key: string; table: Table; id: string }[]> {
  const d = await db();
  const keys = await d.getAllKeys(OUTBOX);
  const vals = (await d.getAll(OUTBOX)) as { table: Table; id: string }[];
  return keys.map((k, i) => ({ key: String(k), ...vals[i] }));
}

export async function outboxClear(keys: string[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(OUTBOX, "readwrite");
  for (const k of keys) void tx.store.delete(k);
  await tx.done;
}

export function onOutbox(fn: () => void): () => void {
  outboxListeners.push(fn);
  return () => {
    outboxListeners = outboxListeners.filter((x) => x !== fn);
  };
}

// ---------- photos kept on this device ----------

export async function blobPut(key: string, blob: Blob): Promise<void> {
  const d = await db();
  await d.put(BLOBS, blob, key);
}
export async function blobGet(key: string): Promise<Blob | undefined> {
  const d = await db();
  return (await d.get(BLOBS, key)) as Blob | undefined;
}

// ---------- backup ----------

export interface Backup {
  app: "board-prep-tracker";
  version: 1;
  exportedAt: string;
  tables: Record<string, unknown[]>;
}

export function exportBackup(): Backup {
  const tables: Record<string, unknown[]> = {};
  for (const t of TABLES) tables[t] = raw(t);
  return { app: "board-prep-tracker", version: 1, exportedAt: new Date().toISOString(), tables };
}

/** Restores a backup. Newer records win, so importing an old file never undoes recent work. */
export function importBackup(b: unknown): { imported: number } {
  const data = b as Backup;
  if (!data || data.app !== "board-prep-tracker" || typeof data.tables !== "object") {
    throw new Error("That file isn't a Board Prep backup.");
  }
  let imported = 0;
  for (const t of TABLES) {
    const rows = (data.tables[t] ?? []) as Rec[];
    const m = mem.get(t)!;
    const take = rows.filter((r) => r && typeof r.id === "string" && (m.get(r.id)?.updatedAt ?? -1) <= (r.updatedAt ?? 0));
    if (take.length) {
      putMany(t, take as never[], { keepStamp: true });
      imported += take.length;
    }
  }
  return { imported };
}

/** Wipes this device's copy (used by "sign out of this device" and by tests). */
export async function wipeLocal(): Promise<void> {
  const d = await db();
  const names = [...TABLES, LOCAL, OUTBOX, BLOBS];
  const tx = d.transaction(names, "readwrite");
  for (const n of names) void tx.objectStore(n).clear();
  await tx.done;
  for (const t of TABLES) {
    mem.get(t)!.clear();
    bump(t);
  }
  localMem.clear();
  bump(LOCAL);
  emit();
}

// ---------- React hooks ----------

export function useTable<T extends Table>(table: T): TableTypes[T][] {
  return useSyncExternalStore(
    subscribe,
    () => all(table),
    () => EMPTY as TableTypes[T][],
  );
}

export function useReady(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => ready,
    () => false,
  );
}

export function useLocal<T>(key: string, fallback: T): T {
  return useSyncExternalStore(
    subscribe,
    () => localGet(key, fallback),
    () => fallback,
  );
}
