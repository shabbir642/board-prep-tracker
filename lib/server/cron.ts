import { createHash, timingSafeEqual } from "node:crypto";
import { HttpError } from "./http";

/**
 * Vercel Cron calls these routes with "Authorization: Bearer <CRON_SECRET>". Anything else is
 * refused, and so is everything when the secret isn't set.
 */
export function requireCron(req: Request): void {
  const secret = process.env.CRON_SECRET ?? "";
  if (secret.length < 16) throw new HttpError(503, "not_configured", "CRON_SECRET isn't set (16 characters or more).");
  const given = req.headers.get("authorization") ?? "";
  const hash = (s: string) => createHash("sha256").update(s).digest();
  if (!timingSafeEqual(hash(given), hash(`Bearer ${secret}`))) throw new HttpError(401, "unauthorized", "Not allowed.");
}
