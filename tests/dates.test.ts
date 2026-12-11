import { describe, expect, it } from "vitest";
import { addDays, daysBetween, eachDay, formatDay, isValidDay, istDay, istInstant, weekStart, weekday } from "@/lib/dates";

describe("dates (India time)", () => {
  it("uses the India calendar day, not UTC", () => {
    // 20:00 UTC on 10 Dec is 01:30 on 11 Dec in India.
    expect(istDay(Date.UTC(2026, 11, 10, 20, 0))).toBe("2026-12-11");
    expect(istDay(Date.UTC(2026, 11, 11, 18, 29))).toBe("2026-12-11");
    expect(istDay(Date.UTC(2026, 11, 11, 18, 30))).toBe("2026-12-12");
  });

  it("adds and counts days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-11", "2027-02-20")).toBe(71);
    expect(daysBetween("2026-12-11", "2027-02-25")).toBe(76);
  });

  it("knows weekdays and week starts", () => {
    expect(weekday("2026-12-11")).toBe(5); // Friday
    expect(weekday("2026-12-13")).toBe(0); // Sunday
    expect(weekStart("2026-12-13")).toBe("2026-12-07");
    expect(weekStart("2026-12-14")).toBe("2026-12-14");
  });

  it("lists days inclusively and formats them", () => {
    expect(eachDay("2027-02-19", "2027-02-21")).toEqual(["2027-02-19", "2027-02-20", "2027-02-21"]);
    expect(formatDay("2027-02-25")).toBe("Thu 25 Feb");
  });

  it("validates day strings", () => {
    expect(isValidDay("2027-02-25")).toBe(true);
    expect(isValidDay("2027-02-30")).toBe(false);
    expect(isValidDay("25 Feb 2027")).toBe(false);
  });

  it("converts an India clock time to an instant", () => {
    expect(istInstant("2027-02-25", 10, 30)).toBe(Date.UTC(2027, 1, 25, 5, 0));
  });
});
