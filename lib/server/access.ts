// Who may read and write what. This is the only place those rules live: every API route goes
// through canRead / applyWrite, and tests/access.test.ts proves each rule against a real database.
//
// - The student owns her data. The Guardian can read most of it but never change it.
// - Day-level mood and sleep ("checkins") never leave for a Guardian device at all; the Guardian
//   only ever gets weekly averages, computed on the server.
// - Reflections reach the Guardian only when she ticked "share".
// - Her current-affairs notebook and her private notes on chapters stay hers.
// - Nudges are written by the Guardian; the student may only mark one seen or accepted.

export type Role = "student" | "guardian";

export type Rec = { id: string; updatedAt: number; deleted?: boolean } & Record<string, unknown>;

interface Rule {
  owner: Role;
  /** What a Guardian device may read of a student-owned table. */
  guardian: "all" | "none" | "shared";
}

export const RULES = {
  tasks: { owner: "student", guardian: "all" },
  chapters: { owner: "student", guardian: "all" },
  dayLogs: { owner: "student", guardian: "all" },
  focus: { owner: "student", guardian: "all" },
  papers: { owner: "student", guardian: "all" },
  drills: { owner: "student", guardian: "all" },
  questions: { owner: "student", guardian: "all" },
  checklist: { owner: "student", guardian: "all" },
  caNotes: { owner: "student", guardian: "none" },
  reviews: { owner: "student", guardian: "all" },
  weakFixes: { owner: "student", guardian: "all" },
  settings: { owner: "student", guardian: "all" },
  checkins: { owner: "student", guardian: "none" },
  reflections: { owner: "student", guardian: "shared" },
  nudges: { owner: "guardian", guardian: "all" },
} as const satisfies Record<string, Rule>;

export type SyncTable = keyof typeof RULES;

export function isSyncTable(t: unknown): t is SyncTable {
  return typeof t === "string" && Object.prototype.hasOwnProperty.call(RULES, t);
}

export function canRead(role: Role, table: SyncTable, rec: Rec): boolean {
  if (role === "student") return true;
  const rule: Rule = RULES[table];
  if (rule.guardian === "all") return true;
  if (rule.guardian === "shared") return rec.shared === true && !rec.deleted;
  return false;
}

/** Fields removed from a record before it goes to a Guardian device. */
const GUARDIAN_HIDDEN_FIELDS: Partial<Record<SyncTable, string[]>> = { chapters: ["notes"] };

/**
 * What to send a device about one record: the record, an empty tombstone, or nothing.
 * A reflection she has unshared (or never shared) reaches a Guardian device only as a contentless
 * tombstone, so a copy pulled while it was shared disappears there too.
 */
export function redact(role: Role, table: SyncTable, rec: Rec): Rec | null {
  if (canRead(role, table, rec)) {
    const hide = role === "guardian" ? GUARDIAN_HIDDEN_FIELDS[table] : undefined;
    if (!hide) return rec;
    const copy: Rec = { ...rec };
    for (const k of hide) delete copy[k];
    return copy;
  }
  const rule: Rule = RULES[table];
  if (rule.guardian === "shared") return { id: rec.id, updatedAt: rec.updatedAt, deleted: true };
  return null;
}

/** Fields of a nudge the student is allowed to change. */
const NUDGE_ACK = ["seenAt", "accepted"] as const;

/**
 * Returns the record to store, or null when this role may not make this write.
 * The result is what gets saved, so a caller can never smuggle extra fields past a rule.
 */
export function applyWrite(role: Role, table: SyncTable, incoming: Rec, existing: Rec | undefined): Rec | null {
  const rule: Rule = RULES[table];
  if (rule.owner === role) {
    if (table === "nudges" && existing) {
      // The Guardian can edit or withdraw a nudge but can't mark it seen for her.
      const kept: Rec = { ...incoming };
      for (const k of NUDGE_ACK) {
        if (existing[k] === undefined) delete kept[k];
        else kept[k] = existing[k];
      }
      return kept;
    }
    if (table === "nudges") {
      const fresh: Rec = { ...incoming };
      for (const k of NUDGE_ACK) delete fresh[k];
      return fresh;
    }
    return incoming;
  }
  if (role === "student" && table === "nudges") {
    if (!existing || existing.deleted) return null; // she can't create or revive one
    const next: Rec = { ...existing, updatedAt: incoming.updatedAt };
    for (const k of NUDGE_ACK) if (incoming[k] !== undefined) next[k] = incoming[k];
    return next;
  }
  return null;
}
