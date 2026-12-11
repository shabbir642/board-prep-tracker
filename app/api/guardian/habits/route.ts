import { istDay } from "@/lib/dates";
import { weeklyHabits, type HabitEntry } from "@/lib/habits";
import { json, requireDevice, route } from "@/lib/server/http";
import { readAll } from "@/lib/server/sync";

/**
 * Weekly mood and sleep averages. Her day-by-day check-ins are read here on the server and only
 * the averages leave it; a week with fewer than three check-ins gives no average at all.
 */
export const GET = route(async ({ req, db }) => {
  const me = await requireDevice(req, db);
  const { checkins } = await readAll(db, me.studentId, "student", ["checkins"]);
  return json({ habits: weeklyHabits(checkins as unknown as HabitEntry[], istDay(), 2) });
});
