import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireUser, serverError } from "@/lib/api";
import { getWeeklyReport, nextWeekKey, previousWeekKey } from "@/lib/attendance";
import { prisma } from "@/lib/prisma";
import { isFutureDay, resolveWeekKey, startOfWeekKey, toDateKey } from "@/lib/time";
import { policySummary } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const gate = await requireUser();
    if ("response" in gate) return gate.response;

    const { searchParams } = new URL(req.url);
    const anchor = resolveWeekKey(searchParams.get("week"));

    // Admins may pull another employee's week; everyone else sees only their own.
    const requestedUserId = searchParams.get("userId");
    const targetId =
      requestedUserId && gate.user.role === Role.ADMIN ? requestedUserId : gate.user.id;

    const [report, target] = await Promise.all([
      getWeeklyReport(targetId, anchor),
      prisma.user.findUnique({
        where: { id: targetId },
        select: { id: true, name: true, email: true },
      }),
    ]);

    if (!target) {
      return NextResponse.json({ error: "That employee no longer exists." }, { status: 404 });
    }

    const weekStart = startOfWeekKey(anchor);

    return NextResponse.json({
      ...report,
      employee: target,
      policy: policySummary,
      isCurrentWeek: weekStart === startOfWeekKey(toDateKey()),
      navigation: {
        previous: previousWeekKey(anchor),
        next: isFutureDay(nextWeekKey(anchor)) ? null : nextWeekKey(anchor),
      },
    });
  } catch (err) {
    return serverError(err);
  }
}
