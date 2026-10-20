/**
 * The company holiday calendar.
 *
 * A holiday is a paid day off for everyone. It changes three things elsewhere:
 * it is never counted as an absence, it is excluded from expected hours, and a
 * leave range that spans it is not charged for it.
 */

import { prisma } from "./prisma";
import { dateKeyToDayDate, dayDateToKey, toDateKey, leaveYearBounds } from "./time";

export interface HolidayView {
  id: string;
  date: string;
  name: string;
  description: string | null;
  optional: boolean;
  weekday: string;
  isPast: boolean;
}

const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function toView(h: {
  id: string;
  date: Date;
  name: string;
  description: string | null;
  optional: boolean;
}): HolidayView {
  const date = dayDateToKey(h.date);
  return {
    id: h.id,
    date,
    name: h.name,
    description: h.description,
    optional: h.optional,
    weekday: WEEKDAY_LABELS[dateKeyToDayDate(date).getUTCDay()],
    isPast: date < toDateKey(),
  };
}

/**
 * Holidays in a date range, keyed by calendar day. Every report that needs to
 * know "was this day a holiday?" loads one of these maps rather than querying
 * per day.
 */
export async function getHolidayMap(
  fromKey: string,
  toKey: string
): Promise<Map<string, HolidayView>> {
  const rows = await prisma.holiday.findMany({
    where: { date: { gte: dateKeyToDayDate(fromKey), lte: dateKeyToDayDate(toKey) } },
    orderBy: { date: "asc" },
  });
  return new Map(rows.map((h) => [dayDateToKey(h.date), toView(h)]));
}

/** Every holiday in the leave year containing `reference`. */
export async function listHolidays(reference?: string): Promise<{
  yearLabel: string;
  startKey: string;
  endKey: string;
  holidays: HolidayView[];
}> {
  const { startKey, endKey, label } = leaveYearBounds(reference ?? toDateKey());
  const rows = await prisma.holiday.findMany({
    where: { date: { gte: dateKeyToDayDate(startKey), lte: dateKeyToDayDate(endKey) } },
    orderBy: { date: "asc" },
  });
  return { yearLabel: label, startKey, endKey, holidays: rows.map(toView) };
}

/** The next holiday on or after today, for the dashboard countdown. */
export async function getNextHoliday(): Promise<HolidayView | null> {
  const row = await prisma.holiday.findFirst({
    where: { date: { gte: dateKeyToDayDate(toDateKey()) } },
    orderBy: { date: "asc" },
  });
  return row ? toView(row) : null;
}

export async function createHoliday(params: {
  date: string;
  name: string;
  description?: string | null;
  optional?: boolean;
  createdById: string;
}): Promise<
  { ok: true; holiday: HolidayView } | { ok: false; status: number; error: string }
> {
  const name = params.name.trim();
  if (!name) return { ok: false, status: 400, error: "Give the holiday a name." };

  const existing = await prisma.holiday.findUnique({
    where: { date: dateKeyToDayDate(params.date) },
  });
  if (existing) {
    return {
      ok: false,
      status: 409,
      error: `${existing.name} is already on the calendar for that date.`,
    };
  }

  const holiday = await prisma.holiday.create({
    data: {
      date: dateKeyToDayDate(params.date),
      name,
      description: params.description?.trim() || null,
      optional: params.optional ?? false,
      createdById: params.createdById,
    },
  });
  return { ok: true, holiday: toView(holiday) };
}

export async function deleteHoliday(id: string): Promise<boolean> {
  const deleted = await prisma.holiday.deleteMany({ where: { id } });
  return deleted.count > 0;
}
