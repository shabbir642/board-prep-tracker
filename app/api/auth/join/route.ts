import { join } from "@/lib/server/auth";
import { json, readJson, route, sessionCookie, sourceOf, str } from "@/lib/server/http";

/** Links this device with an invite or "link this device" code. */
export const POST = route(
  async ({ req, db }) => {
    const b = await readJson(req, 2000);
    const { device, token } = await join(db, { code: str(b.code, 40), label: str(b.label, 40), source: sourceOf(req) });
    return json({ role: device.role, label: device.label, deviceId: device.id }, { headers: { "Set-Cookie": sessionCookie(req, token) } });
  },
  { write: true },
);
