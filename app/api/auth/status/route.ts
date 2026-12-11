import { SESSION_COOKIE, deviceFromToken, isClaimed } from "@/lib/server/auth";
import { cookieValue, json, route, sessionCookie } from "@/lib/server/http";

/** Is the app set up, has the student slot been claimed, and who is this device? */
export const GET = route(async ({ req, db }) => {
  const token = cookieValue(req, SESSION_COOKIE);
  const me = await deviceFromToken(db, token);
  const name = me ? String((await db.execute({ sql: "SELECT name FROM students WHERE id = ?", args: [me.studentId] })).rows[0]?.name ?? "") : "";
  const body = {
    configured: !!process.env.SETUP_CODE && process.env.SETUP_CODE.length >= 8,
    claimed: await isClaimed(db),
    me: me ? { role: me.role, label: me.label, deviceId: me.id, studentName: name } : null,
  };
  // Slide the cookie's expiry forward now and then, so a device in regular use stays linked.
  const renew = me && token && Date.now() - me.lastSeen > 7 * 86_400_000;
  return json(body, renew ? { headers: { "Set-Cookie": sessionCookie(req, token) } } : {});
}, { whenNotConfigured: { configured: false, claimed: false, me: null } });
