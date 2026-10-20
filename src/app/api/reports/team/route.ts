import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { getTeamWeeklyReport, nextWeekKey, previousWeekKey } from "@/lib/attendance";
import { isFutureDay, resolveWeekKey } from "@/lib/time";
import { policySummary } from "@/lib/config";

export const dynamic = "force-dynamic";

/** Every active employee's week, side by side. Admin only. */
export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser({ role: Role.ADMIN });
    if ("response" in gate) return gate.response;

    const { searchParams } = new URL(req.url);
    const anchor = resolveWeekKey(searchParams.get("week"));
    const report = await getTeamWeeklyReport(anchor);

    return NextResponse.json({
      ...report,
      policy: policySummary,
      navigation: {
        previous: previousWeekKey(anchor),
        next: isFutureDay(nextWeekKey(anchor)) ? null : nextWeekKey(anchor),
      },
    });
  } catch (err) {
    return serverError(err);
  }
}
