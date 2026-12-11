import { claim } from "@/lib/server/auth";
import { json, readJson, route, sessionCookie, sourceOf, str } from "@/lib/server/http";

/** The very first device becomes the Student, if it knows the setup code. */
export const POST = route(
  async ({ req, db }) => {
    const b = await readJson(req, 2000);
    const { device, token } = await claim(db, { setupCode: str(b.setupCode), name: str(b.name, 40), label: str(b.label, 40), source: sourceOf(req) });
    return json({ role: device.role, label: device.label, deviceId: device.id }, { headers: { "Set-Cookie": sessionCookie(req, token) } });
  },
  { write: true },
);
