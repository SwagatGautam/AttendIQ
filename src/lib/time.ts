/**
 * Business-time helpers.
 *
 * The app may run on a machine set to any timezone (Vercel runs UTC), but a
 * working day must always mean a day in the *office's* timezone. Everything
 * here converts between three representations:
 *
 *   instant   — a real Date/UTC timestamp, e.g. the moment someone checked in
 *   dateKey   — "YYYY-MM-DD", the calendar day in TIMEZONE
 *   dayDate   — UTC midnight of that calendar day, what Postgres `date` stores
 *
 * Calendar arithmetic is done on UTC-midnight dates rather than with local-time
 * helpers, so a server in a different zone can never shift a day boundary.
 */

import { formatInTimeZone, fromZonedTime, toZonedTime } from "date-fns-tz";
import {
  TIMEZONE,
  WORK_START,
  WORK_END,
  WORKING_DAYS,
  TRACKING_START_DATE,
  LEAVE_YEAR_START_MONTH,
} from "./config";

const MS_PER_DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** The calendar day an instant falls on, in the business timezone. */
export function toDateKey(instant: Date = new Date()): string {
  return formatInTimeZone(instant, TIMEZONE, "yyyy-MM-dd");
}

/** UTC midnight for a calendar day — the value stored in a Postgres `date`. */
export function dateKeyToDayDate(dateKey: string): Date {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

/** Reads a `date` column back into a calendar day key. */
export function dayDateToKey(dayDate: Date): string {
  return formatInTimeZone(dayDate, "UTC", "yyyy-MM-dd");
}

/** Convenience: the stored day value for an instant. */
export function toDayDate(instant: Date = new Date()): Date {
  return dateKeyToDayDate(toDateKey(instant));
}

/** Shifts a calendar day key by whole days. */
export function addDaysToKey(dateKey: string, days: number): string {
  const shifted = new Date(dateKeyToDayDate(dateKey).getTime() + days * MS_PER_DAY);
  return dayDateToKey(shifted);
}

/** Day of week for a calendar key. 0 = Sunday … 6 = Saturday. */
export function dayOfWeek(dateKey: string): number {
  return dateKeyToDayDate(dateKey).getUTCDay();
}

export function isWorkingDay(dateKey: string): boolean {
  if (TRACKING_START_DATE && dateKey < TRACKING_START_DATE) return false;
  return WORKING_DAYS.includes(dayOfWeek(dateKey));
}

/** Monday of the week containing the given day. */
export function startOfWeekKey(dateKey: string): string {
  const dow = dayOfWeek(dateKey);
  // Sunday (0) belongs to the week that started the previous Monday.
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDaysToKey(dateKey, offset);
}

/** The seven calendar keys Monday → Sunday for the week containing `dateKey`. */
export function weekKeys(dateKey: string): string[] {
  const monday = startOfWeekKey(dateKey);
  return Array.from({ length: 7 }, (_, i) => addDaysToKey(monday, i));
}

/** Every calendar key from `fromKey` to `toKey`, inclusive. */
export function dateKeysBetween(fromKey: string, toKey: string): string[] {
  const keys: string[] = [];
  const last = dateKeyToDayDate(toKey).getTime();
  for (
    let cursor = dateKeyToDayDate(fromKey).getTime();
    cursor <= last;
    cursor += MS_PER_DAY
  ) {
    keys.push(dayDateToKey(new Date(cursor)));
    // A malformed range would otherwise spin forever; a year of days is more
    // than any screen in this app asks for.
    if (keys.length > 400) break;
  }
  return keys;
}

/** Whole days between two calendar keys. Negative when `toKey` is earlier. */
export function daysBetweenKeys(fromKey: string, toKey: string): number {
  return Math.round(
    (dateKeyToDayDate(toKey).getTime() - dateKeyToDayDate(fromKey).getTime()) / MS_PER_DAY
  );
}

/** "YYYY-MM" — the bucket a monthly quota is counted in. */
export function monthKey(dateKey: string): string {
  return dateKey.slice(0, 7);
}

export function startOfMonthKey(dateKey: string): string {
  return `${monthKey(dateKey)}-01`;
}

export function endOfMonthKey(dateKey: string): string {
  const [year, month] = monthKey(dateKey).split("-").map(Number);
  // Day 0 of the next month is the last day of this one.
  const last = new Date(Date.UTC(year, month, 0));
  return dayDateToKey(last);
}

/** Shifts a calendar key by whole months, clamping to the target month's end. */
export function addMonthsToKey(dateKey: string, months: number): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)
  ).getUTCDate();
  return dayDateToKey(
    new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), Math.min(day, lastDay)))
  );
}

