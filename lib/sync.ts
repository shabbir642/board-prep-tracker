"use client";

// Keeps this device and the server in step. Everything works without it: writes land in the local
// store first and wait in the outbox until the server can be reached.

import { useSyncExternalStore } from "react";
import { localGet, localSet, onOutbox, outboxClear, outboxEntries, peek, putMany, useLocal, wipeLocal, type Table } from "./store";

export type Role = "student" | "guardian";

export interface Link {
  role: Role;
  deviceId: string;
  label: string;
}

export interface ServerStatus {
  /** False when the server has no database or setup code yet: the app then runs on this device only. */
  configured: boolean;
  claimed: boolean;
  me: (Link & { studentName: string }) | null;
}

export interface SyncState {
  phase: "idle" | "syncing" | "offline" | "error";
  lastSyncedAt?: number;
  message?: string;
}

const LINK = "link";
const CURSOR = "sync:seq";
const LAST = "sync:last";
const UNLINKED = "sync:unlinked";
const PUSH_BATCH = 200;

// ---------- small fetch helper ----------

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: body === undefined ? "GET" : "POST",
      headers: body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch {
    throw new ApiError(0, "offline", "Couldn't reach the server. Check the internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, String(data.error ?? "error"), String(data.message ?? "Something went wrong. Please try again."));
  return data as T;
}

// ---------- link state ----------

export function getLink(): Link | null {
  return localGet<Link | null>(LINK, null);
}

export function useLink(): Link | null {
  return useLocal<Link | null>(LINK, null);
}

/** True when this device used to be linked and the server no longer knows it. */
export function useUnlinked(): boolean {
  return useLocal<boolean>(UNLINKED, false);
}

function setLink(link: Link | null): void {
  localSet(LINK, link ?? undefined);
  if (link) localSet(UNLINKED, undefined);
}

function lostLink(): void {
  const was = getLink();
  if (!was) return;
  if (was.role === "guardian") {
    // His copy of her data goes with the link.
    void wipeLocal().then(() => localSet(UNLINKED, true));
    return;
  }
  localSet(LINK, undefined);
  localSet(UNLINKED, true);
}

/** A friendly default name for this device, shown in the device list. */
export function deviceLabel(): string {
  if (typeof navigator === "undefined") return "Device";
  const ua = navigator.userAgent;
  const browser = /SamsungBrowser/i.test(ua) ? "Samsung Internet" : /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const kind = /Android/i.test(ua) ? (/Mobile/i.test(ua) ? "Phone" : "Tablet") : /iPhone/i.test(ua) ? "iPhone" : /iPad/i.test(ua) ? "iPad" : "Computer";
  return `${kind} · ${browser}`;
}

/** Asks the server who this device is. Never throws: offline or an unconfigured server just means "local only". */
export async function fetchStatus(): Promise<ServerStatus | null> {
  try {
    const s = await api<ServerStatus>("/api/auth/status");
    if (s.me) setLink({ role: s.me.role, deviceId: s.me.deviceId, label: s.me.label });
    else if (s.configured) lostLink();
    return s;
  } catch (e) {
    if (e instanceof ApiError && e.code === "not_configured") return { configured: false, claimed: false, me: null };
    return null;
  }
}

type Linked = Link;

export async function claimStudent(setupCode: string, name: string): Promise<Link> {
  const me = await api<Linked>("/api/auth/claim", { setupCode, name, label: deviceLabel() });
  setLink(me);
  void syncNow();
  return me;
}

/** Links with an invite or "link this device" code, then brings her data down. */
export async function joinWithCode(code: string): Promise<Link> {
  const me = await api<Linked>("/api/auth/join", { code, label: deviceLabel() });
  await adopt(me);
  return me;
}

export async function recoverWithSetupCode(setupCode: string, role: Role): Promise<Link> {
  const me = await api<Linked>("/api/auth/recover", { setupCode, role, label: deviceLabel() });
  await adopt(me);
  return me;
}

async function adopt(me: Link): Promise<void> {
  // A Guardian device must never push anything left over from another use of this browser.
  if (me.role === "guardian") await wipeLocal();
  localSet(CURSOR, 0);
  setLink(me);
  await syncNow();
}

/**
 * Erases this device's data and, when the server is in use, everything on the server too
 * (that part needs the setup code). The next device to set up becomes the Student again.
 */
export async function startOver(setupCode: string | null): Promise<void> {
  if (setupCode !== null) await api("/api/auth/start-over", { setupCode });
  await wipeLocal();
}

export function makeCode(kind: "guardian_invite" | "student_device"): Promise<{ code: string; expiresAt: number }> {
  return api("/api/auth/code", { kind });
}

export interface DeviceInfo {
  id: string;
  role: Role;
  label: string;
  lastSeen: number;
  current: boolean;
}

export async function listDevices(): Promise<DeviceInfo[]> {
  return (await api<{ devices: DeviceInfo[] }>("/api/auth/devices")).devices;
}

export async function unlinkDevice(deviceId: string): Promise<DeviceInfo[]> {
  return (await api<{ devices: DeviceInfo[] }>("/api/auth/devices", { deviceId })).devices;
}

/** Unlinks this device. A Guardian's copy of her data is removed; her own tablet keeps everything. */
export async function signOutDevice(): Promise<void> {
  const link = getLink();
  try {
    await api("/api/auth/signout", {});
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
  }
  if (link?.role === "guardian") await wipeLocal();
  else localSet(LINK, undefined);
}

// ---------- sync state (in memory) ----------

let state: SyncState = { phase: "idle" };
const stateListeners = new Set<() => void>();
const pulledListeners = new Set<(tables: Set<Table>) => void>();
const syncedListeners = new Set<() => void>();

/** Called after every successful sync, for things that ride along with it (such as tests). */
export function onSynced(fn: () => void): () => void {
  syncedListeners.add(fn);
  return () => syncedListeners.delete(fn);
}

function setState(next: SyncState): void {
  state = next;
  for (const l of stateListeners) l();
}

const IDLE: SyncState = { phase: "idle" };

export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (fn) => {
      stateListeners.add(fn);
      return () => stateListeners.delete(fn);
    },
    () => state,
    () => IDLE,
  );
}

