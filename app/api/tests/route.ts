import { json, requireDevice, route } from "@/lib/server/http";
import { listTests } from "@/lib/server/tests";

/** Every test this device's role may see. The student never gets drafts, templates or answer keys. */
export const GET = route(async ({ req, db }) => {
  const me = await requireDevice(req, db);
  return json({ tests: await listTests(db, me), now: Date.now() });
});