/** "August 2026" for a "YYYY-MM" bucket. */
export function monthKeyLabel(month: string): string {
  return formatInTimeZone(dateKeyToDayDate(`${month}-01`), "UTC", "MMMM yyyy");
}

/**
 * The leave year containing a day. Quotas reset on the 1st of
 * LEAVE_YEAR_START_MONTH, so a year starting in April runs Apr 1 → Mar 31.
 */
export function leaveYearBounds(dateKey: string = toDateKey()): {
  startKey: string;
  endKey: string;
  label: string;
} {
  const [year, month] = dateKey.split("-").map(Number);
  const startYear = month >= LEAVE_YEAR_START_MONTH ? year : year - 1;
  const startKey = `${startYear}-${pad(LEAVE_YEAR_START_MONTH)}-01`;
  const endKey = addDaysToKey(addMonthsToKey(startKey, 12), -1);
  const label =
    LEAVE_YEAR_START_MONTH === 1 ? String(startYear) : `${startYear}–${startYear + 1}`;
  return { startKey, endKey, label };
}

/**
 * The real instant of a wall-clock time on a given business day.
 * e.g. scheduledInstant("2026-08-15", WORK_START) → 09:30 that day, in office time.
 */
export function scheduledInstant(
  dateKey: string,
  time: { hour: number; minute: number }
): Date {
  return fromZonedTime(`${dateKey} ${pad(time.hour)}:${pad(time.minute)}:00`, TIMEZONE);
}

export const workStartInstant = (dateKey: string) => scheduledInstant(dateKey, WORK_START);
export const workEndInstant = (dateKey: string) => scheduledInstant(dateKey, WORK_END);

/** Whole minutes between two instants, rounded down and never negative. */
export function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60_000));
}

/** Signed minutes — positive when `to` is later than `from`. */
export function signedMinutesBetween(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / 60_000);
}

/** Formats an instant as a wall-clock time in the office timezone. */
export function formatOfficeTime(instant: Date, pattern = "h:mm a"): string {
  return formatInTimeZone(instant, TIMEZONE, pattern);
}

/** A Date shifted so local-time formatting renders office time. UI use only. */
export function toOfficeZoned(instant: Date): Date {
  return toZonedTime(instant, TIMEZONE);
}

/** "7h 45m", or an em dash for nothing. */
export function formatDuration(minutes: number | null | undefined): string {
  if (!minutes || minutes <= 0) return "—";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}m`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

/** Whether a calendar key is in the future relative to today's business day. */
export function isFutureDay(dateKey: string, reference: Date = new Date()): boolean {
  return dateKeyToDayDate(dateKey).getTime() > dateKeyToDayDate(toDateKey(reference)).getTime();
}

/** Whether a calendar key is today's business day. */
export function isToday(dateKey: string, reference: Date = new Date()): boolean {
  return dateKey === toDateKey(reference);
}

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Validates a `?week=` query value, falling back to the current week. */
export function resolveWeekKey(raw: string | null | undefined): string {
  if (raw && DATE_KEY_PATTERN.test(raw)) {
    const parsed = new Date(`${raw}T00:00:00.000Z`);
    if (!Number.isNaN(parsed.getTime())) return raw;
  }
  return toDateKey();
}
