import { listDevices, revoke } from "@/lib/server/auth";
import { json, readJson, requireDevice, route, str } from "@/lib/server/http";

export const GET = route(async ({ req, db }) => {
  const me = await requireDevice(req, db);
  return json({ devices: await listDevices(db, me) });
});

/** Unlink a device. The Student can unlink any; a Guardian only their own. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 500);
    await revoke(db, me, str(b.deviceId, 80));
    return json({ devices: await listDevices(db, me) });
  },
  { write: true },
);
