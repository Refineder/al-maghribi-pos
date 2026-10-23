import { describe, expect, it } from "vitest";
import {
  addDays,
  isValidDateString,
  localDateString,
  localDayEndExclusive,
  localDayStartToUtc,
  recentDaysRange,
} from "../src/lib/time.js";

const TZ = "Africa/Khartoum"; // UTC+2, no DST

describe("timezone helpers (Africa/Khartoum)", () => {
  it("maps local midnight to 22:00 UTC the previous day", () => {
    const utc = localDayStartToUtc("2026-10-21", TZ);
    expect(utc.toISOString()).toBe("2026-10-20T22:00:00.000Z");
  });

  it("end-exclusive is the next local midnight", () => {
    const end = localDayEndExclusive("2026-10-21", TZ);
    expect(end.toISOString()).toBe("2026-10-21T22:00:00.000Z");
    const start = localDayStartToUtc("2026-10-21", TZ);
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("handles month and year boundaries", () => {
    expect(localDayStartToUtc("2026-01-01", TZ).toISOString()).toBe("2025-12-31T22:00:00.000Z");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });

  it("converts a UTC instant back to the local date", () => {
    // 2026-10-20T23:30:00Z is already Oct 21 in Khartoum.
    expect(localDateString(new Date("2026-10-20T23:30:00.000Z"), TZ)).toBe("2026-10-21");
    // 2026-10-20T21:59:59Z is still Oct 20 in Khartoum.
    expect(localDateString(new Date("2026-10-20T21:59:59.000Z"), TZ)).toBe("2026-10-20");
  });

  it("a UTC date behind the local date still resolves correctly", () => {
    // Midnight local on Oct 21 must be strictly before 00:30 UTC Oct 21 (02:30 local).
    const start = localDayStartToUtc("2026-10-21", TZ);
    expect(start.getTime()).toBeLessThan(Date.parse("2026-10-21T00:30:00.000Z"));
  });

  it("validates date strings strictly", () => {
    expect(isValidDateString("2026-10-21")).toBe(true);
    expect(isValidDateString("2026-02-29")).toBe(false); // 2026 not a leap year
    expect(isValidDateString("2024-02-29")).toBe(true);
    expect(isValidDateString("21-10-2026")).toBe(false);
    expect(isValidDateString("2026-13-01")).toBe(false);
    expect(isValidDateString("not-a-date")).toBe(false);
  });

  it("recentDaysRange covers N local days ending today", () => {
    const now = new Date("2026-10-21T12:00:00.000Z"); // 14:00 local
    const range = recentDaysRange(TZ, 14, now);
    expect(range.todayStr).toBe("2026-10-21");
    expect(range.dates).toHaveLength(14);
    expect(range.dates[0]).toBe("2026-10-08");
    expect(range.dates[13]).toBe("2026-10-21");
    expect(range.startUtc.toISOString()).toBe("2026-10-07T22:00:00.000Z");
    expect(range.endUtc.toISOString()).toBe("2026-10-21T22:00:00.000Z");
  });

  it("respects DST in a timezone that has it", () => {
    // Europe/Berlin: Oct 25 2026 is the DST fall-back day; offset changes +2 -> +1.
    const before = localDayStartToUtc("2026-10-24", "Europe/Berlin");
    expect(before.toISOString()).toBe("2026-10-23T22:00:00.000Z"); // CEST (+2)
    const after = localDayStartToUtc("2026-10-26", "Europe/Berlin");
    expect(after.toISOString()).toBe("2026-10-25T23:00:00.000Z"); // CET (+1)
  });
});
