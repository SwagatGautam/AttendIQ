import { NextRequest, NextResponse } from "next/server";
import { requireUser, serverError } from "@/lib/api";
import { getLeaveCalendar, getWhoIsOut } from "@/lib/leave";
import { getHolidayMap } from "@/lib/holidays";
import { addDaysToKey, endOfMonthKey, startOfMonthKey, toDateKey } from "@/lib/time";

export const dynamic = "force-dynamic";

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * The shared team calendar: who is off, and when, over a month-wide window.
 * Visible to everyone — knowing your colleagues are away is the whole point,
 * and only the leave type and dates are exposed, never the stated reason.
 */
export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const raw = req.nextUrl.searchParams.get("month");
    const anchor = raw && DATE_KEY.test(raw) ? raw : toDateKey();

    // Pad by a week either side so a month grid can show the leading and
    // trailing days that belong to neighbouring months.
    const from = addDaysToKey(startOfMonthKey(anchor), -7);
    const to = addDaysToKey(endOfMonthKey(anchor), 7);

    const [calendar, holidays, outToday] = await Promise.all([
      getLeaveCalendar(from, to),
      getHolidayMap(from, to),
      getWhoIsOut(),
    ]);

    return NextResponse.json({
      anchor,
      monthStart: startOfMonthKey(anchor),
      monthEnd: endOfMonthKey(anchor),
      from,
      to,
      entries: calendar.entries,
      holidays: [...holidays.values()],
      outToday,
      viewerId: gate.user.id,
    });
  } catch (err) {
    return serverError(err);
  }
}
