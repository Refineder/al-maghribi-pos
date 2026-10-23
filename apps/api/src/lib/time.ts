/**
 * Timezone helpers built on the Intl API only.
 * Africa/Khartoum is UTC+2 year-round, but the offset logic is DST-safe.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isValidDateString(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Offset (ms) of the given timezone vs UTC at a given instant: local - UTC. */
function tzOffsetMs(tz: string, at: Date): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = dtf.formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const hour = get("hour") % 24; // some environments emit "24" for midnight
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), hour, get("minute"), get("second"));
  return asUtc - at.getTime();
}

/**
 * UTC instant of 00:00:00.000 local time in `tz` on the given 'yyyy-MM-dd' date.
 */
export function localDayStartToUtc(dateStr: string, tz: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const midnightAsUtc = Date.UTC(y, m - 1, d, 0, 0, 0, 0);
  let utc = midnightAsUtc - tzOffsetMs(tz, new Date(midnightAsUtc));
  // Re-check in case the offset differs at the resolved instant (DST edge).
  const secondPass = midnightAsUtc - tzOffsetMs(tz, new Date(utc));
  if (secondPass !== utc) utc = secondPass;
  return new Date(utc);
}

/** UTC instant of 00:00 local on the day AFTER the given local date. */
export function localDayEndExclusive(dateStr: string, tz: string): Date {
  const next = addDays(dateStr, 1);
  return localDayStartToUtc(next, tz);
}

/** Add days to a 'yyyy-MM-dd' string, returning 'yyyy-MM-dd'. */
export function addDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return toDateString(dt);
}

/** 'yyyy-MM-dd' (UTC) for a Date. */
export function toDateString(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** 'yyyy-MM-dd' of `at` as seen in timezone `tz`. */
export function localDateString(at: Date, tz: string): string {
  const dtf = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return dtf.format(at); // en-CA yields yyyy-MM-dd
}

/** [startUtc, endUtcExclusive) covering the last `days` local days ending today, plus today's date string. */
export function recentDaysRange(tz: string, days: number, now = new Date()): {
  todayStr: string;
  startUtc: Date;
  endUtc: Date;
  dates: string[];
} {
  const todayStr = localDateString(now, tz);
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) dates.push(addDays(todayStr, -i));
  return {
    todayStr,
    startUtc: localDayStartToUtc(dates[0], tz),
    endUtc: localDayStartToUtc(addDays(todayStr, 1), tz),
    dates,
  };
}
