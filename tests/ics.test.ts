import { describe, expect, it } from "vitest";
import { examsIcs, fold, icsEscape, planIcs, reminderIcs } from "@/lib/ics";

const now = Date.UTC(2026, 11, 11, 6, 0);

describe("calendar export", () => {
  it("escapes text and folds long lines at 75 octets", () => {
    expect(icsEscape("a,b;c\nd\\e")).toBe("a\\,b\;c\\nd\\\\e");
    const folded = fold("DESCRIPTION:" + "é".repeat(100));
    for (const line of folded.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").slice(1).every((l) => l.startsWith(" "))).toBe(true);
  });

  it("writes one all-day event per study day with the tasks listed", () => {
    const ics = planIcs(
      [
        { date: "2026-12-11", lines: ["History · Vijayanagara · First read (50 min)", "Economics · Money and Banking · First read (50 min)"], minutes: 100 },
        { date: "2026-12-12", lines: [], minutes: 0 },
      ],
      now,
    );
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(1);
    expect(ics).toContain("UID:plan-2026-12-11@board-prep-tracker");
    expect(ics).toContain("DTSTART;VALUE=DATE:20261211");
    expect(ics).toContain("DTEND;VALUE=DATE:20261212");
    expect(ics).toContain("SUMMARY:Study plan: 2 tasks (1 h 40 m)");
  });

  it("writes a daily reminder in India time that stops after the last exam", () => {
    const ics = reminderIcs({ from: "2026-12-11", until: "2027-03-24", hour: 16, minute: 30, now });
    expect(ics).toContain("TZID:Asia/Kolkata");
    expect(ics).toContain("DTSTART;TZID=Asia/Kolkata:20261211T163000");
    expect(ics).toContain("RRULE:FREQ=DAILY;UNTIL=20270324T183000Z");
    expect(ics).toContain("BEGIN:VALARM");
  });

  it("writes one event per exam", () => {
    const ics = examsIcs([{ subject: "History", date: "2027-02-25" }, { subject: "Political Science", date: "2027-03-09" }], now);
    expect(ics.match(/BEGIN:VEVENT/g)?.length).toBe(2);
    expect(ics).toContain("UID:exam-political-science@board-prep-tracker");
  });
});
