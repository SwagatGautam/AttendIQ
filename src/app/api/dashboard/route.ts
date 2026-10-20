import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { getTodayView, getWeeklyReport } from "@/lib/attendance";
import { getActiveOffice } from "@/lib/office";
import { getLeaveBalance, getWhoIsOut } from "@/lib/leave";
import { getNextHoliday } from "@/lib/holidays";
import { listAnnouncements } from "@/lib/announcements";
import { getUpcomingCelebrations } from "@/lib/directory";
import { policySummary } from "@/lib/config";

export const dynamic = "force-dynamic";

/**
 * Everything the home screen renders, in one round trip.
 *
 * The dashboard used to make two calls and grew to need seven; fetching them
 * separately meant the page assembled itself in visible stages. One query set,
 * one payload, one render.
 */
export async function GET() {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const [today, week, office, balance, whoIsOut, nextHoliday, announcements, celebrations] =
      await Promise.all([
        getTodayView(gate.user.id),
        getWeeklyReport(gate.user.id),
        getActiveOffice(),
        getLeaveBalance(gate.user.id),
        getWhoIsOut(),
        getNextHoliday(),
        listAnnouncements(5),
        getUpcomingCelebrations(14),
      ]);

    return NextResponse.json({
      date: today.dateKey,
      day: today.day,
      week: { weekStart: week.weekStart, weekEnd: week.weekEnd, days: week.days, summary: week.summary },
      policy: policySummary,
      role: gate.user.role,
      isAdmin: gate.user.role === Role.ADMIN,
      leaveBalance: balance,
      // Somebody's own leave never counts as being "out" to themselves.
      whoIsOut: whoIsOut.filter((p) => p.userId !== gate.user.id),
      nextHoliday,
      announcements,
      celebrations,
      office: office
        ? {
            id: office.id,
            name: office.name,
            address: office.address,
            latitude: office.latitude,
            longitude: office.longitude,
            radiusMeters: office.radiusMeters,
          }
        : null,
    });
  } catch (err) {
    return serverError(err);
  }
}
