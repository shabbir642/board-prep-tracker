import { createCode } from "@/lib/server/auth";
import { HttpError, json, readJson, requireDevice, route } from "@/lib/server/http";

/** Makes a fresh code: an invite for the Guardian, or a code to link another of her devices. */
export const POST = route(
  async ({ req, db }) => {
    const me = await requireDevice(req, db);
    const b = await readJson(req, 500);
    if (b.kind !== "guardian_invite" && b.kind !== "student_device") throw new HttpError(400, "bad_request", "Unknown kind of code.");
    return json(await createCode(db, me, b.kind));
  },
  { write: true },
);
