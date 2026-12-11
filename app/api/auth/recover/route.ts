import { recover } from "@/lib/server/auth";
import { json, readJson, route, sessionCookie, sourceOf, str } from "@/lib/server/http";

/** Last resort when every linked device is lost: the setup code links this one directly. */
export const POST = route(
  async ({ req, db }) => {
    const b = await readJson(req, 2000);
    const { device, token } = await recover(db, { setupCode: str(b.setupCode), role: b.role === "guardian" ? "guardian" : "student", label: str(b.label, 40), source: sourceOf(req) });
    return json({ role: device.role, label: device.label, deviceId: device.id }, { headers: { "Set-Cookie": sessionCookie(req, token) } });
  },
  { write: true },
);
