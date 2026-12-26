/**
 * Date utility functions
 */
import "server-only";

/**
 * Get start and end of day for a given date
 * @param date - ISO date string (YYYY-MM-DD) or Date object. If undefined, uses today.
 * @returns Object with start and end Date objects for the day
 */
export function getDayRange(date?: string | Date): { start: Date; end: Date } {
  // A bare date reads as midnight UTC, which is still the day before in America.
  const base = date ? (typeof date === "string" ? new Date(`${date.slice(0, 10)}T00:00`) : date) : new Date();
  const start = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  const end = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1);
  return { start, end };
}

/**
 * Get today's date range (start and end of today)
 */
export function getTodayRange(): { start: Date; end: Date } {
  return getDayRange();
}

/**
 * Format date for datetime-local input
 */
export function toDateTimeLocal(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return d.toISOString().slice(0, 16); // datetime-local value
}

/** The day a moment falls on here, as YYYY-MM-DD. */
export const dayKey = (moment: Date): string => moment.toLocaleDateString("en-CA");

const CLOCK: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };

export const timeRange = ({ start, end }: { start: Date; end: Date }): string =>
  `${start.toLocaleTimeString("en-US", CLOCK)} – ${end.toLocaleTimeString("en-US", CLOCK)}`;

/** "June 15 – June 19, 2026". Event days are stored as midnight UTC. */
export function eventDates({ startDate, endDate }: { startDate: Date | null; endDate: Date | null }): string | null {
  const day = (date: Date, options?: Intl.DateTimeFormatOptions) =>
    date.toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC", ...options });
  const last = endDate ?? startDate;
  if (!last) return null;
  const end = day(last, { year: "numeric" });
  return startDate && startDate < last ? `${day(startDate)} – ${end}` : end;
}

/**
 * Check if a date is valid
 */
export function isValidDate(date: unknown): date is Date {
  return date instanceof Date && !isNaN(date.getTime());
}

/** Whole years, going up on the birthday itself. Birthdays are stored as midnight UTC. */
export function ageOn(day: Date, birthday: Date): number {
  const years = day.getFullYear() - birthday.getUTCFullYear();
  const months = day.getMonth() - birthday.getUTCMonth();
  const hadBirthday = months > 0 || (months === 0 && day.getDate() >= birthday.getUTCDate());
  return hadBirthday ? years : years - 1;
}
