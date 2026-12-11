// Shared plumbing for API routes: sessions, same-origin checks and error mapping.
// Route files stay thin; the rules live in auth.ts, access.ts and sync.ts.

import { connection } from "next/server";
import { AuthError, SESSION_COOKIE, SESSION_DAYS, deviceFromToken, type Device } from "./auth";
import type { Role } from "./access";
import { NotConfigured, getDb, type Db } from "./db";
import { TestError } from "./tests";

const NO_STORE = { "Cache-Control": "no-store" };

export function json(data: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return Response.json(data, { status: init.status ?? 200, headers: { ...NO_STORE, ...init.headers } });
}

export function error(status: number, code: string, message: string): Response {
  return json({ error: code, message }, { status });
}

export function cookieValue(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

function isHttps(req: Request): boolean {
  return (req.headers.get("x-forwarded-proto") ?? new URL(req.url).protocol.replace(":", "")) === "https";
}

export function sessionCookie(req: Request, token: string): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86_400}${isHttps(req) ? "; Secure" : ""}`;
}

export function clearedCookie(req: Request): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps(req) ? "; Secure" : ""}`;
}

/** Requests that change anything must come from this site's own pages. */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") === "same-origin";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Where a request came from, for attempt limits. */
export function sourceOf(req: Request): string {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}

export async function readJson(req: Request, maxBytes = 1_000_000): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "too_large", "That request is too large.");
  try {
    const v = JSON.parse(text || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("not an object");
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "bad_request", "That request couldn't be read.");
  }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

const AUTH_STATUS: Record<AuthError["code"], number> = { bad_code: 400, too_many: 429, already_claimed: 409, not_claimed: 409, not_configured: 503, forbidden: 403 };

type Handler = (ctx: { req: Request; db: Db }) => Promise<Response>;

/** Wraps a route: opens the database, checks the origin for writes, and turns known errors into clean responses. */
export function route(handler: Handler, opts: { write?: boolean; whenNotConfigured?: unknown } = {}) {
  return async (req: Request): Promise<Response> => {
    // Every route depends on who is asking, so none of them can be prerendered at build time.
    await connection();
    try {
      if (opts.write && !sameOrigin(req)) return error(403, "bad_origin", "That request didn't come from this app.");
      const db = await getDb();
      return await handler({ req, db });
    } catch (e) {
      if (e instanceof HttpError || e instanceof TestError) return error(e.status, e.code, e.message);
      if (e instanceof AuthError) return error(AUTH_STATUS[e.code], e.code, e.message);
      // A route may have an ordinary answer for "no database yet" (the app then runs on one device only).
      if (e instanceof NotConfigured && opts.whenNotConfigured !== undefined) return json(opts.whenNotConfigured);
      if (e instanceof NotConfigured) return error(503, "not_configured", "The server's database isn't set up yet.");
      // Next.js signals (such as "this can't be prerendered") travel as errors and must pass through.
      if (e && typeof e === "object" && "digest" in e && typeof e.digest === "string" && e.digest.startsWith("NEXT_")) throw e;
      console.error("api error", e);
      return error(500, "server_error", "Something went wrong on the server. Your data on this device is safe.");
    }
  };
}

/** The linked device making this request, or a 401. Optionally requires a role. */
export async function requireDevice(req: Request, db: Db, role?: Role): Promise<Device & { lastSeen: number }> {
  const device = await deviceFromToken(db, cookieValue(req, SESSION_COOKIE));
  if (!device) throw new HttpError(401, "not_linked", "This device isn't linked.");
  if (role && device.role !== role) throw new HttpError(403, "forbidden", role === "guardian" ? "This is only for the guardian." : "This is only for the student.");
  return device;
}

export const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.slice(0, max) : "");
