import { startOver } from "@/lib/server/auth";
import { clearedCookie, json, readJson, route, sourceOf, str } from "@/lib/server/http";

/** Erases everything on the server and unlinks every device. Needs the setup code. */
export const POST = route(
  async ({ req, db }) => {
    const b = await readJson(req, 2000);
    await startOver(db, { setupCode: str(b.setupCode), source: sourceOf(req) });
    return json({ ok: true }, { headers: { "Set-Cookie": clearedCookie(req) } });
  },
  { write: true },
);
