"use client";

import type { SubjectId } from "@/data/subjects";
import { get, put } from "./store";
import type { ChecklistItem, ChecklistKind } from "./types";

export const checklistId = (kind: ChecklistKind, key: string, subject?: SubjectId) => (subject ? `${kind}:${subject}:${key}` : `${kind}:${key}`);

/** Reads one checklist item, with empty defaults when she hasn't touched it yet. */
export function item(kind: ChecklistKind, key: string, subject?: SubjectId): ChecklistItem {
  const id = checklistId(kind, key, subject);
  return get("checklist", id) ?? { id, updatedAt: 0, kind, subject, key, label: key, done: false, count: 0 };
}

export function setItem(kind: ChecklistKind, key: string, patch: Partial<Pick<ChecklistItem, "done" | "note" | "date" | "label">>, subject?: SubjectId): void {
  put("checklist", { ...item(kind, key, subject), ...patch });
}