/** Called after a pull brought in records from another device. */
export function onPulled(fn: (tables: Set<Table>) => void): () => void {
  pulledListeners.add(fn);
  return () => pulledListeners.delete(fn);
}

// ---------- push and pull ----------

type Stamped = { id: string; updatedAt: number };

async function pushAll(): Promise<void> {
  for (;;) {
    const entries = (await outboxEntries()).slice(0, PUSH_BATCH);
    if (!entries.length) return;
    const sent: { key: string; table: Table; id: string; updatedAt: number }[] = [];
    const records: { table: Table; id: string; data: unknown }[] = [];
    const gone: string[] = [];
    for (const e of entries) {
      const rec = peek(e.table, e.id) as Stamped | undefined;
      if (!rec) {
        gone.push(e.key); // dropped locally before it ever synced
        continue;
      }
      sent.push({ key: e.key, table: e.table, id: e.id, updatedAt: rec.updatedAt });
      records.push({ table: e.table, id: e.id, data: rec });
    }
    if (records.length) await api("/api/sync/push", { records });
    // Only clear what hasn't changed again while the request was in flight.
    const settled = sent.filter((s) => (peek(s.table, s.id) as Stamped | undefined)?.updatedAt === s.updatedAt).map((s) => s.key);
    await outboxClear([...gone, ...settled]);
    if (entries.length < PUSH_BATCH) return;
  }
}

async function pullAll(): Promise<void> {
  const touched = new Set<Table>();
  for (;;) {
    const since = localGet<number>(CURSOR, 0);
    const page = await api<{ records: { table: Table; data: Stamped }[]; seq: number; more: boolean }>(`/api/sync/pull?since=${since}`);
    const byTable = new Map<Table, Stamped[]>();
    for (const { table, data } of page.records) {
      const mine = peek(table, data.id) as Stamped | undefined;
      if (mine && mine.updatedAt >= data.updatedAt) continue;
      if (!byTable.has(table)) byTable.set(table, []);
      byTable.get(table)!.push(data);
    }
    for (const [table, recs] of byTable) {
      putMany(table, recs as never[], { sync: false, keepStamp: true });
      touched.add(table);
    }
    if (page.seq !== since) localSet(CURSOR, page.seq);
    if (!page.more) break;
  }
  if (touched.size) for (const l of pulledListeners) l(touched);
}

let running: Promise<void> | null = null;
let again = false;

/** Pushes what's waiting, then pulls what's new. Safe to call as often as you like. */
export function syncNow(): Promise<void> {
  if (!getLink()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    setState({ ...state, phase: "syncing", message: undefined });
    try {
      do {
        again = false;
        await pushAll();
        await pullAll();
      } while (again);
      const now = Date.now();
      localSet(LAST, now);
      setState({ phase: "idle", lastSyncedAt: now });
      for (const l of syncedListeners) l();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(0, "error", "Sync hit a problem.");
      if (err.status === 401) {
        lostLink();
        setState({ phase: "idle" });
      } else if (err.status === 0 || err.code === "offline") {
        setState({ phase: "offline", lastSyncedAt: localGet<number | undefined>(LAST, undefined) });
      } else {
        setState({ phase: "error", message: err.message, lastSyncedAt: localGet<number | undefined>(LAST, undefined) });
      }
    } finally {
      running = null;
    }
  })();
  return running;
}

let started = false;

/** Starts background syncing for as long as the app is open. Call once the store is ready. */
export function startSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  setState({ phase: "idle", lastSyncedAt: localGet<number | undefined>(LAST, undefined) });
  let timer: ReturnType<typeof setTimeout> | null = null;
  const soon = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), 1500);
  };
  onOutbox(soon);
  window.addEventListener("online", () => void syncNow());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void syncNow();
  });
  setInterval(() => {
    if (document.visibilityState === "visible" && navigator.onLine !== false) void syncNow();
  }, 60_000);
  void fetchStatus().then(() => syncNow());
}
