import { json, requireDevice, route } from "@/lib/server/http";
import { pull } from "@/lib/server/sync";

export const GET = route(async ({ req, db }) => {
  const me = await requireDevice(req, db);
  const since = Number(new URL(req.url).searchParams.get("since") ?? 0);
  return json(await pull(db, me, since));
});
