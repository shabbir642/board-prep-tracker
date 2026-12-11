import { revoke } from "@/lib/server/auth";
import { clearedCookie, json, requireDevice, route } from "@/lib/server/http";

/** Unlinks this device. Her data stays on the server and on her other devices. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    await revoke(db, me, me.id);
    return json({ ok: true }, { headers: { "Set-Cookie": clearedCookie(req) } });
  },
  { write: true },
);
