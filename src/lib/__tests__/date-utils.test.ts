import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  getDayRange,
  getTodayRange,
  toDateTimeLocal,
  isValidDate,
  ageOn,
  dayKey,
  eventDates,
  timeRange,
} from "../date-utils";
import { inZone } from "@/test/pages";

describe("getDayRange", () => {
  it("returns midnight-to-midnight for a Date object (July 4)", () => {
    // Use local Date constructor to avoid UTC-parsing timezone issues
    const date = new Date(2026, 6, 4); // July 4, local time
    const { start, end } = getDayRange(date);
    expect(start.getFullYear()).toBe(2026);
    expect(start.getMonth()).toBe(6); // 0-indexed
    expect(start.getDate()).toBe(4);
    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
    expect(start.getSeconds()).toBe(0);
    expect(end.getDate()).toBe(5); // next day
    expect(end.getHours()).toBe(0);
  });

  it("accepts an ISO string and returns a valid range", () => {
    const { start, end } = getDayRange("2026-07-04");
    expect(start.getTime()).toBeLessThan(end.getTime());
    // end should be exactly 24h after start
    expect(end.getTime() - start.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it("accepts a Date object", () => {
    const date = new Date(2026, 0, 15); // Jan 15 local
    const { start, end } = getDayRange(date);
    expect(start.getDate()).toBe(15);
    expect(end.getDate()).toBe(16);
  });

  it("start is strictly before end", () => {
    const { start, end } = getDayRange(new Date(2026, 2, 10)); // Mar 10
    expect(start.getTime()).toBeLessThan(end.getTime());
  });

  it("without argument returns today range", () => {
    const today = new Date();
    const { start, end } = getDayRange();
    expect(start.getDate()).toBe(today.getDate());
    expect(end.getDate()).toBe(today.getDate() + 1 > new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate()
      ? 1
      : today.getDate() + 1);
  });
});

describe("getTodayRange", () => {
  it("returns a range where start < end", () => {
    const { start, end } = getTodayRange();
    expect(start.getTime()).toBeLessThan(end.getTime());
  });

  it("start is midnight of today", () => {
    const { start } = getTodayRange();
    expect(start.getHours()).toBe(0);
    expect(start.getMinutes()).toBe(0);
    expect(start.getSeconds()).toBe(0);
    expect(start.getMilliseconds()).toBe(0);
  });
});

describe("toDateTimeLocal", () => {
  it("formats a Date to datetime-local format (16 chars)", () => {
    const d = new Date("2026-07-04T10:30:00.000Z");
    const result = toDateTimeLocal(d);
    expect(result).toHaveLength(16);
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  });

  it("accepts an ISO string", () => {
    const result = toDateTimeLocal("2026-01-01T09:00:00.000Z");
    expect(result).toHaveLength(16);
  });
});

describe("isValidDate", () => {
  it("returns true for a valid Date", () => {
    expect(isValidDate(new Date())).toBe(true);
  });

  it("returns false for an invalid Date (NaN)", () => {
    expect(isValidDate(new Date("not-a-date"))).toBe(false);
  });

  it("returns false for a string", () => {
    expect(isValidDate("2026-01-01")).toBe(false);
  });

  it("returns false for null", () => {
    expect(isValidDate(null)).toBe(false);
  });

  it("returns false for a number", () => {
    expect(isValidDate(Date.now())).toBe(false);
  });
});

describe("ageOn", () => {
  const born = new Date("2020-06-22T00:00:00Z");

  it.each([
    ["the day before a birthday", new Date(2027, 5, 21), 6],
    ["the birthday itself", new Date(2027, 5, 22), 7],
    ["later that year", new Date(2027, 11, 1), 7],
    ["earlier in the year", new Date(2027, 0, 30), 6],
    ["the day of birth", new Date(2020, 5, 22), 0],
  ])("on %s", (_name, day, age) => {
    expect(ageOn(day, born)).toBe(age);
  });

  it("goes up on 1 March for a child born on 29 February", () => {
    const leapDay = new Date("2020-02-29T00:00:00Z");
    expect(ageOn(new Date(2027, 1, 28), leapDay)).toBe(6);
    expect(ageOn(new Date(2027, 2, 1), leapDay)).toBe(7);
  });
});

describe.each(["UTC", "America/Los_Angeles", "Pacific/Auckland"])("a server in %s", (zone) => {
  it("reads a typed day as that day, not the one before", () =>
    inZone(zone, () => {
      const { start, end } = getDayRange("2026-06-15");
      expect([start.getDate(), start.getHours()]).toEqual([15, 0]);
      expect([end.getDate(), end.getHours()]).toEqual([16, 0]);
    }));

  it("files a moment under the day it falls on there", () =>
    inZone(zone, () => {
      expect(dayKey(new Date(2026, 5, 5, 0, 5))).toBe("2026-06-05");
      expect(dayKey(new Date(2026, 5, 5, 23, 55))).toBe("2026-06-05");
    }));

  it("finds a check-in made late in the evening on the day it was made", () =>
    inZone(zone, () => {
      const checkIn = new Date(2026, 5, 15, 20, 30);
      const { start, end } = getDayRange(dayKey(checkIn));
      expect(checkIn >= start && checkIn < end).toBe(true);
    }));

  it("shows the event's days as they were typed", () =>
    inZone(zone, () => {
      const event = { startDate: new Date("2026-06-15"), endDate: new Date("2026-06-19") };
      expect(eventDates(event)).toBe("June 15 – June 19, 2026");
    }));
});

describe("getDayRange with something that is not a day", () => {
  it.each(["yesterday", "2026-13-40", "15/06/2026"])("gives no valid start for %s", (day) => {
    expect(isValidDate(getDayRange(day).start)).toBe(false);
  });

  it("covers all 25 hours of the day the clocks go back", () =>
    inZone("America/New_York", () => {
      const { start, end } = getDayRange("2026-11-01");
      expect((end.getTime() - start.getTime()) / 3_600_000).toBe(25);
    }));
});

describe("eventDates", () => {
  const day = new Date("2026-06-15");

  it.each([
    ["no dates", { startDate: null, endDate: null }, null],
    ["only a start", { startDate: day, endDate: null }, "June 15, 2026"],
    ["only an end", { startDate: null, endDate: day }, "June 15, 2026"],
    ["one day", { startDate: day, endDate: day }, "June 15, 2026"],
  ])("with %s", (_name, event, expected) => {
    expect(eventDates(event)).toBe(expected);
  });
});

describe("timeRange", () => {
  it("says when a session begins and ends", () => {
    const session = { start: new Date(2026, 5, 15, 9, 0), end: new Date(2026, 5, 15, 13, 5) };
    expect(timeRange(session).replace(/\s/g, " ")).toBe("9:00 AM – 1:05 PM");
  });
});
